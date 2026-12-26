# Twinkle Little Tart — Billing (Hono + D1 + R2)

Single-tenant invoicing, Bill of Supply (GST Composition), Payment Receipt PDFs, and 2-tap WhatsApp sharing for **Twinkle Little Tart (TLT)**.

## Features (v1)
- **GST Composition Bill of Supply** (`14AMIPK7007K1Z1`) with printable composition declaration.
- **Receipt PDFs on Mark Paid**: Recording full or partial payment immediately generates a `RCP-<number>.pdf` stored in **Cloudflare R2** with the same 2-tap WhatsApp / Share PDF flow as invoices.
- **2-Tap Sharing (no download / gallery hunting, cancelable before sending)**:
  - **WhatsApp (Client Chat)**: Opens `wa.me/91<phone>` directly with bill/receipt summary + clickable R2 PDF URL.
  - **Share PDF File**: Uses mobile Web Share API Level 2 to attach the PDF straight from R2 memory to WhatsApp (or downloads on desktop).
- **One-Time Code Auth**:
  - First run prompts `/setup` to create a **32-character Superadmin code** (hashed via PBKDF2-SHA256).
  - Superadmin generates single-use invite codes (`TLT-XXXX-XXXX-XXXX-XXXX`) from *Settings → Access & Codes*.
  - Sessions stay signed in until logout, revocation, or **180 days of inactivity**.
- **Full Invoice Ninja Migration**: All 6 years of TLT data imported idempotently (skipping old user accounts and empty companies).

---

## Local Development

```bash
cd /home/user/project/tlt/billing

# 1. Apply schema to local D1
npm run db:migrate:local

# 2. Import TLT data from backup/ninja_2026-12-26_074523.sql into local D1
npm run db:import:ninja:local

# 3. Verify exact row counts & paise reconciliation
npm run db:verify:local

# 4. Run Worker (:8787) + Vite dev server (:5173)
npm run dev
```

Open `http://localhost:5173` — the first time you open it you will land on `/setup` to generate and save your 32-character Superadmin code.

---

## Manual Production / Remote Deployment (run in your own terminal)

```bash
cd /home/user/project/tlt/billing

# 1. Create production D1 database & R2 bucket
npx wrangler d1 create tlt-billing
npx wrangler r2 bucket create tlt-billing-assets

# 2. Paste the returned database_id into wrangler.jsonc

# 3. Apply D1 schema remotely
npx wrangler d1 migrations apply tlt-billing --remote

# 4. Import the generated SQL chunks into remote D1 (run after migrate-ninja.ts)
for f in migrations_data/chunks/chunk_*.sql; do
  echo "Importing $f..."
  npx wrangler d1 execute tlt-billing --remote --file="$f"
done

# 5. (Optional) Upload the default TLT logo to R2
npx wrangler r2 object put tlt-billing-assets/branding/logo.png --file=public/logo.png --content-type=image/png --remote

# 6. Build frontend & deploy Worker + Static Assets
npm run build
npx wrangler deploy
```

> After deploying, visit your production URL once to complete `/setup` with a **new** 32-character Superadmin code (save it in a password manager).
