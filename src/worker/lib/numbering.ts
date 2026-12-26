import { todayISO } from '../../shared/format';

export type SequenceKind = 'invoice' | 'quote' | 'payment' | 'client';

const COLUMN_MAP: Record<SequenceKind, { pattern: string; counter: string }> = {
  invoice: {
    pattern: 'invoice_number_pattern',
    counter: 'invoice_number_counter',
  },
  quote: {
    pattern: 'quote_number_pattern',
    counter: 'quote_number_counter',
  },
  payment: {
    pattern: 'payment_number_pattern',
    counter: 'payment_number_counter',
  },
  client: {
    pattern: 'client_number_pattern',
    counter: 'client_number_counter',
  },
};

export function formatNumber(pattern: string, counter: number, dateStr?: string | null): string {
  const iso = (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr) ? dateStr : todayISO()).slice(0, 10);
  const [year, month, day] = iso.split('-');

  return pattern
    .replace(/\{\$year\}/g, year)
    .replace(/\{\$month\}/g, month)
    .replace(/\{\$date:Y\}/g, year)
    .replace(/\{\$date:y\}/g, year.slice(-2))
    .replace(/\{\$date:m\}/g, month)
    .replace(/\{\$date:d\}/g, day)
    .replace(/\{\$counter:(\d+)\}/g, (_, pad) => String(counter).padStart(Number(pad), '0'))
    .replace(/\{\$counter\}/g, String(counter));
}

/**
 * Atomically reserves the next sequence number and returns the formatted number string.
 * Settings counter always holds the NEXT number to be assigned.
 */
export async function allocateSequence(
  db: D1Database,
  kind: SequenceKind,
  dateStr?: string | null
): Promise<{ number: string; counter: number }> {
  const cols = COLUMN_MAP[kind];
  const row = await db
    .prepare(
      `UPDATE settings
       SET ${cols.counter} = ${cols.counter} + 1,
           updated_at = ?
       WHERE id = 1
       RETURNING ${cols.pattern} AS pattern, ${cols.counter} - 1 AS used_counter`
    )
    .bind(new Date().toISOString())
    .first<{ pattern: string; used_counter: number }>();

  if (!row) {
    throw new Error('Settings row missing');
  }

  return {
    counter: row.used_counter,
    number: formatNumber(row.pattern, row.used_counter, dateStr),
  };
}
