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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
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
        const padSize = 54; // ~22.5% of 240px (safe under Level H 30% ECC)
        const logoSize = 44;
        const padX = Math.round((size - padSize) / 2);
        const padY = Math.round((size - padSize) / 2);

        ctx.fillStyle = '#FFFFFF';
        drawRoundedRect(ctx, padX, padY, padSize, padSize, 8);
        ctx.fill();

        const logoX = Math.round((size - logoSize) / 2);
        const logoY = Math.round((size - logoSize) / 2);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, logoX, logoY, logoSize, logoSize);
      }
    } catch {
      // Render plain scannable QR if logo fails to load
    }
  }

  return canvas.toDataURL('image/png');
}
