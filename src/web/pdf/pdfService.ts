import type { Client, Invoice, LineItem, Payment, Quote, Settings } from '../lib/types';
import type { ReceiptAllocation } from './ReceiptPdf';

export async function renderAndUploadInvoicePdf(args: {
  invoice: Invoice;
  items: LineItem[];
  client: Client;
  settings: Settings;
}): Promise<{ blob: Blob; pdfUrl: string; pdfR2Key: string }> {
  const mod = await import('./pdfServiceImpl');
  return mod.renderAndUploadInvoicePdf(args);
}

export async function renderAndUploadQuotePdf(args: {
  quote: Quote;
  items: LineItem[];
  client: Client;
  settings: Settings;
}): Promise<{ blob: Blob; pdfUrl: string; pdfR2Key: string }> {
  const mod = await import('./pdfServiceImpl');
  return mod.renderAndUploadQuotePdf(args);
}

export async function renderAndUploadReceiptPdf(args: {
  payment: Payment;
  client: Client;
  allocations: ReceiptAllocation[];
  settings: Settings;
}): Promise<{ blob: Blob; receiptUrl: string; receiptR2Key: string }> {
  const mod = await import('./pdfServiceImpl');
  return mod.renderAndUploadReceiptPdf(args);
}
