#!/usr/bin/env bash
set -euo pipefail
OUT=jenga-out; rm -rf "$OUT"; mkdir -p "$OUT"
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
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///jenga-tower' "$PKG"
dump_ui() { adb shell rm -f /sdcard/j.xml; adb shell uiautomator dump /sdcard/j.xml >/dev/null 2>&1 || return 1; adb pull /sdcard/j.xml "$OUT/ui.xml" >/dev/null 2>&1; }
FOUND=""
for i in $(seq 1 24); do
  sleep 5
  dump_ui || continue
  if grep -q 'text="Bump table"' "$OUT/ui.xml"; then FOUND=1; break; fi
done
adb exec-out screencap -p > "$OUT/initial.png"
if [ -z "$FOUND" ]; then echo "Jenga Tower never mounted"; grep -o 'text="[^"]*"' "$OUT/ui.xml" | sort -u | head -20 || true; exit 1; fi
python3 -m pip install -q pillow numpy
grep -o 'text="[^"]*\(Drag a block\|pulled out\|fell\)[^"]*"' "$OUT/ui.xml" > "$OUT/readout_before.txt" || true
read -r CX CY CW CH < <(python3 - <<'PY'
import xml.etree.ElementTree as E,re
n=next(n for n in E.parse('jenga-out/ui.xml').iter('node') if (n.get('content-desc') or '').startswith("A Jenga"))
x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')));print(x,y,r-x,b-y)
PY
)
echo "view $CX $CY $CW $CH"
# a slow drag across a middle block pulls it out
X0=$((CX + CW*50/100)); Y0=$((CY + CH*55/100)); X1=$((CX + CW*88/100))
adb shell input swipe "$X0" "$Y0" "$X1" "$Y0" 1400
sleep 3
adb exec-out screencap -p > "$OUT/after_pull.png"
dump_ui || true
grep -o 'text="[^"]*\(Drag a block\|pulled out\|fell\)[^"]*"' "$OUT/ui.xml" > "$OUT/readout_after.txt" || true
echo "readout after pull: $(cat $OUT/readout_after.txt)"
if grep -q 'fell' "$OUT/readout_after.txt"; then echo "The tower fell after pulling one block"; exit 1; fi
if ! grep -q 'pulled out' "$OUT/readout_after.txt"; then echo "No block was pulled out"; exit 1; fi
# a drag on empty space orbits the view
adb shell input swipe $((CX + CW*6/100)) $((CY + CH*8/100)) $((CX + CW*40/100)) $((CY + CH*12/100)) 500
sleep 2
adb exec-out screencap -p > "$OUT/after_orbit.png"
# bump the table
read -r SX SY < <(python3 - <<'PY'
import xml.etree.ElementTree as E,re
n=next(n for n in E.parse('jenga-out/ui.xml').iter('node') if n.get('text')=='Bump table')
x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')));print((x+r)//2,(y+b)//2)
PY
)
adb shell input tap "$SX" "$SY"
sleep 1
adb exec-out screencap -p > "$OUT/bumping.png"
sleep 6
adb exec-out screencap -p > "$OUT/bumped.png"
dump_ui || true
adb logcat -d > "$OUT/logcat.txt"
python3 - "$CX" "$CY" "$CW" "$CH" <<'PY'
from PIL import Image
import numpy as np,re,sys
cx,cy,cw,ch=map(int,sys.argv[1:5])
def crop(n): return np.array(Image.open(f'jenga-out/{n}.png').convert('RGB').crop((cx,cy,cx+cw,cy+ch))).astype(float)
a,p,o,b=crop('initial'),crop('after_pull'),crop('after_orbit'),crop('bumped')
wood=lambda i:(i[:,:,0]>i[:,:,2]+40)&(i[:,:,0]>120)&(i[:,:,1]>80)
green=lambda i:(i[:,:,1]>i[:,:,0]+10)&(i[:,:,1]>i[:,:,2]+5)&(i.max(axis=2)<140)
print('wood',wood(a).mean(),'felt',green(a).mean())
assert wood(a).mean()>0.03,'Tower did not render'
print('change pull',np.abs(a-p).mean(),'orbit',np.abs(p-o).mean(),'bump',np.abs(o-b).mean())
assert np.abs(a-p).mean()>0.3,'Pull drag did not change the scene'
assert np.abs(p-o).mean()>0.3,'Orbit drag did not change the scene'
assert np.abs(o-b).mean()>0.3,'Bump did not change the scene'
log=open('jenga-out/logcat.txt').read();assert log.strip(),'Missing native logs'
assert not re.search(r'ANR in com\.anonymous\.nativeletshowcase|Cmdline: com\.anonymous\.nativeletshowcase|>>> com\.anonymous\.nativeletshowcase <<<|Shader compilation failed|FATAL EXCEPTION',log),'Native crash or shader failure'
open('jenga-out/summary.txt','w').write('PASS native jenga tower render, pull, orbit and bump changed the scene, no detected crash on tested path\n')
PY
