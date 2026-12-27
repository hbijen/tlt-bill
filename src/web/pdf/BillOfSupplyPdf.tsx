import React from 'react';
import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer';
import { formatDateIN, formatINRPlain } from '../../shared/format';
import type { Client, Invoice, LineItem, Quote, Settings } from '../lib/types';

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 9.5,
    fontFamily: 'Helvetica',
    color: '#2A1A10',
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1.5,
    borderBottomColor: '#3B2314',
    paddingBottom: 14,
    marginBottom: 14,
  },
  brandLeft: {
    flexDirection: 'row',
    gap: 10,
    maxWidth: '62%',
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 6,
  },
  businessName: {
    fontSize: 15,
    fontFamily: 'Helvetica-Bold',
    color: '#3B2314',
    marginBottom: 3,
  },
  smallText: {
    fontSize: 8.5,
    color: '#5B4A3E',
    lineHeight: 1.35,
  },
  docRight: {
    alignItems: 'flex-end',
  },
  docTitle: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    color: '#C65D3B',
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  docMeta: {
    fontSize: 9,
    color: '#2A1A10',
    marginBottom: 2,
  },
  gstBanner: {
    backgroundColor: '#FAF7F2',
    borderWidth: 0.8,
    borderColor: '#E6DDD0',
    borderRadius: 4,
    padding: '6 10',
    marginBottom: 14,
    fontSize: 8,
    color: '#5B3A26',
    textAlign: 'center',
  },
  billToRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  billToBox: {
    maxWidth: '58%',
  },
  sectionLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#7C6A5C',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  clientName: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: '#2A1A10',
    marginBottom: 2,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#3B2314',
    color: '#FFFFFF',
    padding: '7 8',
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    borderRadius: 3,
  },
  tableRow: {
    flexDirection: 'row',
    padding: '7 8',
    borderBottomWidth: 0.6,
    borderBottomColor: '#E6DDD0',
    alignItems: 'flex-start',
  },
  colItem: { width: '46%', paddingRight: 8 },
  colQty: { width: '12%', textAlign: 'right' },
  colRate: { width: '20%', textAlign: 'right' },
  colTotal: { width: '22%', textAlign: 'right' },
  itemName: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: '#2A1A10' },
  itemNotes: { fontSize: 8, color: '#6E5D50', marginTop: 2 },
  itemTag: { fontSize: 7.5, color: '#C65D3B', marginTop: 1 },
  totalsWrap: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 14,
  },
  qrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 0.8,
    borderColor: '#E6DDD0',
    backgroundColor: '#FAF7F2',
    borderRadius: 6,
    padding: 8,
    maxWidth: 270,
  },
  qrImage: {
    width: 84,
    height: 84,
    borderRadius: 4,
  },
  qrMeta: {
    maxWidth: 160,
  },
  qrTitle: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#3B2314',
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  qrText: {
    fontSize: 8,
    color: '#2A1A10',
    lineHeight: 1.35,
  },
  qrHint: {
    fontSize: 7,
    color: '#7C6A5C',
    marginTop: 3,
  },
  totalsBox: {
    width: 220,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3.5,
    fontSize: 9.5,
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    marginTop: 3,
    borderTopWidth: 1.2,
    borderTopColor: '#3B2314',
    borderBottomWidth: 1.2,
    borderBottomColor: '#3B2314',
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: '#3B2314',
  },
  paidRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3.5,
    fontSize: 9.5,
    color: '#2D6A4F',
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: '#C65D3B',
  },
  badgePaid: {
    marginTop: 6,
    alignSelf: 'flex-end',
    backgroundColor: '#E6F4EC',
    color: '#2D6A4F',
    padding: '3 8',
    borderRadius: 3,
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.6,
  },
  notesBox: {
    marginTop: 20,
    paddingTop: 10,
    borderTopWidth: 0.6,
    borderTopColor: '#E6DDD0',
  },
  footerDeclaration: {
    fontSize: 7,
    color: '#9A8B7E',
    marginBottom: 4,
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 36,
    right: 36,
    textAlign: 'center',
    fontSize: 8,
    color: '#7C6A5C',
    borderTopWidth: 0.5,
    borderTopColor: '#E6DDD0',
    paddingTop: 8,
  },
});

