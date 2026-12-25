#!/usr/bin/env bash
# Focused native pixel evidence for the Wine Rack: drag a bottle out of its
# cradle, its label turns to face the viewer, and pushing it back settles it
# into its notch again. Runs before unrelated full-suite tests.
set -eu
python3 -m pip install -q pillow
OUT=smoke-out/wine-rack; mkdir -p "$OUT"
PKG=com.anonymous.nativeletshowcase
adb shell am force-stop "$PKG"; adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///wine-rack' "$PKG" > "$OUT/start.txt"
sleep 9
bash scripts/android-system-ready.sh
sleep 2
shot(){ adb exec-out screencap -p > "$OUT/$1.png"; }
shot rest
# Locate the front bottle from its dark glass, not from guessed dp.
python3 - "$OUT/rest.png" > "$OUT/coords.txt" <<'PY'
from PIL import Image
import sys
im=Image.open(sys.argv[1]).convert('RGB'); w,h=im.size
x_lo,x_hi=int(w*.12),int(w*.88)
bands=[]; run=None
for y in range(int(h*.08),int(h*.95)):
    n=sum(1 for x in range(x_lo,x_hi,3) if max(im.getpixel((x,y)))<80)
    if n>(x_hi-x_lo)/3*.18:
        run=[y,y] if run is None else [run[0],y]
    elif run is not None:
        bands.append(run); run=None
if run is not None: bands.append(run)
bands=[b for b in bands if b[1]-b[0]>14]
assert bands,'no bottle found: blank canvas, crash, or the rack did not mount'
y0,y1=bands[-1]
mid=(y0+y1)//2
xs=[x for x in range(x_lo,x_hi) if max(im.getpixel((x,mid)))<80]
assert xs,'front bottle has no dark glass at its mid line'
x0,x1=min(xs),max(xs)
print(int((x0+x1)/2),int(mid),int(y1-y0),int(x0),int(y0),int(x1),int(y1))
PY
read CX CY BH BX0 BY0 BX1 BY1 < "$OUT/coords.txt"
echo "front bottle centre=$CX,$CY band=$BH box=$BX0,$BY0,$BX1,$BY1" >> "$OUT/coords.txt"
# Drag the front bottle down out of its cradle, then push it back up.
adb shell input swipe "$CX" "$CY" "$CX" "$((CY+BH*3))" 800
sleep 2; shot pulled
sleep 3; shot held
adb shell input swipe "$CX" "$((CY+BH*3))" "$CX" "$CY" 800
sleep 3; shot returned
adb logcat -d > "$OUT/logcat.txt"
if grep -E "Process: $PKG|Process $PKG .*has died|ANR in $PKG|ReactNativeJS.*(Error|Exception)" "$OUT/logcat.txt";then echo 'wine-rack-session FAIL crash_or_js_error' | tee "$OUT/summary.txt";exit 1;fi
BOX="$BX0" BOX2="$BY0" BOX3="$BX1" BOX4="$BY1" python3 - "$OUT" <<'PY'
from PIL import Image,ImageChops,ImageStat
import os,sys
from pathlib import Path
p=Path(sys.argv[1])
bx0,by0,bx1,by1=(int(os.environ[k]) for k in ['BOX','BOX2','BOX3','BOX4'])
box=(max(0,bx0-40),max(0,by0-30),bx1+40,by1+int((by1-by0)*2.2))
imgs={k:Image.open(p/f'{k}.png').convert('RGB') for k in ['rest','pulled','held','returned']}
crop={k:v.crop(box) for k,v in imgs.items()}
def diff(a,b): return sum(ImageStat.Stat(ImageChops.difference(crop[a],crop[b])).mean)/3
def cream(img):
    return sum(1 for px in img.getdata() if px[0]>225 and px[1]>205 and px[2]>168)
cream_rest=cream(crop['rest']); cream_pulled=max(cream(crop['pulled']),cream(crop['held']))
checks=[
 ('pull',diff('rest','pulled')>2,diff('rest','pulled')),
 ('label-turns-up',cream_pulled>cream_rest*1.6+150,(cream_rest,cream_pulled)),
 ('settles-back',diff('rest','returned')<3,diff('rest','returned')),
]
for n,ok,value in checks:
    with open(p/'summary.txt','a') as f: f.write(f'wine-rack-{n} {"ok" if ok else "FAIL"} value={value}\n')
print((p/'summary.txt').read_text())
assert all(ok for _,ok,_ in checks),'Wine rack behavior failed'
with open(p/'summary.txt','a') as f: f.write('wine-rack-session ok crash=no\n')
PY
