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

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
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

  if (params.qrLogoUrl) {
    try {
      const img = await loadImage(params.qrLogoUrl);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Preserve aspect ratio within 48×48 (safe under Level H 30% ECC on 240px QR)
        const maxLogoSize = 48;
        const srcW = Math.max(1, img.naturalWidth || maxLogoSize);
        const srcH = Math.max(1, img.naturalHeight || maxLogoSize);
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
          maskCtx.drawImage(img, 0, 0, drawW, drawH);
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
        ctx.drawImage(img, logoX, logoY, drawW, drawH);
      }
    } catch {
      // Render plain scannable QR if logo fails to load
    }
  }

  return canvas.toDataURL('image/png');
}
