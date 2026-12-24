#!/usr/bin/env python3
"""原始录音 → 音素 / 整词 mp3（拆条、去静音、淡入淡出、响度归一、转 mp3）。

录音顺序（与 docs/recording-brief.md 一致，一段一段往下读）：
  15 个音素各 2 遍（30 段），随后 18 个整词各 1 遍（18 段），共 48 段；
  段与段之间留约 1.5 秒静音，同一音素的两遍之间留约 1 秒静音。

用法（在游戏目录或任意位置执行均可）：
  python3 tools/prepare-audio.py <原始录音文件> [--picks 1,1,...] [--silence-db -35]
                                  [--min-silence 0.35] [--pad 0.03] [--dry-run]
                                  [--out-root <目录>]

--picks 用逗号列出 15 个音素各取第 1 遍还是第 2 遍（默认全取第 1 遍）。
先 --dry-run 看切出来的 48 段合不合理，再正式编码。只读原始文件，不改它。
依赖 PATH 里的 ffmpeg / ffprobe / node（node 用来从 js/data.js 读取词条与顺序）；只用 Python 标准库。
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import NoReturn

ROOT = Path(__file__).resolve().parent.parent
TAKES_PER_PHONEME = 2
MIN_SEGMENT = 0.04
FADE = 0.008
TARGET_PEAK_DB = -3.0
OUT_AR = 24000
OUT_BR = "64k"


def die(msg: str) -> NoReturn:
    print(f"❌ {msg}", file=sys.stderr)
    sys.exit(1)


def require_tools() -> None:
    for tool in ("ffmpeg", "ffprobe", "node"):
        if not shutil.which(tool):
            die(f"找不到 {tool}，请先安装（macOS: brew install ffmpeg node）")


def load_ids() -> tuple[list[str], list[str]]:
    """从 js/data.js 读取音素与词条 id 及顺序（内容唯一事实源）。"""
    data_file = json.dumps(str(ROOT / "js" / "data.js"))
    script = (
        "const fs=require('fs'),vm=require('vm');const c={};vm.createContext(c);"
        f"vm.runInContext(fs.readFileSync({data_file},'utf8'),c);"
        "process.stdout.write(vm.runInContext("
        "'JSON.stringify({phonemes:Object.keys(PHONEMES),words:Object.keys(WORDS)})',c));"
    )
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True)
    if proc.returncode != 0:
        die(f"从 js/data.js 读取 id 失败：{proc.stderr.strip()[-500:]}")
    try:
        ids = json.loads(proc.stdout)
    except json.JSONDecodeError:
        die(f"js/data.js 返回的 id 无法解析：{proc.stdout!r}")
    return ids["phonemes"], ids["words"]


def probe_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True,
    )
    if out.returncode != 0:
        die(f"ffprobe 读取失败：{out.stderr.strip()}")
    try:
        return float(out.stdout.strip())
    except ValueError:
        die(f"ffprobe 返回的时长无法解析：{out.stdout!r}")


def detect_segments(path: Path, duration: float, silence_db: float, min_silence: float) -> list[tuple[float, float]]:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
         "-af", f"silencedetect=noise={silence_db}dB:d={min_silence}", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    if proc.returncode != 0:
        die(f"ffmpeg silencedetect 失败：{proc.stderr.strip()[-500:]}")
    log = proc.stderr
    starts = [float(m.group(1)) for m in re.finditer(r"silence_start:\s*([0-9.]+)", log)]
    ends = [float(m.group(1)) for m in re.finditer(r"silence_end:\s*([0-9.]+)", log)]
    silences: list[tuple[float, float]] = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else duration
        if e > s:
            silences.append((s, e))
    segments: list[tuple[float, float]] = []
    pos = 0.0
    for s, e in silences:
        if s - pos >= MIN_SEGMENT:
            segments.append((pos, min(s, duration)))
        pos = max(pos, e)
    if duration - pos >= MIN_SEGMENT:
        segments.append((pos, duration))
    return segments


def peak_db(raw: Path, start: float, dur: float) -> float:
    """测量片段峰值（dBFS）；短片段的 loudnorm 不稳定，改用峰值归一到固定目标。"""
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}",
         "-i", str(raw), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    m = re.search(r"max_volume:\s*(-?[0-9.]+) dB", proc.stderr)
    if proc.returncode != 0 or not m:
        die(f"测量片段音量失败：{proc.stderr.strip()[-300:]}")
    return float(m.group(1))


def encode_segment(raw: Path, seg: tuple[float, float], duration: float, out: Path, pad: float) -> None:
    start = max(0.0, seg[0] - pad)
    end = min(duration, seg[1] + pad)
    dur = end - start
    fade = min(FADE, dur / 4)
    peak = peak_db(raw, start, dur)
    if peak < -65:
        die(f"{out.name} 片段几乎无声（峰值 {peak} dB），检查录音或切段参数")
    gain = TARGET_PEAK_DB - peak
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    af = (
        "asetpts=PTS-STARTPTS,"
        f"afade=t=in:st=0:d={fade:.3f},"
        f"afade=t=out:st={max(0.0, dur - fade):.3f}:d={fade:.3f},"
        f"volume={gain:.1f}dB"
    )
    # -ss / -t 必须在 -i 之前（输入定位）：否则滤镜跑在原文件时间轴上，
    # afade 会在原始时间的 0s 和 dur 处就结束，切出来的片段全程静音。
    proc = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
         "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(raw), "-af", af,
         "-ac", "1", "-ar", str(OUT_AR), "-codec:a", "libmp3lame", "-b:a", OUT_BR,
         "-f", "mp3", str(tmp)],
        capture_output=True, text=True,
    )
    if proc.returncode != 0:
        tmp.unlink(missing_ok=True)
        die(f"ffmpeg 编码失败 ({out.name})：{proc.stderr.strip()[-500:]}")
    if not tmp.exists() or tmp.stat().st_size == 0:
        tmp.unlink(missing_ok=True)
        die(f"编码结果为空：{out.name}")
    tmp.replace(out)


def parse_picks(text: str | None, count: int) -> list[int]:
    if not text:
        return [1] * count
    vals = [int(x) for x in text.replace(" ", "").split(",") if x]
    if len(vals) != count:
        die(f"--picks 需要 {count} 个数（1 或 2），收到 {len(vals)} 个")
    if any(v not in (1, TAKES_PER_PHONEME) for v in vals):
        die("--picks 的每个值只能是 1 或 2（第几遍）")
    return vals


def main() -> None:
    parser = argparse.ArgumentParser(description="原始录音 → 音素 / 整词 mp3")
    parser.add_argument("input", type=Path, help="原始录音文件（m4a / wav / mp3 等）")
    parser.add_argument("--picks", default=None, help="15 个音素各取第几遍（1/2），逗号分隔；默认全取第 1 遍")
    parser.add_argument("--silence-db", type=float, default=-35.0, help="静音判定阈值（默认 -35dB）")
    parser.add_argument("--min-silence", type=float, default=0.35, help="最短静音切分时长秒（默认 0.35）")
    parser.add_argument("--pad", type=float, default=0.03, help="每段前后保留的余量秒（默认 0.03）")
    parser.add_argument("--out-root", type=Path, default=ROOT, help="输出根目录（默认游戏根目录）")
    parser.add_argument("--dry-run", action="store_true", help="只打印切段与映射，不写文件")
    args = parser.parse_args()

    raw = args.input.expanduser().resolve()
    if not raw.exists():
        die(f"找不到原始录音：{raw}")
    require_tools()
    phoneme_ids, word_ids = load_ids()
    expected = len(phoneme_ids) * TAKES_PER_PHONEME + len(word_ids)
    picks = parse_picks(args.picks, len(phoneme_ids))

    duration = probe_duration(raw)
    segments = detect_segments(raw, duration, args.silence_db, args.min_silence)
    print(f"原始录音 {duration:.2f}s，识别到 {len(segments)} 段（期望 {expected} 段）")
    if len(segments) != expected:
        for i, (s, e) in enumerate(segments, 1):
            print(f"  第 {i:02d} 段  {s:7.2f}s → {e:7.2f}s  ({e - s:.2f}s)")
        die(
            f"段数不对（{len(segments)} ≠ {expected}）。"
            "检查录音是否严格按说明顺序、每段之间是否留够停顿；"
            "可试 --silence-db -30（更易切）或 --silence-db -40（更严），"
            "或 --min-silence 0.25；每次先用 --dry-run 看切段。"
        )

    plan: list[tuple[Path, tuple[float, float], str]] = []
    idx = 0
    for i, pid in enumerate(phoneme_ids):
        takes = segments[idx:idx + TAKES_PER_PHONEME]
        idx += TAKES_PER_PHONEME
        chosen = takes[picks[i] - 1]
        plan.append((args.out_root / "assets/voices/phonemes" / f"{pid}.mp3", chosen, f"音素 {pid}（第 {picks[i]} 遍）"))
    for wid in word_ids:
        seg = segments[idx]
        idx += 1
        plan.append((args.out_root / "assets/voices/words" / f"{wid}.mp3", seg, f"整词 {wid}"))

    for out, (s, e), label in plan:
        print(f"  {label:<16} {s:7.2f}s → {e:7.2f}s  ({e - s:.2f}s)  → {out.relative_to(args.out_root)}")
    if args.dry_run:
        print("dry-run：未写文件。")
        return

    for out, seg, _label in plan:
        encode_segment(raw, seg, duration, out, args.pad)
    print(f"完成：写入 {len(plan)} 个 mp3（音素 {len(phoneme_ids)} + 整词 {len(word_ids)}）。")
    print("下一步：node tools/preview-audio.js 生成试听页逐条试听；再跑 node --test tests/*.test.js。")


if __name__ == "__main__":
    main()
