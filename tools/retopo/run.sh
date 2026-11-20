#!/bin/bash
# 주황 고양이 리토폴로지 한 번에 돌리기 (Git Bash). 결과: <작업폴더>/d.blend — 확인 뒤 blender/ 로 복사해 쓴다.
#   bash tools/retopo/run.sh <원본.blend> <작업폴더> [blender.exe]
# 순서: a 좌우 대칭 사각면 리메시 → b 꼬리 고리·눈 둘레 루프·눈알·수염 → c 심·UV·텍스처 옮겨 굽기·눈 그리기 → d 가중치 옮기기·리그에 붙이기
# 그 뒤: blender -b <결과.blend> --python tools/blender_bake_import.py, tools/blender_export_tabby.py
set -e
SRC="$1"; W="$2"; B="${3:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"
T="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$W"
"$B" -b "$SRC"        --python "$T/a_remesh.py" -- "$W/a.blend" 6000 0 2>&1 | grep -E "^\[A\]|Error|Traceback"
"$B" -b "$W/a.blend"  --python "$T/b_build.py"  -- "$W/b.blend" 2>&1 | grep -E "^\[B\]|Error|Traceback"
"$B" -b "$W/b.blend"  --python "$T/c_uv.py"     -- "$W/c.blend" "$W/tabby_retopo_basecolor.png" 2>&1 | grep -E "^\[C\]|Error|Traceback"
"$B" -b "$W/c.blend"  --python "$T/d_rig.py"    -- "$W/d.blend" 2>&1 | grep -E "^\[D\]|Error|Traceback"
