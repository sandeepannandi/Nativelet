#!/usr/bin/env bash
# Camera Shutter on the Android emulator: mount it, tap to focus, turn slow
# motion on, press the shutter and catch the blades closed, then check that the
# frame landed in the film strip. Fails closed: any check that cannot be shown
# from the screenshots exits non-zero.
set -euo pipefail
OUT=shutter-out; rm -rf "$OUT"; mkdir -p "$OUT"
PKG=com.anonymous.nativeletshowcase
dump_diag() {
  adb logcat -b all -d > "$OUT/exit-logcat.txt" 2>&1 || true
  echo "=== diagnostics ==="
  grep -E "am_crash|am_anr|Fatal signal|FATAL EXCEPTION|AndroidRuntime: Shutting down VM|ReactNativeJS" "$OUT/exit-logcat.txt" | grep -vE "uiautomator|chatty" | head -12 | cut -c1-200 || true
  echo "--- app pid now: $(adb shell pidof $PKG 2>&1 | head -1)"
  # The last thing in the log, so the tail of the job shows what the screen held.
  echo "=== SCREEN: dumps=$(ls -1 "$OUT"/ui*.xml 2>/dev/null | wc -l) resumed=$(adb shell dumpsys activity activities 2>/dev/null | grep -m1 mResumedActivity | tr -d '\r' | cut -c1-120)"
  echo "=== DESC: $(grep -o 'content-desc="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -8 | tr '\n' ' ' | cut -c1-300)"
  echo "=== TEXT: $(grep -o 'text="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -8 | tr '\n' ' ' | cut -c1-300)"
}
trap dump_diag EXIT
adb install -r "$1"
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///camera-shutter' "$PKG"
dump_ui() { adb shell rm -f /sdcard/shutter.xml; adb shell uiautomator dump /sdcard/shutter.xml >/dev/null 2>&1 || return 1; adb pull /sdcard/shutter.xml "$OUT/ui.xml" >/dev/null 2>&1; }
FOUND=""
for i in $(seq 1 24); do
  sleep 5
  dump_ui || continue
  if grep -q 'Camera shutter' "$OUT/ui.xml"; then FOUND=1; break; fi
done
adb exec-out screencap -p > "$OUT/01-initial.png"
echo "--- dumps so far: $(ls -1 "$OUT"/ui*.xml 2>/dev/null | wc -l)"
echo "--- content-desc on screen:"
grep -o 'content-desc="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -20 || true
echo "--- text on screen:"
grep -o 'text="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -20 || true
echo "--- focused activity: $(adb shell dumpsys activity activities 2>/dev/null | grep -m1 mResumedActivity | cut -c1-160)"
if [ -z "$FOUND" ]; then echo "Camera Shutter never mounted"; exit 1; fi
echo "--- card found"
python3 -m pip install -q pillow numpy
read -r CX CY CW CH < <(python3 - <<'PY'
import xml.etree.ElementTree as E,re
n=next(n for n in E.parse('shutter-out/ui.xml').iter('node') if (n.get('content-desc') or '').startswith('Camera shutter'))
x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')));print(x,y,r-x,b-y)
PY
)
echo "card bounds: $CX $CY $CW $CH"
# Tap the mug: the lens should hunt and lock, and the box turns green.
FX=$((CX + CW*36/100)); FY=$((CY + CH*60/100))
adb shell input tap "$FX" "$FY"
sleep 1
adb exec-out screencap -p > "$OUT/02-focused.png"
sleep 1
adb exec-out screencap -p > "$OUT/03-locked.png"
# Slow motion on, so the blades stay closed long enough to catch them.
KX=$((CX + CW*906/1000)); KY=$((CY + CH*908/1000))
adb shell input tap "$KX" "$KY"
sleep 1
adb exec-out screencap -p > "$OUT/04-slow.png"
# Press the shutter and grab frames through the snap.
SX=$((CX + CW/2)); SY=$((CY + CH*908/1000))
adb shell input tap "$SX" "$SY"
for i in 1 2 3 4 5 6; do adb exec-out screencap -p > "$OUT/05-snap-$i.png"; done
sleep 3
adb exec-out screencap -p > "$OUT/06-after.png"
dump_ui || true
adb logcat -d > "$OUT/logcat.txt"
python3 - "$CX" "$CY" "$CW" "$CH" <<'PY'
from PIL import Image
import numpy as np, sys, json
cx,cy,cw,ch=map(int,sys.argv[1:5])
def load(n): return Image.open(f'shutter-out/{n}.png').convert('RGB')
def crop(img, fx0,fy0,fx1,fy1):
    return img.crop((cx+int(cw*fx0), cy+int(ch*fy0), cx+int(cw*fx1), cy+int(ch*fy1)))
init=load('01-initial.png'); foc=load('02-focused.png'); lock=load('03-locked.png')
slow=load('04-slow.png'); after=load('06-after.png')
res={}
a=np.array(crop(init,0.1,0.1,0.9,0.9)).astype(float)
res['frame_std']=float(a.std())
# green lock box near the tap point
f=np.array(crop(lock,0.20,0.44,0.52,0.76)).astype(int)
green=((f[:,:,1]-f[:,:,0])>40)&((f[:,:,1]-f[:,:,2])>30)&(f[:,:,1]>120)
res['lock_green_px']=int(green.sum())
# the clock fills amber when slow motion is on
k=np.array(crop(slow,0.88,0.86,0.93,0.95)).astype(int)
res['clock_amber_px']=int((((k[:,:,0]>200)&(k[:,:,1]>150)&(k[:,:,2]<140))).sum())
# the blades: a closed frame is far darker than the viewfinder
base=float(np.array(crop(init,0.2,0.15,0.8,0.7)).astype(float).mean())
darkest=999.0
for i in range(1,7):
    s=load(f'05-snap-{i}.png')
    m=float(np.array(crop(s,0.2,0.15,0.8,0.7)).astype(float).mean())
    darkest=min(darkest,m)
res['frame_mean']=base; res['snap_darkest']=darkest; res['snap_ratio']=darkest/max(1.0,base)
# the film strip: a thumbnail appears after the capture
s0=np.array(crop(init,0.02,0.83,0.46,0.99)).astype(float)
s1=np.array(crop(after,0.02,0.83,0.46,0.99)).astype(float)
res['strip_change']=float(np.abs(s0-s1).mean())
print(json.dumps(res, indent=2))
ok=True
if res['frame_std']<12: print('FAIL: the viewfinder drew nothing'); ok=False
if res['lock_green_px']<20: print('FAIL: no green focus lock after the tap'); ok=False
if res['clock_amber_px']<20: print('FAIL: the slow-motion toggle did not light'); ok=False
if res['snap_ratio']>0.6: print('FAIL: the blades never closed (no dark frame)'); ok=False
if res['strip_change']<8: print('FAIL: no frame landed in the film strip'); ok=False
sys.exit(0 if ok else 1)
PY
echo "camera shutter: every check passed"
