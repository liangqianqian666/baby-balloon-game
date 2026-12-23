#!/usr/bin/env python3
"""用 CCmama 的 CosyVoice 预录音色生成全部游戏语音 mp3 + manifest.json。

句子清单来自 `node tools/voice-texts.js --json`（文本事实源留在 JS）。
必须用 ccmamaenglish 的 venv 运行（提供 livekit-plugins-aliyun 与根 .env 的 DASHSCOPE_API_KEY）：

    ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-voices.py [--force] [--limit N]
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import subprocess
import sys
from pathlib import Path

from ccmamaenglish.config import DASHSCOPE_VARS, new_http_session, require_env
from ccmamaenglish.gateway.aliyun_tts_compat import patch_aliyun_tts
from livekit.plugins import aliyun

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "voices" / "phrases"
MANIFEST = ROOT / "assets" / "voices" / "manifest.json"

MODEL = "cosyvoice-v3-flash"
VOICE_ID = "longshanshan_v3"  # 龙闪闪 · 戏剧化童声（2026-12-23 试听选定）
RATE = 1.0
CONCURRENCY = 2
RETRIES = 4
OUT_SAMPLE_RATE = 24000
OUT_BITRATE = "64k"


def collect_texts() -> list[str]:
    out = subprocess.run(
        ["node", str(ROOT / "tools" / "voice-texts.js"), "--json"],
        check=True, capture_output=True, text=True,
    ).stdout
    return json.loads(out)


def file_name(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12] + ".mp3"


async def synth(text: str, session, sem: asyncio.Semaphore) -> tuple[bytes, int]:
    async with sem:
        engine = aliyun.TTS(model=MODEL, voice=VOICE_ID, rate=RATE, http_session=session)
        sample_rate = engine.sample_rate
        pcm = bytearray()
        stream = engine.stream()
        try:
            stream.push_text(text)
            stream.end_input()
            async for audio in stream:
                pcm.extend(audio.frame.data)
        finally:
            await stream.aclose()
            await engine.aclose()
    if not pcm:
        raise RuntimeError(f"CosyVoice 没返回音频: {text!r}")
    return bytes(pcm), sample_rate


async def synth_with_retry(text, session, sem) -> tuple[bytes, int]:
    for attempt in range(RETRIES):
        try:
            return await synth(text, session, sem)
        except Exception:
            if attempt == RETRIES - 1:
                raise
            await asyncio.sleep(2 ** attempt)
    raise AssertionError("unreachable")


async def encode_mp3(pcm: bytes, sample_rate: int, out: Path) -> None:
    # 先写临时文件再原子替换：生成时测试可能并发读 phrases/，半写文件会误报
    tmp = out.with_name(out.name + ".tmp")
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "s16le", "-ar", str(sample_rate), "-ac", "1", "-i", "pipe:0",
        "-ac", "1", "-ar", str(OUT_SAMPLE_RATE), "-b:a", OUT_BITRATE, "-f", "mp3", str(tmp),
        stdin=asyncio.subprocess.PIPE,
    )
    _, err = await proc.communicate(pcm)
    if proc.returncode != 0:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"ffmpeg 失败 ({out.name}): {err.decode(errors='replace')}")
    tmp.replace(out)


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="重生成已存在的 mp3")
    parser.add_argument("--limit", type=int, default=0, help="只处理前 N 句（冒烟用，不写 manifest）")
    args = parser.parse_args()

    require_env(*DASHSCOPE_VARS)
    patch_aliyun_tts()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    texts = collect_texts()
    manifest = {t: file_name(t) for t in texts}
    work = [
        t for t in texts
        if args.force or not (OUT_DIR / manifest[t]).exists()
    ]
    if args.limit:
        work = work[: args.limit]
    print(f"共 {len(texts)} 句，待生成 {len(work)} 句，音色 {VOICE_ID}", flush=True)

    sem = asyncio.Semaphore(CONCURRENCY)
    done = 0
    failures: list[tuple[str, Exception]] = []

    async def one(text: str, session) -> None:
        nonlocal done
        try:
            pcm, sr = await synth_with_retry(text, session, sem)
            await encode_mp3(pcm, sr, OUT_DIR / manifest[text])
            done += 1
            if done % 25 == 0 or done == len(work):
                print(f"  {done}/{len(work)}", flush=True)
        except Exception as e:  # 单句失败不拖垮整批，最后统一报
            failures.append((text, e))

    async with new_http_session() as session:
        await asyncio.gather(*(one(t, session) for t in work))

    if args.limit:
        print(f"limit 模式：已完成 {done} 句，未写 manifest")
        return

    if failures:
        for text, e in failures[:10]:
            print(f"失败: {text!r} -> {e!r}", file=sys.stderr)
        sys.exit(f"{len(failures)} 句失败，未写 manifest（重跑会跳过已完成项）")

    # 清理不再被引用的旧 mp3
    keep = set(manifest.values())
    for f in OUT_DIR.iterdir():
        if f.name not in keep:
            f.unlink()

    MANIFEST.write_text(
        json.dumps(dict(sorted(manifest.items())), ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    print(f"完成：{len(texts)} 句，manifest 已写入")


if __name__ == "__main__":
    asyncio.run(main())
