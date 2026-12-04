# Upload Morph

An upload button that tells the whole story in one pill. A PDF floats above a "Drop file to upload" pill, the pill turns pale green and dashed ("Release to upload") and a tab of liquid rises toward the file. The file drops in and the pill melts into a gooey blob around it, a lump that rides along with the file. The file name appears, a percentage counts up above the pill at an uneven, realistic pace while the file icon slides along, and at 100% the pill wipes solid green from the right. A cloud with an upload arrow settles into a plain cloud, then a check, then the pill squashes down to "Uploaded" and buds a few green droplets that float off.

The timeline is a pure function in `uploadMath.ts`: `uploadFrame(seconds)` returns the pill size, file position, label, percentage, icon and bubbles for that moment, and the unit tests pin the stage order, the uneven progress and the seamless loop. `UploadMorph.tsx` draws it with Skia. The gooey look is a blur followed by an alpha threshold (a color matrix) over the pill and a lump shape, the classic metaball trick, so the shapes merge and neck like liquid.

```tsx
<UploadMorph onComplete={() => console.log('done')} />
```

Props: `size`, `paused`, `showControls`, `onComplete`, `reducedMotion`, `slowMotion`, `style`. Copy `UploadMorph.tsx` and `uploadMath.ts` together and keep the LICENSE. The animation plays on a loop; it does not upload anything by itself.
