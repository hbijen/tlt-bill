export async function createMinimizedQrLogo(file: File, size = 64): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas to resize QR logo');
  }

  // Preserve transparency so non-rectangular logos do not get a baked-in white box
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let width = 0;
  let height = 0;
  let drawSource: CanvasImageSource;
  let cleanup: (() => void) | null = null;

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    width = bitmap.width;
    height = bitmap.height;
    drawSource = bitmap;
    cleanup = () => bitmap.close();
  } else {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode uploaded logo image'));
      el.src = url;
    });
    width = img.naturalWidth;
    height = img.naturalHeight;
    drawSource = img;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    const scale = Math.min(size / Math.max(1, width), size / Math.max(1, height));
    const drawW = Math.max(1, Math.round(width * scale));
    const drawH = Math.max(1, Math.round(height * scale));
    const dx = Math.round((size - drawW) / 2);
    const dy = Math.round((size - drawH) / 2);
    ctx.drawImage(drawSource, dx, dy, drawW, drawH);
  } finally {
    cleanup?.();
  }

  const toBlob = (type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));

  // Prefer transparent WebP for smaller size; fall back to transparent PNG
  const webp = await toBlob('image/webp', 0.85);
  if (webp && webp.type === 'image/webp') return webp;

  const png = await toBlob('image/png');
  if (!png) throw new Error('Could not encode minimized QR logo');
  return png;
}

async function decodeImage(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode uploaded logo image'));
    el.src = url;
  });
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

function renderOpaqueIconPng(
  decoded: { source: CanvasImageSource; width: number; height: number },
  size: number,
  fillRatio: number,
  bgColor = '#FAF7F2'
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Could not initialize canvas for PWA icon'));

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const maxDim = size * fillRatio;
  const scale = Math.min(maxDim / Math.max(1, decoded.width), maxDim / Math.max(1, decoded.height));
  const drawW = Math.max(1, Math.round(decoded.width * scale));
  const drawH = Math.max(1, Math.round(decoded.height * scale));
  const dx = Math.round((size - drawW) / 2);
  const dy = Math.round((size - drawH) / 2);
  ctx.drawImage(decoded.source, dx, dy, drawW, drawH);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Could not encode PWA icon PNG'));
        else resolve(blob);
      },
      'image/png'
    );
  });
}

export async function createPwaIcons(file: File): Promise<{
  icon180: Blob;
  icon192: Blob;
  icon512: Blob;
  icon512Maskable: Blob;
}> {
  const decoded = await decodeImage(file);
  try {
    const [icon180, icon192, icon512, icon512Maskable] = await Promise.all([
      renderOpaqueIconPng(decoded, 180, 0.82),
      renderOpaqueIconPng(decoded, 192, 0.82),
      renderOpaqueIconPng(decoded, 512, 0.82),
      renderOpaqueIconPng(decoded, 512, 0.72),
    ]);
    return { icon180, icon192, icon512, icon512Maskable };
  } finally {
    decoded.cleanup();
  }
}
