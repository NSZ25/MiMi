# 시험 장면 PNG 들을 한 장에 모아 보기 (전/후 비교용). 실행: python sheet.py <폴더> <출력.png> [다른 폴더]
import sys, os, glob
from PIL import Image
a = sys.argv[1]; out = sys.argv[2]; b = sys.argv[3] if len(sys.argv) > 3 else None
files = sorted(glob.glob(os.path.join(a, 'three_*.png')))
rows = [files] + ([[os.path.join(b, os.path.basename(f)) for f in files]] if b else [])
w, h = Image.open(files[0]).size; s = 0.5
sheet = Image.new('RGB', (int(w * s) * len(files), int(h * s) * len(rows)))
for r, row in enumerate(rows):
    for i, f in enumerate(row):
        if os.path.exists(f): sheet.paste(Image.open(f).convert('RGB').resize((int(w * s), int(h * s))), (i * int(w * s), r * int(h * s)))
sheet.save(out); print(out, len(files), 'scenes')
