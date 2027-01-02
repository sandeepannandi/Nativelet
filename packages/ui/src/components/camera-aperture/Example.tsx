import React from 'react';
import { CameraAperture } from './CameraAperture';

export default function Example() {
  return (
    <CameraAperture
      size={360}
      onStop={(f) => console.log('aperture', f)}
      onFeedback={(kind) => console.log('aperture', kind)}
    />
  );
}
