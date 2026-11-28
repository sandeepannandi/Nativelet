#!/usr/bin/env bash
set -euo pipefail
OUT=cube-out; rm -rf "$OUT"; mkdir -p "$OUT"
PKG=com.anonymous.nativeletshowcase
dump_diag() {
  adb logcat -b all -d > "$OUT/exit-logcat.txt" 2>&1 || true
  echo "=== diagnostics ==="
  grep -E "am_crash|am_anr|Fatal signal|FATAL EXCEPTION|AndroidRuntime: Shutting down VM|ReactNativeJS|Skia|RNSkia" "$OUT/exit-logcat.txt" | grep -vE "uiautomator|chatty" | head -80 | cut -c1-240 || true
  echo "--- app pid now: $(adb shell pidof $PKG 2>&1 | head -1)"
}
trap dump_diag EXIT
adb install -r "$1"
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///rubiks-cube' "$PKG"
dump_ui() { adb shell rm -f /sdcard/cube.xml; adb shell uiautomator dump /sdcard/cube.xml >/dev/null 2>&1 || return 1; adb pull /sdcard/cube.xml "$OUT/ui.xml" >/dev/null 2>&1; }
FOUND=""
for i in $(seq 1 24); do
  sleep 5
  dump_ui || continue
  if grep -q 'text="Scramble"' "$OUT/ui.xml"; then FOUND=1; break; fi
done
adb exec-out screencap -p > "$OUT/initial.png"
if [ -z "$FOUND" ]; then echo "Rubik's Cube never mounted"; grep -o 'text="[^"]*"' "$OUT/ui.xml" | sort -u | head -20 || true; exit 1; fi
python3 -m pip install -q pillow numpy
# the cube view bounds come from its accessibility label
read -r CX CY CW CH < <(python3 - <<'PY'
import xml.etree.ElementTree as E,re
n=next(n for n in E.parse('cube-out/ui.xml').iter('node') if (n.get('content-desc') or '').startswith("A Rubik"))
x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')));print(x,y,r-x,b-y)
PY
)
# a drag across the front face turns a layer
X0=$((CX + CW*45/100)); Y0=$((CY + CH*58/100)); X1=$((CX + CW*80/100))
adb shell input swipe "$X0" "$Y0" "$X1" "$Y0" 500
sleep 2
adb exec-out screencap -p > "$OUT/after_drag.png"
# a drag on empty space turns the whole cube
adb shell input swipe $((CX + CW*8/100)) $((CY + CH*12/100)) $((CX + CW*55/100)) $((CY + CH*20/100)) 400
sleep 2
adb exec-out screencap -p > "$OUT/after_orbit.png"
# scramble through the button
read -r SX SY < <(python3 - <<'PY'
import xml.etree.ElementTree as E,re
n=next(n for n in E.parse('cube-out/ui.xml').iter('node') if n.get('text')=='Scramble')
x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')));print((x+r)//2,(y+b)//2)
PY
)
adb shell input tap "$SX" "$SY"
sleep 3
adb exec-out screencap -p > "$OUT/scrambling.png"
sleep 25
adb exec-out screencap -p > "$OUT/scrambled.png"
dump_ui || true
adb logcat -d > "$OUT/logcat.txt"
python3 - "$CX" "$CY" "$CW" "$CH" <<'PY'
from PIL import Image
import numpy as np,re,sys
cx,cy,cw,ch=map(int,sys.argv[1:5])
def crop(n): return np.array(Image.open(f'cube-out/{n}.png').convert('RGB').crop((cx,cy,cx+cw,cy+ch))).astype(float)
a,d,o,s=crop('initial'),crop('after_drag'),crop('after_orbit'),crop('scrambled')
# sticker colours must be present: strong green, red, white on the first picture
def frac(img,f): return f(img).mean()
green=lambda i:(i[:,:,1]>i[:,:,0]+60)&(i[:,:,1]>i[:,:,2]+40)
red=lambda i:(i[:,:,0]>i[:,:,1]+80)&(i[:,:,0]>i[:,:,2]+80)
white=lambda i:(i.min(axis=2)>200)
print('green',frac(a,green),'red',frac(a,red),'white',frac(a,white))
assert frac(a,green)>0.01 and frac(a,red)>0.01 and frac(a,white)>0.003,'Cube did not render'
print('change drag',np.abs(a-d).mean(),'orbit',np.abs(d-o).mean(),'scramble',np.abs(o-s).mean())
assert np.abs(a-d).mean()>0.5,'Layer drag did not change the cube'
assert np.abs(d-o).mean()>0.5,'Orbit drag did not change the cube'
assert np.abs(o-s).mean()>0.5,'Scramble did not change the cube'
log=open('cube-out/logcat.txt').read();assert log.strip(),'Missing native logs'
assert not re.search(r'ANR in com\.anonymous\.nativeletshowcase|Cmdline: com\.anonymous\.nativeletshowcase|>>> com\.anonymous\.nativeletshowcase <<<|Shader compilation failed|FATAL EXCEPTION',log),'Native crash or shader failure'
open('cube-out/summary.txt','w').write('PASS native rubiks cube render, layer drag, orbit and scramble changed the scene, no detected crash on tested path\n')
PY
