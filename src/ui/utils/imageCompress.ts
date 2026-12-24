const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const TARGET_SIZE_PX = 96;
const TARGET_DATA_URL_CHARS = 24_576;
const MAX_DATA_URL_CHARS = 32_768;
const COVER_MAX_ASPECT_RATIO = 1.35;
const CONTAIN_INNER_RATIO = 0.78;

const PRESET_LOGO_RE = /^preset:[a-z0-9_-]{1,24}$/;
const RASTER_DATA_URL_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const QUALITY_STEPS = [0.82, 0.65, 0.5] as const;

export interface CircularFitDrawRect {
  readonly mode: 'cover' | 'contain';
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

/**
 * Computes source/destination canvas coordinates to fit an image inside a circular badge:
 * - Square and near-square photos (aspect ratio <= 1.35) use centered `cover` crop.
 * - Wide or tall rectangular bank logos use proportional `contain` inside a padded inner
 *   square (78%) so wordmarks and symbols are not clipped by the circular edge.
 */
export function computeCircularFitDrawRect(
  naturalWidth: number,
  naturalHeight: number,
  targetSize: number,
): CircularFitDrawRect {
  const aspect = Math.max(naturalWidth / naturalHeight, naturalHeight / naturalWidth);
  if (aspect <= COVER_MAX_ASPECT_RATIO) {
    const side = Math.min(naturalWidth, naturalHeight);
    return {
      mode: 'cover',
      sx: Math.floor((naturalWidth - side) / 2),
      sy: Math.floor((naturalHeight - side) / 2),
      sw: side,
      sh: side,
      dx: 0,
      dy: 0,
      dw: targetSize,
      dh: targetSize,
    };
  }

  const inner = Math.round(targetSize * CONTAIN_INNER_RATIO);
  const scale = Math.min(inner / naturalWidth, inner / naturalHeight);
  const dw = Math.max(1, Math.round(naturalWidth * scale));
  const dh = Math.max(1, Math.round(naturalHeight * scale));
  return {
    mode: 'contain',
    sx: 0,
    sy: 0,
    sw: naturalWidth,
    sh: naturalHeight,
    dx: Math.round((targetSize - dw) / 2),
    dy: Math.round((targetSize - dh) / 2),
    dw,
    dh,
  };
}

export type CompressLogoResult =
  | { readonly ok: true; readonly dataUrl: string }
  | { readonly ok: false; readonly error: string };

/**
 * Validates that an account logo is either a known quick-preset identifier or a
 * bounded raster data URL (`webp`/`jpeg`/`png`). Explicitly rejects SVG to avoid XSS.
 */
export function isSafeAccountLogo(logo: string | undefined): boolean {
  if (logo === undefined || logo.length === 0) {
    return false;
  }
  if (PRESET_LOGO_RE.test(logo)) {
    return true;
  }
  if (logo.length > MAX_DATA_URL_CHARS) {
    return false;
  }
  return RASTER_DATA_URL_RE.test(logo);
}

/** Returns true when `logo` is a validated raster data URL safe to pass to `<img src>`. */
export function isRasterAccountLogo(logo: string | undefined): boolean {
  if (logo === undefined || logo.length === 0 || logo.length > MAX_DATA_URL_CHARS) {
    return false;
  }
  return RASTER_DATA_URL_RE.test(logo);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file as data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

/**
 * Auto-crops/fits into a circular mask (`cover` for square/near-square photos, padded `contain`
 * for wide/tall bank logos) and compresses a raster image file (`png`/`jpeg`/`webp`, <= 5 MB)
 * into a 96x96 WebP (or JPEG fallback) data URL aiming for <= 24 KB.
 */
export async function compressAccountLogoFile(file: File): Promise<CompressLogoResult> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { ok: false, error: 'Unsupported image format.' };
  }
  if (file.size <= 0 || file.size > MAX_SOURCE_BYTES) {
    return { ok: false, error: 'Image size exceeds limit.' };
  }

  try {
    const rawDataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(rawDataUrl);
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      return { ok: false, error: 'Invalid image dimensions.' };
    }

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_SIZE_PX;
    canvas.height = TARGET_SIZE_PX;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return { ok: false, error: 'Canvas unavailable.' };
    }

    const draw = computeCircularFitDrawRect(img.naturalWidth, img.naturalHeight, TARGET_SIZE_PX);
    const radius = TARGET_SIZE_PX / 2;
    ctx.clearRect(0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);
    ctx.save();
    ctx.beginPath();
    ctx.arc(radius, radius, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);
    ctx.drawImage(img, draw.sx, draw.sy, draw.sw, draw.sh, draw.dx, draw.dy, draw.dw, draw.dh);
    ctx.restore();

    let best = '';
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const quality of QUALITY_STEPS) {
        const candidate = canvas.toDataURL(mime, quality);
        if (isRasterAccountLogo(candidate)) {
          best = candidate;
          if (candidate.length <= TARGET_DATA_URL_CHARS) {
            return { ok: true, dataUrl: candidate };
          }
        }
      }
    }

    if (best.length > 0 && isRasterAccountLogo(best)) {
      return { ok: true, dataUrl: best };
    }
    return { ok: false, error: 'Compressed image exceeds size limit.' };
  } catch {
    return { ok: false, error: 'Failed to process image.' };
  }
}
