#!/bin/sh
# 진짜 크롬(소프트웨어 그래픽)으로 페이지를 찍음. 먼저 node check/serve.mjs . 8123 <three 폴더> 를 띄워 둘 것
# 실행: sh check/chrome.sh "pose=x,z,방향,위아래&ex=노출" 출력.png [포트]
timeout 200 google-chrome --headless=new --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist \
  --window-size=1280,590 --virtual-time-budget=90000 --screenshot="$2" "http://localhost:${3:-8123}/?$1" > /dev/null 2>&1