interface Props {
  kind: 'invoice' | 'quote';
  doc: Invoice | Quote;
  items: LineItem[];
  client: Client;
  settings: Settings;
  logoUrl?: string;
  qrCodeDataUrl?: string | null;
}

export function BillOfSupplyPdf({
  kind,
  doc,
  items,
  client,
  settings,
  logoUrl,
  qrCodeDataUrl,
}: Props) {
  const isInvoice = kind === 'invoice';
  const inv = doc as Invoice;
  const qt = doc as Quote;
  const title = isInvoice
    ? settings.gst_regime === 'composition'
      ? 'BILL OF SUPPLY'
      : 'INVOICE'
    : 'ESTIMATE / QUOTE';

  const footerText = isInvoice
    ? settings.default_invoice_footer || 'Thank you for your business!'
    : settings.default_quote_footer || 'Thank you for considering us!';

  return (
    <Document title={`${title} ${doc.number}`}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandLeft}>
            {logoUrl ? <Image src={logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.businessName}>{settings.business_name}</Text>
              <Text style={styles.smallText}>
                {[settings.address1, settings.address2].filter(Boolean).join(', ')}
              </Text>
              <Text style={styles.smallText}>
                {[settings.city, settings.state, settings.postal_code].filter(Boolean).join(', ')}
                {settings.country ? `, ${settings.country}` : ''}
              </Text>
              {settings.phone ? <Text style={styles.smallText}>Phone: {settings.phone}</Text> : null}
              {settings.email ? <Text style={styles.smallText}>Email: {settings.email}</Text> : null}
              {settings.gstin ? (
                <Text style={[styles.smallText, { fontFamily: 'Helvetica-Bold', marginTop: 2 }]}>
                  GSTIN: {settings.gstin}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.docRight}>
            <Text style={styles.docTitle}>{title}</Text>
            <Text style={styles.docMeta}>
              <Text style={{ fontFamily: 'Helvetica-Bold' }}># </Text>
              {doc.number}
            </Text>
            <Text style={styles.docMeta}>Date: {formatDateIN(doc.issue_date)}</Text>
            {isInvoice && inv.due_date ? (
              <Text style={styles.docMeta}>Due: {formatDateIN(inv.due_date)}</Text>
            ) : null}
            {!isInvoice && qt.valid_until ? (
              <Text style={styles.docMeta}>Valid Until: {formatDateIN(qt.valid_until)}</Text>
            ) : null}
            {isInvoice && inv.status === 'paid' ? (
              <Text style={styles.badgePaid}>PAID IN FULL</Text>
            ) : null}
          </View>
        </View>

        {/* Bill To / Event Meta */}
        <View style={styles.billToRow}>
          <View style={styles.billToBox}>
            <Text style={styles.sectionLabel}>BILLED TO</Text>
            <Text style={styles.clientName}>{client.name}</Text>
            {client.phone ? <Text style={styles.smallText}>Phone: {client.phone}</Text> : null}
            {client.email ? <Text style={styles.smallText}>{client.email}</Text> : null}
            {client.address1 ? <Text style={styles.smallText}>{client.address1}</Text> : null}
            {[client.city, client.state, client.postal_code].filter(Boolean).length > 0 ? (
              <Text style={styles.smallText}>
                {[client.city, client.state, client.postal_code].filter(Boolean).join(', ')}
              </Text>
            ) : null}
          </View>
          {isInvoice && (inv.event_name || inv.tag) ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.sectionLabel}>ORDER DETAILS</Text>
              {inv.event_name ? (
                <Text style={styles.smallText}>Event: {inv.event_name}</Text>
              ) : null}
              {inv.tag ? <Text style={styles.smallText}>Tag: {inv.tag}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Line Items Table */}
        <View style={styles.tableHeader}>
          <Text style={styles.colItem}>ITEM / DESCRIPTION</Text>
          <Text style={styles.colQty}>QTY</Text>
          <Text style={styles.colRate}>RATE</Text>
          <Text style={styles.colTotal}>AMOUNT</Text>
        </View>

        {items.map((it, idx) => {
          const lineTotal = it.line_total_paise ?? Math.round(it.unit_price_paise * it.quantity);
          return (
            <View key={it.id ?? idx} style={styles.tableRow} wrap={false}>
              <View style={styles.colItem}>
                <Text style={styles.itemName}>{it.name}</Text>
                {it.notes ? <Text style={styles.itemNotes}>{it.notes}</Text> : null}
                {it.tag ? <Text style={styles.itemTag}>({it.tag})</Text> : null}
              </View>
              <Text style={styles.colQty}>{it.quantity}</Text>
              <Text style={styles.colRate}>{formatINRPlain(it.unit_price_paise)}</Text>
              <Text style={styles.colTotal}>{formatINRPlain(lineTotal)}</Text>
            </View>
          );
        })}

        {/* Payment QR + Totals */}
        <View style={styles.totalsWrap} wrap={false}>
          {isInvoice &&
          qrCodeDataUrl &&
          inv.status !== 'paid' &&
          inv.status !== 'cancelled' &&
          inv.balance_paise > 0 &&
          settings.upi_id?.trim() ? (
            <View style={styles.qrCard}>
              <Image src={qrCodeDataUrl} style={styles.qrImage} />
              <View style={styles.qrMeta}>
                <Text style={styles.qrTitle}>SCAN TO PAY VIA UPI</Text>
                <Text style={[styles.qrText, { fontFamily: 'Helvetica-Bold' }]}>
                  {settings.upi_id.trim()}
                </Text>
                {settings.upi_include_amount ? (
                  <Text style={styles.qrText}>
                    Amount: Rs. {formatINRPlain(inv.balance_paise)}
                  </Text>
                ) : null}
                <Text style={styles.qrHint}>GPay · PhonePe · Paytm · Any UPI App</Text>
              </View>
            </View>
          ) : (
            <View />
          )}
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text style={{ color: '#5B4A3E' }}>Subtotal</Text>
              <Text>{formatINRPlain(doc.subtotal_paise)}</Text>
            </View>
            {doc.discount_paise > 0 ? (
              <View style={styles.totalRow}>
                <Text style={{ color: '#5B4A3E' }}>
                  Discount{doc.is_amount_discount ? '' : ` (${doc.discount_value}%)`}
                </Text>
                <Text>- {formatINRPlain(doc.discount_paise)}</Text>
              </View>
            ) : null}
            <View style={styles.grandTotalRow}>
              <Text>Total</Text>
              <Text>{formatINRPlain(doc.total_paise)}</Text>
            </View>
            {doc.deposit_requested_paise > 0 && (!isInvoice || inv.paid_paise === 0) ? (
              <View style={styles.totalRow}>
                <Text style={{ color: '#5B4A3E' }}>Advance Requested</Text>
                <Text>{formatINRPlain(doc.deposit_requested_paise)}</Text>
              </View>
            ) : null}
            {isInvoice && inv.paid_paise > 0 ? (
              <View style={styles.paidRow}>
                <Text>Paid to Date</Text>
                <Text>{formatINRPlain(inv.paid_paise)}</Text>
              </View>
            ) : null}
            {isInvoice ? (
              <View style={styles.balanceRow}>
                <Text>Balance Due</Text>
                <Text>{formatINRPlain(inv.balance_paise)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Notes & Terms */}
        {doc.public_notes || doc.terms ? (
          <View style={styles.notesBox} wrap={false}>
            {doc.public_notes ? (
              <View style={{ marginBottom: 8 }}>
                <Text style={styles.sectionLabel}>NOTES</Text>
                <Text style={styles.smallText}>{doc.public_notes}</Text>
              </View>
            ) : null}
            {doc.terms ? (
              <View>
                <Text style={styles.sectionLabel}>TERMS</Text>
                <Text style={styles.smallText}>{doc.terms}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footer} fixed>
          {isInvoice && settings.gst_regime === 'composition' && settings.composition_declaration ? (
            <Text style={styles.footerDeclaration}>{settings.composition_declaration}</Text>
          ) : null}
          <Text>{footerText}</Text>
        </View>
      </Page>
    </Document>
  );
}
