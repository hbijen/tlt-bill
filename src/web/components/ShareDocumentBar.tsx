import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { normalizeIndianPhone } from '../../shared/format';
import { useUpdateClientMutation } from '../hooks/useApi';

interface ShareDocumentBarProps {
  kind: 'invoice' | 'quote' | 'receipt';
  docNumber: string;
  shareToken: string;
  clientId: string;
  clientName: string;
  clientPhone: string | null | undefined;
  hasPdfInR2: boolean;
  pdfGeneratedAt?: string | null;
  messageText: string;
  filename: string;
  onEnsurePdf: () => Promise<{ blob?: Blob; pdfUrl: string }>;
  onPhoneUpdated?: (phone: string) => void;
  compact?: boolean;
}

export function ShareDocumentBar({
  kind,
  docNumber,
  shareToken,
  clientId,
  clientName,
  clientPhone,
  hasPdfInR2,
  pdfGeneratedAt,
  messageText,
  filename,
  onEnsurePdf,
  onPhoneUpdated,
  compact = false,
}: ShareDocumentBarProps) {
  const [busyAction, setBusyAction] = useState<'wa' | 'share' | 'pdf' | 'regen' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(clientPhone ?? '');
  const [readyInR2, setReadyInR2] = useState(hasPdfInR2);
  const [refreshed, setRefreshed] = useState(false);
  const [version, setVersion] = useState<number>(() =>
    pdfGeneratedAt ? Date.parse(pdfGeneratedAt) || Date.now() : Date.now()
  );
  const cachedBlobRef = useRef<{ version: number; blob: Blob } | null>(null);
  const updateClient = useUpdateClientMutation(clientId);

  useEffect(() => {
    setReadyInR2(hasPdfInR2);
  }, [hasPdfInR2, shareToken]);

  useEffect(() => {
    if (pdfGeneratedAt) {
      setVersion(Date.parse(pdfGeneratedAt) || Date.now());
    }
  }, [pdfGeneratedAt]);

  const publicPath =
    kind === 'invoice'
      ? `/p/i/${shareToken}/pdf`
      : kind === 'quote'
        ? `/p/q/${shareToken}/pdf`
        : `/p/r/${shareToken}/pdf`;
  const publicUrl = `${window.location.origin}${publicPath}`;
  const cacheBustedPath = `${publicPath}?v=${version}`;

  async function ensureAndGetBlob(): Promise<Blob> {
    if (!readyInR2) {
      const res = await onEnsurePdf();
      setReadyInR2(true);
      const nextVersion = Date.now();
      setVersion(nextVersion);
      if (res.blob) {
        cachedBlobRef.current = { version: nextVersion, blob: res.blob };
        return res.blob;
      }
    }
    if (cachedBlobRef.current && cachedBlobRef.current.version === version) {
      return cachedBlobRef.current.blob;
    }
    const r = await fetch(`${publicPath}?v=${version}`);
    if (!r.ok) {
      const res = await onEnsurePdf();
      setReadyInR2(true);
      const nextVersion = Date.now();
      setVersion(nextVersion);
      if (res.blob) {
        cachedBlobRef.current = { version: nextVersion, blob: res.blob };
        return res.blob;
      }
      const retry = await fetch(`${publicPath}?v=${nextVersion}`);
      if (!retry.ok) throw new Error('Could not load PDF from storage');
      const blob = await retry.blob();
      cachedBlobRef.current = { version: nextVersion, blob };
      return blob;
    }
    const blob = await r.blob();
    cachedBlobRef.current = { version, blob };
    return blob;
  }

  async function handleWhatsApp() {
    setError(null);
    const normalized = normalizeIndianPhone(clientPhone);
    if (!normalized) {
      setEditingPhone(true);
      return;
    }
    setBusyAction('wa');
    try {
      if (!readyInR2) {
        await onEnsurePdf();
        setReadyInR2(true);
      }
      const fullText = `${messageText}\n\nPDF: ${publicUrl}`;
      const waUrl = `https://wa.me/${normalized}?text=${encodeURIComponent(fullText)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      setError(e?.message || 'Could not prepare WhatsApp link');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleShareFile() {
    setError(null);
    setBusyAction('share');
    try {
      const blob = await ensureAndGetBlob();
      const file = new File([blob], filename, { type: 'application/pdf' });
      const nav = navigator as any;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: docNumber,
          text: `${messageText}\n${publicUrl}`,
        });
      } else {
        // Desktop fallback: trigger download so user isn't blocked
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setError(e?.message || 'Could not share PDF file');
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleViewPdf() {
    setError(null);
    setBusyAction('pdf');
    try {
      let targetUrl = cacheBustedPath;
      if (!readyInR2) {
        await onEnsurePdf();
        setReadyInR2(true);
        const ts = Date.now();
        setVersion(ts);
        targetUrl = `${publicPath}?v=${ts}`;
      }
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      setError(e?.message || 'Could not generate PDF');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegenerate() {
    setError(null);
    setRefreshed(false);
    setBusyAction('regen');
    try {
      const res = await onEnsurePdf();
      setReadyInR2(true);
      const nextVersion = Date.now();
      setVersion(nextVersion);
      if (res.blob) {
        cachedBlobRef.current = { version: nextVersion, blob: res.blob };
      } else {
        cachedBlobRef.current = null;
      }
      setRefreshed(true);
      setTimeout(() => setRefreshed(false), 2500);
    } catch (e: any) {
      setError(e?.message || 'Could not regenerate PDF');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopy() {
    try {
      if (!readyInR2) {
        await onEnsurePdf();
        setReadyInR2(true);
      }
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy link');
    }
  }

  async function handleSavePhone(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!phoneDraft.trim()) return;
    try {
      await updateClient.mutateAsync({ id: clientId, phone: phoneDraft.trim() });
      onPhoneUpdated?.(phoneDraft.trim());
      setEditingPhone(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to save phone number');
    }
  }

  const labelKind =
    kind === 'invoice' ? 'Invoice' : kind === 'quote' ? 'Quote' : 'Receipt';

  return (
    <div
      className={
        compact
          ? 'space-y-2'
          : 'rounded-2xl border border-[#E6DDD0] bg-white p-4 shadow-xs space-y-3'
      }
    >
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#7C6A5C]">
              Send {labelKind} PDF
            </p>
            <p className="text-xs text-[#7C6A5C] mt-0.5">
              {readyInR2 ? 'Saved in R2 · Ready to share' : 'PDF will be generated & saved to R2 on tap'}
            </p>
          </div>
          {readyInR2 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              <Check className="w-3 h-3" /> R2 Ready
            </span>
          )}
        </div>
      )}

      {editingPhone && (
        <form
          onSubmit={handleSavePhone}
          className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5"
        >
          <input
            type="tel"
            value={phoneDraft}
            onChange={(e) => setPhoneDraft(e.target.value)}
            placeholder={`Add WhatsApp phone for ${clientName}`}
            className="flex-1 min-w-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
          />
          <button
            type="submit"
            disabled={updateClient.isPending}
            className="rounded-lg bg-[#3B2314] text-white px-3 py-1.5 text-xs font-semibold hover:bg-[#5B3A26] cursor-pointer disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditingPhone(false)}
            className="text-xs text-[#7C6A5C] px-1.5 py-1 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleWhatsApp}
          disabled={busyAction !== null}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E8E4E] hover:bg-[#17733F] text-white px-3.5 py-2 text-sm font-semibold transition cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'wa' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <MessageCircle className="w-4 h-4" />
          )}
          WhatsApp {clientPhone ? '' : '(Add #)'}
        </button>

        <button
          type="button"
          onClick={handleShareFile}
          disabled={busyAction !== null}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-3.5 py-2 text-sm font-semibold transition cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'share' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : typeof navigator !== 'undefined' && 'share' in navigator ? (
            <Share2 className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          {typeof navigator !== 'undefined' && 'share' in navigator
            ? 'Share PDF File'
            : 'Download PDF'}
        </button>

        <button
          type="button"
          onClick={handleViewPdf}
          disabled={busyAction !== null}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:bg-[#F1ECE3] text-[#2A1A10] px-3 py-2 text-sm font-medium transition cursor-pointer disabled:opacity-60"
        >
          {busyAction === 'pdf' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ExternalLink className="w-4 h-4" />
          )}
          View
        </button>

        <button
          type="button"
          onClick={handleCopy}
          disabled={busyAction !== null}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] hover:bg-[#F1ECE3] text-[#2A1A10] px-3 py-2 text-sm font-medium transition cursor-pointer disabled:opacity-60"
          title="Copy PDF link"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          {copied ? 'Copied' : 'Link'}
        </button>

        {!compact && (
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={busyAction !== null}
            className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
              refreshed
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-transparent hover:bg-[#F1ECE3] text-[#7C6A5C]'
            }`}
            title="Regenerate & re-upload PDF to R2"
          >
            {refreshed ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'regen' ? 'animate-spin' : ''}`} />
            )}
            {refreshed ? 'Refreshed' : 'Refresh PDF'}
          </button>
        )}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
