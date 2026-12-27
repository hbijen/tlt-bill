export const PWA_ICON_VARIANTS = ['180', '192', '512', '512-maskable'] as const;
export type PwaIconVariant = (typeof PWA_ICON_VARIANTS)[number];

export const PWA_ICON_FALLBACK_PATH: Record<PwaIconVariant, string> = {
  '180': '/icons/apple-touch-icon.png',
  '192': '/icons/icon-192.png',
  '512': '/icons/icon-512.png',
  '512-maskable': '/icons/icon-512-maskable.png',
};

export function isPwaIconVariant(v: string): v is PwaIconVariant {
  return (PWA_ICON_VARIANTS as readonly string[]).includes(v);
}

export function pwaIconR2Key(logoKey: string, variant: PwaIconVariant): string {
  const base = logoKey.replace(/\.[^/.]+$/, '');
  return `${base}-icon-${variant}.png`;
}

export function allPwaIconR2Keys(logoKey: string | null | undefined): string[] {
  if (!logoKey) return [];
  return PWA_ICON_VARIANTS.map((v) => pwaIconR2Key(logoKey, v));
}
