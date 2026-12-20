# 빛을 구운 방 (시험판)

주소: https://nsz25.github.io/MiMi/bake/

1인칭 시험판(fp/)의 큰 다다미방 하나를 바탕으로, 빛을 미리 계산해 그림(라이트맵)에 구워 두고
폰은 그 그림을 보여 주기만 하는 방식을 시험한 페이지야. 게임 본판(index.html)과 fp/ 는 건드리지 않았어.

## 어떻게 만들었나
- `src/textures.py`: 다다미, 나무(기둥·천장·툇마루·창살), 회벽, 창호지, 금박, 천, 족자, 자갈, 이끼, 돌, 잎, 기와 질감을 코드로 그림.
  (무료 실사 질감 사이트 Poly Haven, ambientCG 는 작업한 클라우드 컴퓨터의 네트워크에서 막혀 있어서 받지 못했어.)
- `tex/photo/`: **피피가 만들어 준 질감** 4장(다다미, 회벽, 나무 마루, 창호지). 원본은 `tex/photo/src/`.
  `src/photos.py` 가 이음새 없이 이어지게 다듬고, 평균 밝기를 코드 질감과 같게 맞춤 (명암이 바래지 않게).
  다다미는 헤리(테두리)가 긴 쪽 양옆에 오게 돌려서 한 장(0.9 x 1.8m)에 맞췄고, 마루는 판 한 장, 창호지는 격자 칸 안의 종이만 씀.
  `room.json` 의 `photo` 칸을 비우면 코드 질감으로 돌아감.
- `src/detail.py`: 질감에서 울퉁불퉁함(노멀맵)과 반들거림 차이(거칠기맵)를 뽑음. 페이지가 구운 빛 위에 결 명암을 아주 살짝 더함.
- `check/`: 브라우저 없이 페이지를 그려 보는 확인 장치 (headless-gl + three r162). `sh check/run.sh <폴더>` 로 시험 장면 7개를 PNG 로 찍고 한 장으로 모음.
  소프트웨어 그래픽이라 블룸·아이폰 속도는 여기서 알 수 없어. 주소 끝에 `?fps` 를 붙이면 페이지 구석에 1초당 그림 수가 나와.
- `src/build.py`: Blender(공식 파이썬 모듈 bpy 5.3)로 방·툇마루·마당을 짓고, Cycles 로 햇빛과 하늘빛, 반사광을 계산해
  라이트맵 세 장(방 안 2048, 창호지 1024, 마당 1024)에 구움. 내보낸 모양은 `room.glb`.
- `src/denoise.py`: Blender 에 들어 있는 OIDN 으로 라이트맵 노이즈 제거.
- `src/encode.py`: 밝기를 로그(2^-9 ~ 2^5)로 담아 8비트 WebP 로 저장 (`lm/`). 페이지가 다시 풀어서 씀.
- `src/meta.py`: 재질 표, 걷기 충돌 상자, 해 방향, 빛 기둥 자리를 `room.json` 으로.
- `index.html`: three.js 0.187. 실시간 조명·그림자 없이 구운 빛 + 질감 + 방 안에서 한 번 찍은 반사(바닥·칠·금박 윤기) + 약한 빛 번짐 + 빛 기둥·먼지.

## 직접 짠 빛 굽기 (baker/)
지금 올라간 빛 그림(lm/)은 블렌더 대신 직접 짠 C++ 프로그램 `baker/baker.cpp` 로 구운 거야.
- 블렌더에서 모양만 꺼냄 (`baker/export_geo.py`), 재질은 평균 색만 씀 (피피 사진의 평균 색 포함)
- 텍셀마다 반구로 광선 256번(마당 128번), 빛은 최대 5번 튕김. 해·하늘·튕긴 빛을 따로 계산해서 `<그룹>_sun / _sky / _bounce.f32` 로 따로도 저장함
- 창호지는 '보이는 빛 / 종이색' 으로 구워서 페이지가 피피의 창호지 사진을 곱함. 블렌더 판과 같은 밝기가 되게 0.67배로 맞춤
- 블렌더 판과 비교: 같은 밝기(가운데 값 99%), 얼룩(노이즈)은 더 적음. 4코어에서 방 안 약 15분, 창호지 약 10분, 마당 약 3분
- 블렌더 판으로 돌아가려면: 이 커밋 전의 `lm/` 와 `room.json` (paperTex 없음) 을 쓰면 돼

```
g++ -O3 -march=native -std=c++17 -pthread baker/baker.cpp -o baker.bin
python baker/export_geo.py <room_baked.blend> <작업폴더>   # 그다음 geo.json 의 사진 재질 평균 색을 바꿔 넣음
./baker.bin <작업폴더> <작업폴더> Near 2048 256; ./baker.bin ... Paper 1024 256; ./baker.bin ... Far 1024 128
python baker/to_exr.py <작업폴더> <exr폴더> Near:2048 Paper:1024:0.67 Far:1024
python src/denoise.py <exr폴더> Near Paper Far; python src/encode.py <exr폴더> lm
```

## 블렌더로 다시 굽는 법 (처음 판)
```
python src/textures.py tex
python src/build.py build
python src/build.py bake 256
python src/denoise.py <작업폴더> Near Paper Far
python src/encode.py <작업폴더> lm
python src/meta.py <작업폴더> .
npx gltfpack -i <작업폴더>/room.glb -o room.glb -cc -noq -kn -km -kv
```
