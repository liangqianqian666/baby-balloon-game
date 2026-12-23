#!/usr/bin/env python3
"""用 DashScope qwen-image-2.0 按 CC 三视图/贴纸参考图生成 12 张动作姿势图 + 1 张待命图。

参考图来自 ccmamaenglish 图库（不入库）：
  ~/sisiprojects/ccmamaenglish/brand/ccmama-character-turnaround-sheet.png
  ~/sisiprojects/ccmamaenglish/brand/ccmama-sticker-sheet-poses.png
密钥读 ccmamaenglish/.env 的 DASHSCOPE_API_KEY（与 CosyVoice 同 key）。

用法（用 ccmamaenglish 的 venv，含 Pillow）：
  ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-poses.py            # 生成全部 13 张
  ~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-poses.py --only jump,clap
输出：assets/images/<id>.webp（透明背景，512px 内），原始图留在 assets/images/_raw/（gitignore）
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT.parent.parent
OUT_DIR = ROOT / "assets" / "images"
RAW_DIR = OUT_DIR / "_raw"
BRAND = Path.home() / "sisiprojects" / "ccmamaenglish" / "brand"
ENV_FILE = Path.home() / "sisiprojects" / "ccmamaenglish" / ".env"
ENDPOINT = "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation"
MODEL = "qwen-image-2.0"
REF_FILES = ["ccmama-character-turnaround-sheet.png", "ccmama-sticker-sheet-poses.png"]

STYLE = (
    "参考图里的角色 CC：浅蓝C形双丸子头、圆眼镜、浅蓝围巾、橙色开衫、胸口C徽章、深蓝粗描边。"
    "扁平卡通贴纸风，保持原配色、服装和描边。全身入画，站在纯白背景中央。"
    "画面里不要任何文字、字母、气泡或水印。"
)
NEGATIVE = "文字, 字母, 水印, 签名, 多余的手, 缺手, 变形, 换装, 背景杂物, 阴影"

POSES = {
    "coach": "CC 正面站好微笑待命，双手自然垂在身侧，双脚并拢，像小教练准备上课。",
    "jump": "CC 在跳：双脚离地跃起，双臂高举过头顶，开心大笑。",
    "clap": "CC 在拍手：双手抬到胸前掌心相对做拍手动作，开心微笑。",
    "stomp": "CC 在跺脚：一只脚抬起用力向下跺，身体微微前倾，双手握拳在身体两侧，表情认真。",
    "wave": "CC 在挥手：一只手举高左右挥手打招呼，另一只手放在身侧，张嘴笑。",
    "sit": "CC 坐在一张小圆凳上：双手放在膝盖上，双腿并拢，微笑。",
    "stand": "CC 站起来伸懒腰：身体站得笔直，双臂向上伸直，脚尖踮起，开心。",
    "touch-nose": "CC 用手摸鼻子：一只手伸出食指轻点自己的鼻子，另一只手放在身侧，微笑。",
    "touch-head": "CC 用手摸头：双手举过头顶轻轻摸自己的头发，微笑。",
    "turn": "CC 在原地转圈转身：身体半侧过去、一只脚踮起带动旋转，围巾和衣角飘起来，身边有一条弧形旋转动线，回头看。",
    "wash": "CC 在洗手：双手在身前搓洗，手上有一团白色泡泡，微笑。",
    "brush": "CC 在刷牙：一只手拿着牙刷放在嘴边刷牙，另一只手叉腰，微笑。",
    "dance": "CC 在跳舞：一只脚点地、双手张开摆出舞蹈姿势，身体微微侧倾，开心大笑。",
}


def load_key() -> str:
    for line in ENV_FILE.read_text().splitlines():
        if line.startswith("DASHSCOPE_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("缺少 DASHSCOPE_API_KEY（ccmamaenglish/.env）")


def ref_data_url(path: Path, max_side: int = 768) -> str:
    im = Image.open(path).convert("RGB")
    im.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def generate(key: str, refs: list[str], pose_id: str, prompt: str, retries: int = 4) -> bytes:
    body = {
        "model": MODEL,
        "input": {"messages": [{"role": "user", "content": [{"image": r} for r in refs] + [{"text": prompt}]}]},
        "parameters": {"negative_prompt": NEGATIVE, "watermark": False, "prompt_extend": False},
    }
    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
    )
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=240) as r:
                out = json.loads(r.read())
            url = out["output"]["choices"][0]["message"]["content"][0]["image"]
            return urllib.request.urlopen(url, timeout=120).read()
        except Exception as e:  # 限流/网络抖动重试
            if attempt == retries - 1:
                raise SystemExit(f"{pose_id} 生成失败: {e}")
            time.sleep(2 ** (attempt + 1))
    raise AssertionError("unreachable")


def cut_background(im: Image.Image) -> Image.Image:
    """纯白底 → 透明：从四角泛洪去掉近白背景，保留角色内部白色（脸/眼白）。"""
    rgb = im.convert("RGB")
    w, h = rgb.size
    mark = (255, 0, 255)
    for corner in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        ImageDraw.floodfill(rgb, corner, mark, thresh=60)
    px = rgb.load()
    alpha = Image.new("L", (w, h), 255)
    ap = alpha.load()
    for y in range(h):
        for x in range(w):
            if px[x, y] == mark:
                ap[x, y] = 0
    out = im.convert("RGBA")
    out.putalpha(alpha)
    return out


def export_webp(png_bytes: bytes, dest: Path, size: int = 512) -> None:
    im = Image.open(io.BytesIO(png_bytes))
    im = cut_background(im)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
        # 四周留一点透明边，避免贴边；按最长边缩到 size 内
        pad = int(max(im.size) * 0.04)
        canvas = Image.new("RGBA", (im.size[0] + pad * 2, im.size[1] + pad * 2), (0, 0, 0, 0))
        canvas.paste(im, (pad, pad))
        im = canvas
        im.thumbnail((size, size), Image.LANCZOS)
    im.save(dest, format="WEBP", quality=88, method=6)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="逗号分隔的动作 id（默认全部）")
    args = ap.parse_args()
    ids = [s.strip() for s in args.only.split(",") if s.strip()] or list(POSES.keys())
    unknown = [i for i in ids if i not in POSES]
    if unknown:
        raise SystemExit(f"未知动作 id: {unknown}")

    key = load_key()
    refs = [ref_data_url(BRAND / f) for f in REF_FILES]
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for pid in ids:
        prompt = STYLE + POSES[pid]
        print(f"→ {pid}", flush=True)
        png = generate(key, refs, pid, prompt)
        (RAW_DIR / f"{pid}.png").write_bytes(png)
        export_webp(png, OUT_DIR / f"{pid}.webp")
        print(f"  已写入 assets/images/{pid}.webp", flush=True)
    print("完成", len(ids), "张")


if __name__ == "__main__":
    main()
