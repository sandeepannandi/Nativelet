#!/usr/bin/env bash
# Slide to Confirm on the Android emulator: mount the route, drag the knob into
# the magnet's hold, and check that the socket takes it, the track floods with
# the confirm fill and a tap resets it. Fails closed: any check that cannot be
# shown from the screenshots exits non-zero.
set -euo pipefail
OUT=slide-out; rm -rf "$OUT"; mkdir -p "$OUT"
PKG=com.anonymous.nativeletshowcase

note() { echo "$*" | tee -a "$OUT/summary.txt"; }
dump_diag() {
  echo "=== summary ==="
  cat "$OUT/summary.txt" 2>/dev/null || true
  adb logcat -b all -d > "$OUT/exit-logcat.txt" 2>&1 || true
  echo "=== diagnostics ==="
  grep -E "am_crash|am_anr|Fatal signal|FATAL EXCEPTION|AndroidRuntime: Shutting down VM|ReactNativeJS" "$OUT/exit-logcat.txt" | grep -vE "uiautomator|chatty" | head -40 | cut -c1-240 || true
  echo "--- app pid now: $(adb shell pidof $PKG 2>&1 | head -1)"
}
trap dump_diag EXIT

adb install -r "$1"
adb logcat -c

dump_ui() { adb shell rm -f /sdcard/slide.xml; adb shell uiautomator dump /sdcard/slide.xml >/dev/null 2>&1 || return 1; adb pull /sdcard/slide.xml "$OUT/ui.xml" >/dev/null 2>&1; }
mounted() { grep -q 'content-desc="Slide to confirm' "$OUT/ui.xml" 2>/dev/null; }

# The deep link is the fast path, but it is not trusted on its own: if the route
# does not come up, walk the app's own index list and press the link instead.
note "step 1: deep link"
adb shell am start -W -a android.intent.action.VIEW -d 'nativelet-showcase:///slide-to-confirm' "$PKG" > "$OUT/launch.txt" 2>&1 || true
head -5 "$OUT/launch.txt" || true
FOUND=""
for i in $(seq 1 6); do
  sleep 5
  dump_ui || continue
  if mounted; then FOUND="deep link"; break; fi
done
note "after the deep link: ${FOUND:-no route}"

