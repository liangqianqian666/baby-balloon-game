#!/usr/bin/env python3
"""用 DashScope wan2.2-i2v-flash 把 12 张 CC 姿势图变成小动图（透明底循环 WebP）。

流程：姿势图垫白底 → 图生视频（5s）→ ffmpeg 抽 15fps 帧 → 自动挑动作最大的一段（21 帧≈1.4s）
→ 逐帧去白底 → 统一裁剪对齐 → 存 assets/images/anim/<id>.webp（~1.4s 循环，配合 stepAnimMs）。
密钥读 ccmamaenglish/.env 的 DASHSCOPE_API_KEY。

用法（用 ccmamaenglish 的 venv，含 Pillow + numpy）：
  ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-anims.py            # 生成全部 12 个
  ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-anims.py --only turn,clap
  ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-anims.py --reuse     # 复用 _raw/anim/*.mp4 不调 API
输出：assets/images/anim/<id>.webp；原始视频留 assets/images/_raw/anim/<id>.mp4（gitignore）
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "images" / "anim"
RAW_DIR = ROOT / "assets" / "images" / "_raw" / "anim"
ENV_FILE = Path.home() / "sisiprojects" / "ccmamaenglish" / ".env"
SUBMIT_URL = "https://dashscope.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis"
TASK_URL = "https://dashscope.aliyuncs.com/api/v1/tasks/"
MODEL = "wan2.2-i2v-flash"

FPS = 15
WINDOW_FRAMES = 21      # 21 帧 @15fps ≈ 1.4s（= CONFIG.stepAnimMs）
FRAME_MS = 67
MAX_SIDE = 384

STYLE = (
    "Flat 2D cartoon sticker style, keep the exact same character design, outfit, colors and thick navy outlines. "
    "Fixed camera, full body centered on pure white background. Smooth natural motion, no text, no watermark, no zoom."
)
ANIMS = {
    "jump": "The girl jumps up into the air and lands, swinging her arms high overhead, repeating happily.",
    "clap": "The girl claps her hands together in front of her chest rhythmically, hands clearly meet and separate, smiling.",
    "stomp": "The girl lifts one foot and stomps it down firmly on the floor repeatedly, fists clenched, determined.",
    "wave": "The girl raises one hand and waves it left and right cheerfully in greeting, repeating.",
    "sit": "The girl sits down from standing: she bends her knees and sits down onto the small stool behind her, then rests her hands on her knees, smiling.",
    "stand": "The girl stands up from the stool, rising from sitting to standing on her feet with her arms relaxed down at her sides, smiling happily. Keep her arms down, no raised arms, no stretching.",
    "touch-nose": "The girl taps the tip of her own nose with her index finger repeatedly, smiling.",
    "touch-head": "The girl pats the top of her own head with both hands repeatedly, smiling.",
    "turn": "The girl turns around in a full circle on the spot, spinning 360 degrees, scarf and cardigan swinging, then faces the camera again.",
    "wash": "The girl rubs her hands together with white soap bubbles in front of her chest, washing hands, smiling.",
    "brush": "The girl brushes her teeth with a toothbrush, moving the toothbrush back and forth in her mouth, smiling.",
    "dance": "The girl dances happily on the spot, swaying her body and waving her arms, stepping side to side.",
}


def load_key() -> str:
    for line in ENV_FILE.read_text().splitlines():
        if line.startswith("DASHSCOPE_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("缺少 DASHSCOPE_API_KEY（ccmamaenglish/.env）")


# 个别动作用另一张姿势图做视频起点：stand 从坐姿起立、sit 从站姿坐下，动作才读得出「站起来 / 坐下」
BASE = {"stand": "sit", "sit": "coach"}


def pose_data_url(pose_id: str) -> str:
    base = BASE.get(pose_id, pose_id)
    im = Image.open(ROOT / "assets" / "images" / f"{base}.webp").convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    buf = io.BytesIO()
    bg.convert("RGB").save(buf, format="JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def generate_video(key: str, pose_id: str, retries: int = 3) -> bytes:
    body = {
        "model": MODEL,
        "input": {"img_url": pose_data_url(pose_id), "prompt": STYLE + " " + ANIMS[pose_id]},
        "parameters": {"resolution": "480P", "prompt_extend": False},
    }
    req = urllib.request.Request(
        SUBMIT_URL, data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "X-DashScope-Async": "enable"},
    )
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                task_id = json.loads(r.read())["output"]["task_id"]
            url = poll_task(key, task_id)
            return urllib.request.urlopen(url, timeout=120).read()
        except Exception as e:  # 限流/网络抖动重试
            if attempt == retries - 1:
                raise SystemExit(f"{pose_id} 视频生成失败: {e}")
            time.sleep(2 ** (attempt + 1))
    raise AssertionError("unreachable")


def poll_task(key: str, task_id: str, timeout_s: int = 480) -> str:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        req = urllib.request.Request(TASK_URL + task_id, headers={"Authorization": "Bearer " + key})
        with urllib.request.urlopen(req, timeout=30) as r:
            out = json.loads(r.read())["output"]
        st = out["task_status"]
        if st == "SUCCEEDED":
            return out["video_url"]
        if st in ("FAILED", "CANCELED", "UNKNOWN"):
            raise RuntimeError(f"task {st}: {out.get('message', '')}")
        time.sleep(5)
    raise RuntimeError("poll timeout")


def extract_frames(mp4: Path, out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-vf", f"fps={FPS}", str(out_dir / "f%03d.png")],
        check=True,
    )
    return sorted(out_dir.glob("f*.png"))


def cut_bg(arr: np.ndarray) -> np.ndarray:
    """近白底 → 透明：只去与四周连通的近白区域（保留脸/眼白等内部白色）。"""
    h, w, _ = arr.shape
    near_white = (arr[:, :, 0] > 225) & (arr[:, :, 1] > 225) & (arr[:, :, 2] > 225)
    seen = np.zeros((h, w), dtype=bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near_white[y, x] and not seen[y, x]:
                seen[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near_white[y, x] and not seen[y, x]:
                seen[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        if y > 0 and near_white[y - 1, x] and not seen[y - 1, x]:
            seen[y - 1, x] = True; dq.append((y - 1, x))
        if y + 1 < h and near_white[y + 1, x] and not seen[y + 1, x]:
            seen[y + 1, x] = True; dq.append((y + 1, x))
        if x > 0 and near_white[y, x - 1] and not seen[y, x - 1]:
            seen[y, x - 1] = True; dq.append((y, x - 1))
        if x + 1 < w and near_white[y, x + 1] and not seen[y, x + 1]:
            seen[y, x + 1] = True; dq.append((y, x + 1))
    rgba = np.dstack([arr, np.full((h, w), 255, dtype=np.uint8)])
    rgba[seen, 3] = 0
    return rgba


def pick_window(frames: list[np.ndarray], window: int) -> list[int]:
    """选动作幅度最大的一段（帧差和最大）；帧数不足则全取。"""
    if len(frames) <= window:
        return list(range(len(frames)))
    small = [arr[::8, ::8].astype(np.int16) for arr in frames]
    diffs = [0.0] + [float(np.abs(small[i] - small[i - 1]).mean()) for i in range(1, len(small))]
    best_start, best_score = 0, -1.0
    for s in range(0, len(frames) - window + 1):
        score = sum(diffs[s + 1:s + window])
        if score > best_score:
            best_start, best_score = s, score
    return list(range(best_start, best_start + window))


def build_webp(frame_paths: list[Path], dest: Path) -> None:
    arrays = [np.array(Image.open(p).convert("RGB")) for p in frame_paths]
    idx = pick_window(arrays, WINDOW_FRAMES)
    rgba = [cut_bg(arrays[i]) for i in idx]
    # 统一裁剪框：所有帧取并集包围盒，保证动作时角色不漂移
    x0 = y0 = 10 ** 9
    x1 = y1 = -1
    for arr in rgba:
        ys, xs = np.nonzero(arr[:, :, 3])
        if len(xs) == 0:
            continue
        x0 = min(x0, int(xs.min())); x1 = max(x1, int(xs.max()))
        y0 = min(y0, int(ys.min())); y1 = max(y1, int(ys.max()))
    pad = int(max(x1 - x0, y1 - y0) * 0.04)
    x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
    x1 = min(arrays[0].shape[1], x1 + pad + 1); y1 = min(arrays[0].shape[0], y1 + pad + 1)
    imgs = []
    for arr in rgba:
        im = Image.fromarray(arr, "RGBA").crop((x0, y0, x1, y1))
        im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
        imgs.append(im)
    dest.parent.mkdir(parents=True, exist_ok=True)
    imgs[0].save(
        dest, format="WEBP", save_all=True, append_images=imgs[1:],
        duration=FRAME_MS, loop=0, quality=72, method=4, background=(0, 0, 0, 0),
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="逗号分隔的动作 id（默认全部）")
    ap.add_argument("--reuse", action="store_true", help="复用 _raw/anim 下已有 mp4，不调 API")
    args = ap.parse_args()
    ids = [s.strip() for s in args.only.split(",") if s.strip()] or list(ANIMS.keys())
    unknown = [i for i in ids if i not in ANIMS]
    if unknown:
        raise SystemExit(f"未知动作 id: {unknown}")

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    key = "" if args.reuse else load_key()
    for pid in ids:
        mp4 = RAW_DIR / f"{pid}.mp4"
        if not (args.reuse and mp4.exists()):
            print(f"→ {pid} 生成视频", flush=True)
            mp4.write_bytes(generate_video(key, pid))
        with tempfile.TemporaryDirectory() as td:
            frames = extract_frames(mp4, Path(td))
            dest = OUT_DIR / f"{pid}.webp"
            build_webp(frames, dest)
            print(f"  已写入 {dest.relative_to(ROOT)} ({dest.stat().st_size // 1024} KB)", flush=True)
    print("完成", len(ids), "个动图")


if __name__ == "__main__":
    main()
