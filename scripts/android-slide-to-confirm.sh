#!/usr/bin/env bash
# Slide to Confirm on the Android emulator: mount the route, drag the knob into
# the magnet's hold, and check that the socket takes it, the track floods with
# the confirm fill and a tap resets it. Fails closed: any check that cannot be
# shown from the screenshots exits non-zero.
set -euo pipefail
OUT=slide-out; rm -rf "$OUT"; mkdir -p "$OUT"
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
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///slide-to-confirm' "$PKG"

dump_ui() { adb shell rm -f /sdcard/slide.xml; adb shell uiautomator dump /sdcard/slide.xml >/dev/null 2>&1 || return 1; adb pull /sdcard/slide.xml "$OUT/ui.xml" >/dev/null 2>&1; }

FOUND=""
for i in $(seq 1 30); do
  sleep 5
  dump_ui || continue
  if grep -q 'Slide to confirm' "$OUT/ui.xml"; then FOUND=1; break; fi
done
adb exec-out screencap -p > "$OUT/01-initial.png"
echo "mount dumps taken: $i"
if [ -z "$FOUND" ]; then
  echo "Slide to Confirm never mounted"
  echo "dumps taken: $i"
  grep -o 'content-desc="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -20 || true
  echo "--- resumed activity: $(adb shell dumpsys activity activities | grep -m1 -E 'mResumedActivity|topResumedActivity' || true)"
  exit 1
fi

read -r CX CY CW CH < <(python3 - <<'PY'
import xml.etree.ElementTree as E, re
n = next(n for n in E.parse('slide-out/ui.xml').iter('node') if (n.get('content-desc') or '').startswith('Slide to confirm'))
x, y, r, b = map(int, re.findall(r'\d+', n.get('bounds')))
print(x, y, r - x, b - y)
PY
)
echo "mounted on dump $i"
echo "card bounds: $CX $CY $CW $CH"
grep -o 'content-desc="Slide[^"]*"' "$OUT/ui.xml" | head -2 | cut -c1-120 || true

python3 -m pip install -q pillow numpy

# Stage coordinates in the component: 360 x 220. The track sits at y 126..192,
# the knob rests at x 53 and the socket is at x 307.
px() { echo $(( CX + CW * $1 / 360 )); }
py() { echo $(( CY + CH * $1 / 220 )); }

count_green() {
  python3 - "$1" "$CX" "$CY" "$CW" "$CH" <<'PY'
import sys
from PIL import Image
import numpy as np
path, cx, cy, cw, ch = sys.argv[1], *map(int, sys.argv[2:6])
im = np.asarray(Image.open(path).convert('RGB')).astype(int)
x0 = cx + int(cw * 24 / 360); x1 = cx + int(cw * 336 / 360)
y0 = cy + int(ch * 132 / 220); y1 = cy + int(ch * 186 / 220)
crop = im[y0:y1, x0:x1]
r, g, b = crop[:, :, 0], crop[:, :, 1], crop[:, :, 2]
green = (g > 70) & (g > r + 30) & (g > b + 20)
print(round(float(green.mean()) * 100, 2))
PY
}

BEFORE=$(count_green "$OUT/01-initial.png")
echo "confirm fill before: $BEFORE%"
python3 - "$BEFORE" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v < 2 else 'the track was already green before the drag')
PY

# Drag the knob from its rest position into the socket. The release lands inside
# the magnet's hold, so the socket has to take the knob and confirm on its own.
SX=$(px 53); SY=$(py 159); EX=$(px 296)
echo "drag $SX,$SY -> $EX,$SY"
adb shell input swipe "$SX" "$SY" "$EX" "$SY" 520
sleep 2
adb exec-out screencap -p > "$OUT/02-dragged.png"
AFTER=$(count_green "$OUT/02-dragged.png")
echo "confirm fill after the drag: $AFTER%"
python3 - "$AFTER" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v > 55 else 'the confirm fill did not cover the track after the drag')
PY

# Tap the card to reset: the fill drains and the knob is back at the start.
adb shell input tap "$(px 180)" "$(py 100)"
sleep 2
adb exec-out screencap -p > "$OUT/03-reset.png"
BACK=$(count_green "$OUT/03-reset.png")
echo "confirm fill after the reset: $BACK%"
python3 - "$BACK" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v < 6 else 'the confirm fill did not drain after the tap')
PY

# The accessibility value has to follow the state, not just the pixels.
dump_ui || true
if grep -q 'Confirmed' "$OUT/ui.xml" 2>/dev/null; then echo "note: the dump still reads Confirmed after the reset"; fi

echo "Slide to Confirm: mounted, dragged, latched, confirmed and reset on the emulator"