if [ -z "$FOUND" ]; then
  note "step 2: through the index list"
  adb shell am force-stop "$PKG" || true
  sleep 2
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > "$OUT/launch2.txt" 2>&1 || true
  for attempt in $(seq 1 10); do
    sleep 4
    dump_ui || continue
    if mounted; then FOUND="index list"; break; fi
    if grep -q 'text="New: Slide to Confirm' "$OUT/ui.xml" 2>/dev/null; then
      read -r LX LY < <(python3 - <<'PY'
import xml.etree.ElementTree as E, re
for n in E.parse('slide-out/ui.xml').iter('node'):
    if (n.get('text') or '').startswith('New: Slide to Confirm'):
        x, y, r, b = map(int, re.findall(r'\d+', n.get('bounds')))
        print((x + r) // 2, (y + b) // 2)
        break
PY
)
      echo "tapping the index link at $LX $LY"
      adb shell input tap "$LX" "$LY"
      for j in $(seq 1 6); do
        sleep 3
        dump_ui || continue
        if mounted; then FOUND="index tap"; break; fi
      done
      [ -n "$FOUND" ] && break
    else
      echo "scrolling the index, attempt $attempt"
      adb shell input swipe 540 1700 540 700 300 || true
    fi
  done
fi

adb exec-out screencap -p > "$OUT/01-initial.png"
if [ -z "$FOUND" ]; then
  note "Slide to Confirm never mounted"
  grep -o 'text="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -15 || true
  grep -o 'content-desc="[^"]*"' "$OUT/ui.xml" 2>/dev/null | sort -u | head -15 || true
  echo "--- resumed activity: $(adb shell dumpsys activity activities | grep -m1 -E 'mResumedActivity|topResumedActivity' || true)"
  exit 1
fi
note "mounted via: $FOUND"

read -r CX CY CW CH < <(python3 - <<'PY'
import xml.etree.ElementTree as E, re
# The card is drawn on one Skia surface, so the UI dump has no view whose bounds
# are the card. The "Slide to confirm" node sits on the track: its centre is the
# track's centre, and its height is the track's height, which gives the scale of
# the 360 x 220 stage. Everything else is derived from that scale.
n = next(n for n in E.parse('slide-out/ui.xml').iter('node') if (n.get('content-desc') or '').startswith('Slide to confirm'))
x, y, r, b = map(int, re.findall(r'\d+', n.get('bounds')))
cx, cy = (x + r) / 2.0, (y + b) / 2.0
scale = (b - y) / 56.0
w, h = round(360 * scale), round(220 * scale)
print(round(cx - 180 * scale), round(cy - 152 * scale), w, h)
PY
)
if [ "$CW" -lt 250 ] || [ "$CH" -lt 150 ]; then
  note "the card measured ${CW}x${CH}, too small to be the card"
  exit 1
fi
note "card bounds: $CX $CY $CW $CH"

python3 -m pip install -q pillow numpy

# Stage coordinates in the component: 360 x 220. The track sits at y 124..180,
# the knob rests at x 48 and the socket is at x 312.
px() { echo $(( CX + CW * $1 / 360 )); }
py() { echo $(( CY + CH * $1 / 220 )); }

# The confirm fill is the neutral interface's near-black (#18181b), so the fill
# is measured as the share of the track band that has gone dark.
count_fill() {
  python3 - "$1" "$CX" "$CY" "$CW" "$CH" <<'PY'
import sys
from PIL import Image
import numpy as np
path, cx, cy, cw, ch = sys.argv[1], *map(int, sys.argv[2:6])
im = np.asarray(Image.open(path).convert('RGB')).astype(int)
x0 = cx + int(cw * 26 / 360); x1 = cx + int(cw * 334 / 360)
y0 = cy + int(ch * 130 / 220); y1 = cy + int(ch * 176 / 220)
crop = im[y0:y1, x0:x1]
dark = crop.max(axis=2) < 80
print(round(float(dark.mean()) * 100, 2))
PY
}

BEFORE=$(count_fill "$OUT/01-initial.png")
note "confirm fill before: $BEFORE%"
python3 - "$BEFORE" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v < 2 else 'the track was already filled before the drag')
PY

# Drag the knob from its rest position into the socket. The release lands inside
# the magnet's hold, so the socket has to take the knob and confirm on its own.
SX=$(px 48); SY=$(py 152); EX=$(px 300)
echo "drag $SX,$SY -> $EX,$SY"
# adb's swipe injects a single pointer with no intermediate samples, which the
# pan gesture never sees. Feed it a real pointer stream instead: DOWN, a dozen
# MOVEs across the track, then UP inside the magnet's hold.
adb shell input motionevent DOWN "$SX" "$SY"
STEPS=14
for step in $(seq 1 "$STEPS"); do
  mx=$(( SX + (EX - SX) * step / STEPS ))
  adb shell input motionevent MOVE "$mx" "$SY"
  sleep 0.06
done
adb shell input motionevent UP "$EX" "$SY"
sleep 2
adb exec-out screencap -p > "$OUT/02-dragged.png"
AFTER=$(count_fill "$OUT/02-dragged.png")
note "confirm fill after the drag: $AFTER%"
python3 - "$AFTER" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v > 55 else 'the confirm fill did not cover the track after the drag')
PY

# Tap the card to reset: the fill drains and the knob is back at the start.
adb shell input tap "$(px 180)" "$(py 100)"
sleep 2
adb exec-out screencap -p > "$OUT/03-reset.png"
BACK=$(count_fill "$OUT/03-reset.png")
note "confirm fill after the reset: $BACK%"
python3 - "$BACK" <<'PY'
import sys
v = float(sys.argv[1])
raise SystemExit(0 if v < 6 else 'the confirm fill did not drain after the tap')
PY

echo "Slide to Confirm: mounted, dragged, latched, confirmed and reset on the emulator"





