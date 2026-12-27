import QRCode from 'qrcode';

export interface UpiUriParams {
  upiId: string;
  payeeName: string;
  amountPaise?: number;
  includeAmount?: boolean;
}

export function buildUpiUri({
  upiId,
  payeeName,
  amountPaise,
  includeAmount = true,
}: UpiUriParams): string {
  const params = new URLSearchParams();
  params.set('pa', upiId.trim());
  params.set('pn', payeeName.trim() || 'Business');
  if (includeAmount && amountPaise && amountPaise > 0) {
    params.set('am', (amountPaise / 100).toFixed(2));
  }
  params.set('cu', 'INR');
  // Intentionally omit `tn` so customers can enter their own payment note
  return `upi://pay?${params.toString()}`;
}

async function loadLogoSource(url: string): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Failed to fetch QR logo (${res.status})`);
  }
  const blob = await res.blob();
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }
  const objUrl = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = (err) => {
      URL.revokeObjectURL(objUrl);
      reject(err);
    };
    el.src = objUrl;
  });
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objUrl),
  };
}

export async function generateUpiQrDataUrl(
  params: UpiUriParams & { qrLogoUrl?: string | null }
): Promise<string | null> {
  const cleanUpi = params.upiId.trim();
  if (!cleanUpi) return null;

  const uri = buildUpiUri(params);
  const size = 240;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  await QRCode.toCanvas(canvas, uri, {
    errorCorrectionLevel: 'H',
    width: size,
    margin: 2,
    color: {
      dark: '#2A1A10',
      light: '#FFFFFF',
    },
  });

  // Snapshot a clean, untainted QR before compositing the center logo
  const plainQrDataUrl = canvas.toDataURL('image/png');

  if (params.qrLogoUrl) {
    let loaded: Awaited<ReturnType<typeof loadLogoSource>> | null = null;
    try {
      loaded = await loadLogoSource(params.qrLogoUrl);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Preserve aspect ratio within 48×48 (safe under Level H 30% ECC on 240px QR)
        const maxLogoSize = 48;
        const srcW = Math.max(1, loaded.width || maxLogoSize);
        const srcH = Math.max(1, loaded.height || maxLogoSize);
        const scale = Math.min(maxLogoSize / srcW, maxLogoSize / srcH);
        const drawW = Math.max(1, Math.round(srcW * scale));
        const drawH = Math.max(1, Math.round(srcH * scale));
        const logoX = Math.round((size - drawW) / 2);
        const logoY = Math.round((size - drawH) / 2);

        // Build a tight shape-hugging white halo from the logo's alpha silhouette
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = drawW;
        maskCanvas.height = drawH;
        const maskCtx = maskCanvas.getContext('2d');
        if (maskCtx) {
          maskCtx.imageSmoothingEnabled = true;
          maskCtx.imageSmoothingQuality = 'high';
          maskCtx.drawImage(loaded.source, 0, 0, drawW, drawH);
          maskCtx.globalCompositeOperation = 'source-in';
          maskCtx.fillStyle = '#FFFFFF';
          maskCtx.fillRect(0, 0, drawW, drawH);

          const halo = 2.5;
          const diag = halo * 0.7071;
          const offsets: [number, number][] = [
            [-halo, 0],
            [halo, 0],
            [0, -halo],
            [0, halo],
            [-diag, -diag],
            [diag, -diag],
            [-diag, diag],
            [diag, diag],
            [0, 0],
          ];
          for (const [ox, oy] of offsets) {
            ctx.drawImage(maskCanvas, logoX + ox, logoY + oy, drawW, drawH);
          }
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(loaded.source, logoX, logoY, drawW, drawH);
        return canvas.toDataURL('image/png');
      }
    } catch {
      // Fall back to plain scannable QR if logo fails to load or composite
      return plainQrDataUrl;
    } finally {
      loaded?.cleanup();
    }
  }

  return plainQrDataUrl;
}
