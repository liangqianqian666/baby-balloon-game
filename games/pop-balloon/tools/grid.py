# 给源图生成带原图坐标的网格缩略图，用来目测标注框坐标
# 用法：~/sisiprojects/ccmamaenglish/.venv/bin/python tools/grid.py <图片> [输出] [边长=600]
import sys
from PIL import Image, ImageDraw

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/grid.png'
size = int(sys.argv[3]) if len(sys.argv) > 3 else 600
im = Image.open(src).convert('RGB')
scale = im.width / size
im = im.resize((size, size))
d = ImageDraw.Draw(im)
step = size // 6
for i in range(0, size, step):
    d.line([(i, 0), (i, size)], fill=(255, 0, 0), width=1)
    d.line([(0, i), (size, i)], fill=(255, 0, 0), width=1)
    d.text((i + 2, 2), str(int(i * scale)), fill=(255, 0, 0))
    d.text((2, i + 2), str(int(i * scale)), fill=(255, 0, 0))
im.save(out)
print(out)
