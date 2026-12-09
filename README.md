# AidPulse

[![Live Demo](https://img.shields.io/badge/Live%20Demo-aidpulse--ai.vercel.app-10B981?style=for-the-badge&logo=vercel&logoColor=white&labelColor=111827)](https://aidpulse-ai.vercel.app/)
[![Solana Devnet](https://img.shields.io/badge/Solana-Devnet-9945FF?style=for-the-badge&logo=solana&logoColor=14F195&labelColor=111827)](https://solana.com/)
[![Dev3pack](https://img.shields.io/badge/Dev3pack-Bursa%20Demo%20Day-F59E0B?style=for-the-badge&labelColor=111827)](#)

**AidPulse** is an end-to-end transparent, AI-verified disaster relief donation and supply distribution platform built on **Solana** for the **Dev3pack Global Hackathon** (selected for Bursa Demo Day).

---

## Problem & Solution

During disaster relief operations, donors often face uncertainty about whether funds reach actual beneficiaries, while field distribution suffers from delays and potential fraud risks. **AidPulse** addresses these challenges by combining blockchain transparency, authorized field verification, and real-time AI auditing:

* **Shared Solana Pool & Fair Allocation:** Donors contribute `SOL` into a transparent shared pool while tracking live category needs (shelter, clothing, food, etc.). A background **aging algorithm** prioritizes pending requests so funds are distributed fairly without getting locked in the system.
* **Authorized Procurement & AI Price Auditing:** Field purchases are strictly restricted to verified institutional volunteers (e.g., AFAD personnel) shopping from tax-ID (`VKN`) verified suppliers via **QR & camera** payment flows. **Firecrawl** scrapes live market prices in the background, and **Gemini AI** cross-checks receipts against market rates to prevent overpricing or abuse.
* **GPS & Visual Delivery Verification:** Delivery to verified distribution hubs is confirmed by cross-checking the volunteer's live **GPS coordinates** with **AI vision verification** of the physical goods against the receipt items. Any detected anomaly immediately blocks the volunteer's account and escalates the case to their affiliated institution.
* **Voice Status Feedback:** Users receive clear audio confirmation via **ElevenLabs** once end-to-end verification steps are completed.

---

## Tech Stack

* **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS
* **Blockchain:** Solana (`@solana/web3.js`, Devnet)
* **Database & Auth:** Supabase (PostgreSQL)
* **AI & Scraping:** Google Gemini API, Firecrawl API
* **Voice Feedback:** ElevenLabs API

---

## Project Structure

```text
aidpulse-ai/
├── app/                  # Next.js App Router pages and API routes
├── components/           # UI views, QR scanner, Solana & globe components
├── lib/                  # Allocation algorithm, Solana payment, and helper utilities
├── public/               # Static assets
├── types/                # TypeScript type definitions
├── supabase-schema.sql   # Database schema for Supabase setup
└── .env.example          # Environment variables template
```

---

## Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/seymatatar/aidpulse-ai.git
cd aidpulse-ai
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy the example environment file and fill in your own API keys:
```bash
cp .env.example .env.local
```

Required variables in `.env.local`:
* `NEXT_PUBLIC_SOLANA_RPC_URL` – Solana RPC endpoint (defaults to Devnet)
* `NEXT_PUBLIC_VAULT_PUBLIC_KEY` & `VAULT_PRIVATE_KEY` – Pool vault wallet credentials
* `GEMINI_API_KEY` – Google Gemini API key for receipt and visual verification
* `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` – Supabase project credentials
* `FIRECRAWL_API_KEY` – Firecrawl API key for live market price checks
* `ELEVENLABS_API_KEY` – ElevenLabs API key for voice notifications

### 4. Database Setup
Run the SQL queries inside `supabase-schema.sql` in your Supabase SQL Editor to initialize the required tables.

### 5. Run the Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser to view the application.

---

## Team

* **Şeyma Tatar**
* **Betül Küçükcığa**
* **Ayşegül Kılıçoğlu**
