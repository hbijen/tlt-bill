# Billing & Expense Tracker

Lightweight, installable PWA for invoicing, payment receipts, expenses, and P&L reporting on **Hono + Cloudflare Workers + D1 + R2**.

## Features

| Feature | Description |
| --- | --- |
| **Bills & Quotes** | GST Composition Bill of Supply, custom numbering, discounts, and 1-click Quote → Bill conversion. |
| **Receipt PDFs** | Marking a bill paid generates a receipt PDF and stores it in R2. |
| **2-Tap Sharing** | Share bills, quotes, and receipts via WhatsApp link or mobile Web Share PDF. |
| **Expenses** | Track ingredients, order fulfillment (linked to bills), operating costs (incl. electricity), and CapEx with R2 bill uploads. |
| **Reports & CSV** | Monthly P&L, quarterly turnover (CMP-08), top items/clients, and CSV exports. |
| **Auth & Roles** | 32-char Owner setup, named users with regeneratable one-time login codes, and 4-digit PIN lock on each open. |
| **PWA** | Installable on Android and iPhone with lazy-loaded PDF generation. |

## Stack

Hono · Cloudflare Workers · D1 (SQLite) · R2 · Drizzle ORM · React 18 · Vite · TanStack Query · Tailwind CSS · `@react-pdf/renderer`

## Local Development

```bash
npm install
npm run db:migrate:local
npm run dev
```

Open `http://localhost:5173` (live Vite UI; API runs on `:8787`). On first run, complete `/setup` with a 32-character Owner code, then configure your business details in **More → Settings**.

## Deploy to Cloudflare Workers

```bash
npx wrangler d1 create <your-db-name>
npx wrangler r2 bucket create <your-bucket-name>
# Update database_name, database_id, and bucket_name in wrangler.jsonc (keep bindings DB and STORAGE)
npx wrangler d1 migrations apply <your-db-name> --remote
npm run build
npx wrangler deploy
```

Open the deployed HTTPS URL to complete `/setup` and install the PWA.

## Reset Owner Password

If you forget the 32-character Owner code, generate and apply a new one locally via Wrangler:

```bash
# Dry run — generate a new 32-char code and print commands
npm run owner:reset-code

# Apply directly to local or remote (production) D1
npm run owner:reset-code -- --apply-local
npm run owner:reset-code -- --apply-remote

# Optional: use your own 32-char code and/or keep active Owner sessions
npm run owner:reset-code -- --apply-remote --code=<32-char-code> --keep-sessions
```

Save the printed 32-character code in your password manager. Active Owner sessions are revoked by default.

## License

MIT — see [LICENSE](LICENSE).
