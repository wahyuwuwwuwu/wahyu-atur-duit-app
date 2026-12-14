export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_TARGET_IMAGE_WIDTH = 640;
export const DEFAULT_IMAGE_QUALITY = 0.75;
export const MAX_IMAGE_DATA_URL_LENGTH = 200_000; // ~150 KB binary ceiling

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export interface CropRect16x9 {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outW: number;
  outH: number;
}

export function validateImageFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_MIME_SET.has(file.type)) {
    return {
      ok: false,
      error: 'Format file tidak didukung. Pilih foto JPG, PNG, atau WebP.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      error: 'File gambar kosong atau tidak dapat dibaca.',
    };
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Ukuran foto terlalu besar (maksimal 10 MB).',
    };
  }
  return { ok: true };
}

export function isValidTargetImageDataUrl(value: string): boolean {
  if (value.length === 0 || value.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return false;
  }
  return IMAGE_DATA_URL_RE.test(value);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function computeCenterCrop16x9(
  srcWidth: number,
  srcHeight: number,
  maxWidth = MAX_TARGET_IMAGE_WIDTH,
): CropRect16x9 {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const targetRatio = 16 / 9;
  const srcRatio = safeW / safeH;

  let sx = 0;
  let sy = 0;
  let sw = safeW;
  let sh = safeH;

  if (srcRatio > targetRatio) {
    // Wider than 16:9: trim left & right
    sw = safeH * targetRatio;
    sx = (safeW - sw) / 2;
  } else if (srcRatio < targetRatio) {
    // Taller than 16:9: trim top & bottom
    sh = safeW / targetRatio;
    sy = (safeH - sh) / 2;
  }

  const outW = Math.max(1, Math.min(maxWidth, Math.round(sw)));
  const outH = Math.max(1, Math.round((outW * 9) / 16));

  return { sx, sy, sw, sh, outW, outH };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar.'));
    img.src = src;
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp;base64,')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressTargetImage(
  file: File,
): Promise<
  | { ok: true; dataUrl: string; approxBytes: number }
  | { ok: false; error: string }
> {
  const check = validateImageFile(file);
  if (!check.ok) return check;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const crop = computeCenterCrop16x9(img.naturalWidth, img.naturalHeight);

    const canvas = document.createElement('canvas');
    canvas.width = crop.outW;
    canvas.height = crop.outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, error: 'Browser tidak mendukung pengolahan gambar Canvas.' };
    }

    ctx.drawImage(
      img,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      crop.outW,
      crop.outH,
    );

    let dataUrl = encodeCanvas(canvas, DEFAULT_IMAGE_QUALITY);
    if (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
      dataUrl = encodeCanvas(canvas, 0.55);
    }

    if (!isValidTargetImageDataUrl(dataUrl)) {
      return {
        ok: false,
        error: 'Hasil kompresi foto melebihi batas aman penyimpanan lokal. Coba foto lain.',
      };
    }

    return {
      ok: true,
      dataUrl,
      approxBytes: estimateDataUrlBytes(dataUrl),
    };
  } catch {
    return {
      ok: false,
      error: 'File gambar rusak atau tidak dapat diproses.',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
