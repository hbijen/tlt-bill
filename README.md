# Billing & Expense Tracker (Hono + Cloudflare D1 + R2)

A lightweight, installable PWA for single-business invoicing (**GST Composition Bill of Supply**), estimates/quotes, payment receipt PDFs, expense tracking, and P&L reporting — running on a single Cloudflare Worker with D1 (SQLite) and R2 object storage.

## Features

- **Bills of Supply & Quotes**:
  - Configurable GST Composition declaration (editable or removable in *Settings*), custom numbering patterns, discounts (flat or percentage), and 1-click Quote → Bill conversion.
  - All monetary amounts stored as integer paise for exact arithmetic.
- **Automated Receipt PDFs (Stored in R2)**:
  - Marking a bill paid (full or partial) records the payment with mode (`UPI`, `Cash`, `Bank`, `Card`, `Other`), generates a `RCP-<number>.pdf` in the browser, and uploads it directly to **Cloudflare R2**.
- **2-Tap Sharing (Cancelable Before Sending)**:
  - **WhatsApp**: Opens `wa.me/91<phone>` directly with the client's chat pre-filled with the bill/receipt summary and R2 PDF link (with inline phone quick-add if missing).
  - **Share PDF File**: Uses mobile Web Share API Level 2 to attach the PDF straight from R2 memory (download fallback on desktop).
- **Expense Tracking & Order Margins**:
  - Track **Ingredients** (with optional quantity/unit & vendor autocomplete), **Order Fulfillment** (linkable to specific bills for per-order margin), **Operating Costs** (with Electricity callout), and **Capital (CapEx)**.
  - Attach vendor bill photos or PDFs directly to R2.
- **Reports & Exports**:
  - Monthly revenue vs. operating costs, **Operating Profit** & margin (excluding CapEx), Net Cash Flow, **Indian FY Quarterly Turnover (CMP-08 helper)**, expense categories, payment modes, top selling items, top clients, and UTF-8 **CSV exports** (`Bills`, `Receipts`, `Expenses`).
- **Auth & Access Control**:
  - First run opens `/setup` to create a **32-character Owner (superadmin) code** (PBKDF2-SHA256 hashed).
  - Owner and Admin can add **named users** with single-use login codes (one-time passwords) that can be regenerated anytime if a user signs out or clears their browser.
  - Invited users set a DB-backed **4-digit PIN** on first login (asked on each fresh app open, with 5-attempt lockout and remote PIN reset); Owner is exempt.
  - Sessions stay signed in until logout, revocation, or **180 days of inactivity**.
- **Installable PWA**:
  - Supports **Android (Chrome/Edge)** and **iPhone/iPad (Safari Add to Home Screen)** with safe-area padding, app shortcuts, and lazy-loaded PDF generation for fast mobile startup.

## Tech Stack

- **Backend**: [Hono](https://hono.dev/) on Cloudflare Workers + Zod + Drizzle ORM
- **Database & Storage**: Cloudflare D1 (SQLite) + Cloudflare R2
- **Frontend**: React 18 + Vite + TanStack Query + Tailwind CSS + `@react-pdf/renderer`

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Apply schema migrations to local D1
npm run db:migrate:local

# 3. Start Worker (:8787) and Vite dev server (:5173)
npm run dev
```

Open `http://localhost:5173`. On first run, you'll be taken to `/setup` to generate and save your 32-character Owner code, then configure your business name, address, GSTIN, logo, and numbering inside **More → Settings**.

> During development, always open `http://localhost:5173` (live Vite frontend with API proxied to `:8787`). `http://localhost:8787` only serves the static build in `dist/client/`.

---

## Deploying to Cloudflare Workers

1. **Create a D1 database and R2 bucket:**
   ```bash
   npx wrangler d1 create <your-db-name>
   npx wrangler r2 bucket create <your-bucket-name>
   ```

2. **Update `wrangler.jsonc`:**
   - Replace `database_name` and `database_id` with your D1 values (keep `"binding": "DB"`).
   - Replace `bucket_name` with your R2 bucket name (keep `"binding": "STORAGE"`).

3. **Apply D1 schema migrations remotely:**
   ```bash
   npx wrangler d1 migrations apply <your-db-name> --remote
   ```

4. **Build and deploy:**
   ```bash
   npm run build
   npx wrangler deploy
   ```

5. **Complete initial setup:**
   - Open your deployed HTTPS URL (or custom domain) and complete `/setup` with a **32-character Owner code** (store it in a password manager).
   - Open **More → Settings → Business & GST** to set your business details, GSTIN, logo, and invoice numbering.
   - Install the app on Android or iPhone directly from the HTTPS URL.

### Future Updates

```bash
npx wrangler d1 migrations apply <your-db-name> --remote   # only if new files were added to drizzle/
npm run build
npx wrangler deploy
```

## License

MIT — see [LICENSE](LICENSE).
