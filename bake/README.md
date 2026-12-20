# 빛을 구운 방 (시험판)

주소: https://nsz25.github.io/MiMi/bake/

1인칭 시험판(fp/)의 큰 다다미방 하나를 바탕으로, 빛을 미리 계산해 그림(라이트맵)에 구워 두고
폰은 그 그림을 보여 주기만 하는 방식을 시험한 페이지야. 게임 본판(index.html)과 fp/ 는 건드리지 않았어.

## 어떻게 만들었나
- `src/textures.py`: 다다미, 나무(기둥·천장·툇마루·창살), 회벽, 창호지, 금박, 천, 족자, 자갈, 이끼, 돌, 잎, 기와 질감을 코드로 그림.
  모든 질감은 이 스크립트가 직접 만든 것이라 출처 표기가 필요한 외부 자료는 없어.
  (무료 실사 질감 사이트 Poly Haven, ambientCG 는 작업한 클라우드 컴퓨터의 네트워크에서 막혀 있어서 받지 못했어.)
- `src/build.py`: Blender(공식 파이썬 모듈 bpy 5.3)로 방·툇마루·마당을 짓고, Cycles 로 햇빛과 하늘빛, 반사광을 계산해
  라이트맵 세 장(방 안 2048, 창호지 1024, 마당 1024)에 구움. 내보낸 모양은 `room.glb`.
- `src/denoise.py`: Blender 에 들어 있는 OIDN 으로 라이트맵 노이즈 제거.
- `src/encode.py`: 밝기를 로그(2^-9 ~ 2^5)로 담아 8비트 WebP 로 저장 (`lm/`). 페이지가 다시 풀어서 씀.
- `src/meta.py`: 재질 표, 걷기 충돌 상자, 해 방향, 빛 기둥 자리를 `room.json` 으로.
- `index.html`: three.js 0.187. 실시간 조명·그림자 없이 구운 빛 + 질감 + 방 안에서 한 번 찍은 반사(바닥·칠·금박 윤기) + 약한 빛 번짐 + 빛 기둥·먼지.

## 다시 굽는 법 (클라우드 컴퓨터에서)
```
python src/textures.py tex
python src/build.py build
python src/build.py bake 256
python src/denoise.py <작업폴더> Near Paper Far
python src/encode.py <작업폴더> lm
python src/meta.py <작업폴더> .
npx gltfpack -i <작업폴더>/room.glb -o room.glb -cc -noq -kn -km -kv
```
