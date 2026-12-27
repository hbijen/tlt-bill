import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { BillOfSupplyPdf } from './BillOfSupplyPdf';
import { ReceiptPdf, type ReceiptAllocation } from './ReceiptPdf';
import { generateUpiQrDataUrl } from './upiQr';
import { apiUploadBinary } from '../lib/api';
import type { Client, Invoice, LineItem, Payment, Quote, Settings } from '../lib/types';

function resolveLogoUrl(settings: Settings): string {
  if (!settings.logo_r2_key) {
    return `${window.location.origin}/logo.png`;
  }
  return `${window.location.origin}/p/logo?v=${encodeURIComponent(settings.logo_r2_key)}`;
}

function resolveQrLogoUrl(settings: Settings): string {
  if (settings.qr_logo_r2_key) {
    return `${window.location.origin}/p/logo?variant=qr&v=${encodeURIComponent(settings.qr_logo_r2_key)}`;
  }
  if (settings.logo_r2_key) {
    return `${window.location.origin}/p/logo?v=${encodeURIComponent(settings.logo_r2_key)}`;
  }
  return `${window.location.origin}/logo-qr.png`;
}

export async function renderAndUploadInvoicePdf(args: {
  invoice: Invoice;
  items: LineItem[];
  client: Client;
  settings: Settings;
}): Promise<{ blob: Blob; pdfUrl: string; pdfR2Key: string }> {
  let qrCodeDataUrl: string | null = null;
  const upiId = args.settings.upi_id?.trim() ?? '';
  if (
    upiId &&
    args.invoice.status !== 'paid' &&
    args.invoice.status !== 'cancelled' &&
    args.invoice.balance_paise > 0
  ) {
    try {
      qrCodeDataUrl = await generateUpiQrDataUrl({
        upiId,
        payeeName: args.settings.business_name || 'Business',
        amountPaise: args.invoice.balance_paise,
        includeAmount: Boolean(args.settings.upi_include_amount ?? 1),
        qrLogoUrl: resolveQrLogoUrl(args.settings),
      });
    } catch {
      qrCodeDataUrl = null;
    }
  }

  const blob = await pdf(
    <BillOfSupplyPdf
      kind="invoice"
      doc={args.invoice}
      items={args.items}
      client={args.client}
      settings={args.settings}
      logoUrl={resolveLogoUrl(args.settings)}
      qrCodeDataUrl={qrCodeDataUrl}
    />
  ).toBlob();

  const res = await apiUploadBinary<{ pdf_url: string; pdf_r2_key: string }>(
    `/api/invoices/${args.invoice.id}/pdf`,
    blob,
    'application/pdf'
  );
  return { blob, pdfUrl: res.pdf_url, pdfR2Key: res.pdf_r2_key };
}

export async function renderAndUploadQuotePdf(args: {
  quote: Quote;
  items: LineItem[];
  client: Client;
  settings: Settings;
}): Promise<{ blob: Blob; pdfUrl: string; pdfR2Key: string }> {
  const blob = await pdf(
    <BillOfSupplyPdf
      kind="quote"
      doc={args.quote}
      items={args.items}
      client={args.client}
      settings={args.settings}
      logoUrl={resolveLogoUrl(args.settings)}
    />
  ).toBlob();

  const res = await apiUploadBinary<{ pdf_url: string; pdf_r2_key: string }>(
    `/api/quotes/${args.quote.id}/pdf`,
    blob,
    'application/pdf'
  );
  return { blob, pdfUrl: res.pdf_url, pdfR2Key: res.pdf_r2_key };
}

export async function renderAndUploadReceiptPdf(args: {
  payment: Payment;
  client: Client;
  allocations: ReceiptAllocation[];
  settings: Settings;
}): Promise<{ blob: Blob; receiptUrl: string; receiptR2Key: string }> {
  const blob = await pdf(
    <ReceiptPdf
      payment={args.payment}
      client={args.client}
      allocations={args.allocations}
      settings={args.settings}
      logoUrl={resolveLogoUrl(args.settings)}
    />
  ).toBlob();

  const res = await apiUploadBinary<{ receipt_url: string; receipt_r2_key: string }>(
    `/api/payments/${args.payment.id}/receipt-pdf`,
    blob,
    'application/pdf'
  );
  return { blob, receiptUrl: res.receipt_url, receiptR2Key: res.receipt_r2_key };
}
