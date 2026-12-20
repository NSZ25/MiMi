# 페이지가 쓰는 webp/jpg 를 노드가 읽을 PNG 로 바꿈
import sys, os, glob
from PIL import Image
B = sys.argv[1]; O = '/tmp/harness_png'; os.makedirs(O, exist_ok=True)
for f in glob.glob(B + '/tex/*.jpg') + glob.glob(B + '/tex/photo/*.jpg') + glob.glob(B + '/lm/*.webp'):
    rel = os.path.relpath(f, B).replace('/', '__')
    Image.open(f).convert('RGBA').save(os.path.join(O, rel + '.png'))
print('ok')
