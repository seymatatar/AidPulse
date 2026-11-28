-- AidPulse AI - Supabase şeması
-- Supabase > SQL Editor'e tek seferde yapıştırıp çalıştırın.
-- Tüm tablolarda RLS açıktır ve politika tanımlanmamıştır:
-- yalnızca sunucudaki service role anahtarı erişebilir (anon anahtar erişemez).

create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  donor_wallet text not null,
  category text not null
    check (category in ('water_food', 'shelter', 'medical', 'general_emergency')),
  amount_sol numeric(18, 9) not null check (amount_sol > 0),
  tx_signature text unique
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  business_name text not null,
  vkn text not null unique check (vkn ~ '^[0-9]{10}$'),
  sector text not null
    check (sector in ('water_food', 'shelter', 'medical', 'general_emergency')),
  wallet_address text not null unique,
  qr_payload text
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  supplier_name text,
  supplier_public_key text,
  category text,
  merchant_name text,
  decision text not null check (decision in ('APPROVED', 'REJECTED')),
  total_try numeric(18, 2) not null default 0,
  items jsonb not null default '[]'::jsonb,
  has_prohibited_item boolean not null default false,
  price_anomaly_warning text,
  rejection_reasons jsonb not null default '[]'::jsonb,
  summary_tr text,
  market_reference jsonb,
  payment_status text,
  payment_amount_sol numeric(18, 9) not null default 0,
  tx_signature text,
  blocked_amount_try numeric(18, 2) not null default 0,
  receipt_hash text
);

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  audit_log_id uuid,
  supplier_name text,
  supplier_public_key text,
  verified boolean not null default false,
  detected_items jsonb not null default '[]'::jsonb,
  summary_tr text
);

create index if not exists donations_created_at_idx on public.donations (created_at desc);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_decision_idx on public.audit_logs (decision);
create index if not exists deliveries_audit_log_idx on public.deliveries (audit_log_id);

alter table public.donations enable row level security;
alter table public.suppliers enable row level security;
alter table public.audit_logs enable row level security;
alter table public.deliveries enable row level security;