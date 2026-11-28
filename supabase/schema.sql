-- JanSetu AI — Supabase PostgreSQL Schema
-- Tables: grievances, consent_records, public_ward_ledger

create table if not exists public.grievances (
  id text primary key,
  ticket_number text not null,
  receipt_hash text not null,
  title_en text not null,
  title_hi text not null,
  department text not null,
  ward text not null,
  urgency text not null default 'High',
  status text not null default 'In Progress',
  raw_input_redacted text,
  transcript_en text,
  transcript_hi text,
  gps_coords text,
  before_photo_url text,
  after_photo_url text,
  after_photo_exif jsonb,
  officer_note text,
  sra_score integer default 18,
  sra_status text default 'Blocked',
  sra_feedback text,
  dual_key_requested boolean default false,
  citizen_confirmed boolean default false,
  escalation_level text not null default 'EL-0',
  escalation_history jsonb not null default '[]'::jsonb,
  hollow_block_count integer not null default 0,
  dpdp_consent_timestamp timestamptz,
  rule_version text default 'Rule v2.4',
  pii_erased boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.consent_records (
  id text primary key,
  citizen_session_id text not null,
  notice_version text not null default 'DPDP-2023-v1.0',
  purpose text not null,
  status text not null check (status in ('granted', 'withdrawn')),
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create table if not exists public.public_ward_ledger (
  ward_id text primary key,
  ward_code text not null,
  ward_name text not null,
  raw_closures integer not null default 0,
  verified_repairs integer not null default 0,
  anonymized_reports_count integer not null default 0,
  erased_pii_count integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.grievances enable row level security;
alter table public.consent_records enable row level security;
alter table public.public_ward_ledger enable row level security;

-- Public read policies for anonymized transparency & demo portal access
create policy "Public read ledger" on public.public_ward_ledger
  for select using (true);

create policy "Public read grievances" on public.grievances
  for select using (true);

create policy "Server insert/update grievances" on public.grievances
  for all using (true) with check (true);

create policy "Server manage consent" on public.consent_records
  for all using (true) with check (true);

create table if not exists public.algorithmic_rules (
  id text primary key,
  scheme_name text not null,
  go_clause text not null,
  spec_version text not null,
  json_spec jsonb not null,
  last_updated text not null,
  updated_at timestamptz not null default now()
);

alter table public.algorithmic_rules enable row level security;

create policy "Public read rules" on public.algorithmic_rules
  for select using (true);

create policy "Server manage rules" on public.algorithmic_rules
  for all using (true) with check (true);

-- Supabase Storage bucket for untouched raw EXIF photo evidence (<= 4 MB)
insert into storage.buckets (id, name, public)
values ('grievance-evidence', 'grievance-evidence', true)
on conflict (id) do nothing;

