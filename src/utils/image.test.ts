import { describe, expect, it } from 'vitest';
import {
  computeCenterCrop16x9,
  estimateDataUrlBytes,
  isValidTargetImageDataUrl,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_RAW_IMAGE_BYTES,
  validateImageFile,
} from './image';

describe('image validation & 16:9 center-crop helpers', () => {
  it('accepts JPG, PNG, WebP files up to 10 MB and rejects non-images or oversized files', () => {
    expect(validateImageFile({ name: 'motor.jpg', type: 'image/jpeg', size: 500_000 }).ok).toBe(true);
    expect(validateImageFile({ name: 'hp.png', type: 'image/png', size: MAX_RAW_IMAGE_BYTES }).ok).toBe(true);
    expect(validateImageFile({ name: 'tas.webp', type: 'image/webp', size: 1024 }).ok).toBe(true);

    expect(validateImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 5000 }).ok).toBe(false);
    expect(validateImageFile({ name: 'icon.svg', type: 'image/svg+xml', size: 1000 }).ok).toBe(false);
    expect(validateImageFile({ name: 'anim.gif', type: 'image/gif', size: 1000 }).ok).toBe(false);
    expect(validateImageFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }).ok).toBe(false);
    expect(
      validateImageFile({ name: 'huge.jpg', type: 'image/jpeg', size: MAX_RAW_IMAGE_BYTES + 1 }).ok,
    ).toBe(false);
  });

  it('validates base64 image data URLs and enforces safe max length', () => {
    expect(isValidTargetImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(isValidTargetImageDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    expect(isValidTargetImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);

    expect(isValidTargetImageDataUrl('')).toBe(false);
    expect(isValidTargetImageDataUrl('https://example.com/photo.jpg')).toBe(false);
    expect(isValidTargetImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isValidTargetImageDataUrl('data:text/html;base64,PGh0bWw+')).toBe(false);
    expect(isValidTargetImageDataUrl('data:image/jpeg;base64,not valid base64!')).toBe(false);

    const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
    expect(isValidTargetImageDataUrl(oversized)).toBe(false);
  });

  it('computes 16:9 center crop and caps output width at 640px without upscaling', () => {
    // Portrait photo (1000x2000) -> crops vertically to 1000x562.5 centered, resized to 640x360
    const portrait = computeCenterCrop16x9(1000, 2000, 640);
    expect(portrait.sx).toBe(0);
    expect(portrait.sw).toBe(1000);
    expect(Math.round(portrait.sh)).toBe(563);
    expect(Math.round(portrait.sy)).toBe(719);
    expect(portrait.outW).toBe(640);
    expect(portrait.outH).toBe(360);

    // Ultrawide photo (2400x900) -> crops horizontally to 1600x900 centered, resized to 640x360
    const wide = computeCenterCrop16x9(2400, 900, 640);
    expect(wide.sy).toBe(0);
    expect(wide.sh).toBe(900);
    expect(wide.sw).toBe(1600);
    expect(wide.sx).toBe(400);
    expect(wide.outW).toBe(640);
    expect(wide.outH).toBe(360);

    // Small image (320x180) -> kept at 320x180 (no upscaling)
    const small = computeCenterCrop16x9(320, 180, 640);
    expect(small.outW).toBe(320);
    expect(small.outH).toBe(180);
  });

  it('estimates binary byte size from base64 data URL', () => {
    expect(estimateDataUrlBytes('data:image/png;base64,AAAA')).toBe(3);
    expect(estimateDataUrlBytes('data:image/png;base64,AA==')).toBe(1);
    expect(estimateDataUrlBytes('invalid')).toBe(0);
  });
});
