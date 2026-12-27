# Where the numbers come from

Every dimension below was measured off the reference component's rendered output, at 1:1 CSS pixels in a 1280x720 capture, by segmenting frames by luminance and colour. The frames are the component's own preview at rareui.com/components/waitlistenvelope, captured through focus, a valid address, a refusal, a pending submit and the open letter.

| what | measured | frame |
| --- | --- | --- |
| envelope, visible box | x 710..956, 247 wide including the 4 degree tilt | idle |
| envelope, true width | 240 once the tilt is taken out | idle |
| letter, visible box | x 710..937, 228 wide | open |
| letter, visible height | 133 above the pocket lip | open |
| field | x 614..1030, 416 to 420 wide, y 390..439, 49 tall | valid |
| key inside the field | x 927..1024, 98 wide, y 400..430, 31 tall | idle |
| paper and letter together | 240 wide, 234 tall with the flap up | open |

Our values, chosen from those measurements and rounded to whole points:

- envelope 240 x 150, top 64 in a 420 x 320 frame, tilted 4 degrees at rest;
- field 420 x 48 at top 190, radius 10, key 112 x 32 inside it, radius 6;
- letter 228 x 142, inset 6 from the envelope, rising 74 out of the pocket;
- the field rim is a 1 point metal sweep, the key's text 13 point.

The motion is ours and is simulated, not tabulated. The lift, the tilt, the flap's fold angle, the letter's rise and the key's press are springs integrated in waitlistMath.ts; the numbers there are the stiffness and damping that produce the behaviour we measured. WL_FIELD_OUT, WL_DROP_AT, WL_FLAP_AT and WL_LETTER_AT only decide when a spring is handed a new target.
