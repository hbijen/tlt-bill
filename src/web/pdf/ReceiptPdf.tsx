import React from 'react';
import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer';
import { formatDateIN, formatINRPlain, PAYMENT_MODE_LABELS } from '../../shared/format';
import type { Client, Payment, Settings } from '../lib/types';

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
    borderBottomColor: '#2D6A4F',
    paddingBottom: 14,
    marginBottom: 18,
  },
  brandLeft: {
    flexDirection: 'row',
    gap: 10,
    maxWidth: '62%',
  },
  logo: {
    width: 46,
    height: 46,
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
  rightBox: { alignItems: 'flex-end' },
  title: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    color: '#2D6A4F',
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  meta: {
    fontSize: 9,
    color: '#2A1A10',
    marginBottom: 2,
  },
  amountHero: {
    backgroundColor: '#EEF7F1',
    borderWidth: 1,
    borderColor: '#C5E3CF',
    borderRadius: 6,
    padding: '14 18',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  amountLabel: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: '#2D6A4F',
    letterSpacing: 0.8,
  },
  amountValue: {
    fontSize: 20,
    fontFamily: 'Helvetica-Bold',
    color: '#1B4332',
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  label: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#7C6A5C',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  valueBold: {
    fontSize: 10.5,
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
    padding: '8 8',
    borderBottomWidth: 0.6,
    borderBottomColor: '#E6DDD0',
  },
  colInv: { width: '38%' },
  colTotal: { width: '21%', textAlign: 'right' },
  colPaid: { width: '21%', textAlign: 'right' },
  colBal: { width: '20%', textAlign: 'right' },
  badge: {
    marginTop: 18,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: '#2D6A4F',
    borderRadius: 4,
    padding: '5 14',
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: '#2D6A4F',
    letterSpacing: 1,
  },
  notesBox: {
    marginTop: 18,
    paddingTop: 10,
    borderTopWidth: 0.6,
    borderTopColor: '#E6DDD0',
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

export interface ReceiptAllocation {
  invoice_number: string;
  issue_date?: string | null;
  total_paise: number;
  allocated_paise: number;
  balance_paise: number;
}

interface Props {
  payment: Payment;
  client: Client;
  allocations: ReceiptAllocation[];
  settings: Settings;
  logoUrl?: string;
}

export function ReceiptPdf({ payment, client, allocations, settings, logoUrl }: Props) {
  const allCleared =
    allocations.length > 0 && allocations.every((a) => (a.balance_paise ?? 0) <= 0);

  return (
    <Document title={`Payment Receipt RCP-${payment.number}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandLeft}>
            {logoUrl ? <Image src={logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.businessName}>{settings.business_name}</Text>
              <Text style={styles.smallText}>
                {[settings.address1, settings.city, settings.state, settings.postal_code]
                  .filter(Boolean)
                  .join(', ')}
              </Text>
              {settings.phone ? <Text style={styles.smallText}>Phone: {settings.phone}</Text> : null}
              {settings.gstin ? (
                <Text style={[styles.smallText, { fontFamily: 'Helvetica-Bold', marginTop: 2 }]}>
                  GSTIN: {settings.gstin}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.rightBox}>
            <Text style={styles.title}>PAYMENT RECEIPT</Text>
            <Text style={styles.meta}>
              <Text style={{ fontFamily: 'Helvetica-Bold' }}>Receipt # </Text>
              RCP-{payment.number}
            </Text>
            <Text style={styles.meta}>Date: {formatDateIN(payment.payment_date)}</Text>
            <Text style={styles.meta}>
              Mode: {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
            </Text>
          </View>
        </View>

        <View style={styles.amountHero}>
          <View>
            <Text style={styles.amountLabel}>AMOUNT RECEIVED</Text>
            <Text style={styles.smallText}>
              Via {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
              {payment.reference ? ` · Ref: ${payment.reference}` : ''}
            </Text>
          </View>
          <Text style={styles.amountValue}>{formatINRPlain(payment.amount_paise)}</Text>
        </View>

        <View style={styles.gridRow}>
          <View style={{ maxWidth: '60%' }}>
            <Text style={styles.label}>RECEIVED FROM</Text>
            <Text style={styles.valueBold}>{client.name}</Text>
            {client.phone ? <Text style={styles.smallText}>Phone: {client.phone}</Text> : null}
            {client.email ? <Text style={styles.smallText}>{client.email}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.label}>PAYMENT DATE</Text>
            <Text style={styles.valueBold}>{formatDateIN(payment.payment_date)}</Text>
          </View>
        </View>

        {allocations.length > 0 ? (
          <View>
            <View style={styles.tableHeader}>
              <Text style={styles.colInv}>APPLIED TO INVOICE</Text>
              <Text style={styles.colTotal}>BILL TOTAL</Text>
              <Text style={styles.colPaid}>PAID NOW</Text>
              <Text style={styles.colBal}>BALANCE</Text>
            </View>
            {allocations.map((a, idx) => (
              <View key={idx} style={styles.tableRow}>
                <View style={styles.colInv}>
                  <Text style={{ fontFamily: 'Helvetica-Bold' }}>{a.invoice_number}</Text>
                  {a.issue_date ? (
                    <Text style={styles.smallText}>Issued {formatDateIN(a.issue_date)}</Text>
                  ) : null}
                </View>
                <Text style={styles.colTotal}>{formatINRPlain(a.total_paise)}</Text>
                <Text style={[styles.colPaid, { color: '#2D6A4F', fontFamily: 'Helvetica-Bold' }]}>
                  {formatINRPlain(a.allocated_paise)}
                </Text>
                <Text style={styles.colBal}>{formatINRPlain(Math.max(0, a.balance_paise))}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {allCleared ? <Text style={styles.badge}>PAID IN FULL — THANK YOU</Text> : null}

        {payment.notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.label}>NOTES</Text>
            <Text style={styles.smallText}>{payment.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.footer}>
          {settings.default_receipt_footer ||
            'Payment received with thanks — Twinkle Little Tart.'}
        </Text>
      </Page>
    </Document>
  );
}
