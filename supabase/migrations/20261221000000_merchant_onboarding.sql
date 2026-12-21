-- Merchant onboarding applications submitted from excro.in/merchantOnboarding.
-- Run this once in the Supabase SQL editor (or `supabase db push`).
--
-- Access model: RLS is ON with NO policies, so the public anon key can neither read nor write.
-- Only the website's server route (using the secret/service_role key) and the Supabase dashboard can access it.

create table if not exists public.merchant_onboarding_applications (
  id            text primary key,                       -- e.g. MOB-20261221-3C79C446
  submitted_at  timestamptz not null default now(),
  status        text not null default 'submitted'
                check (status in ('submitted', 'in_review', 'approved', 'rejected')),

  -- 1. Client details
  legal_name          text not null,
  trade_name          text,
  business_type       text not null,
  industry            text not null,
  business_pan        text not null,
  gstin               text,
  incorporation_date  date,
  website             text,
  monthly_volume      text not null,
  address_line        text not null,
  city                text not null,
  state               text not null,
  pincode             text not null,
  account_holder      text not null,
  account_number      text not null,
  ifsc                text not null,

  -- 2. Authorised signatory details
  signatory_name         text not null,
  signatory_designation  text not null,
  signatory_pan          text not null,
  signatory_email        text not null,
  signatory_phone        text not null,

  -- 3. Documents: [{ key, label, path, contentType, size }] — files live in the private `merchant-kyc` bucket
  documents  jsonb not null default '[]'::jsonb,

  review_notes  text
);

create index if not exists merchant_onboarding_applications_submitted_at_idx
  on public.merchant_onboarding_applications (submitted_at desc);
create index if not exists merchant_onboarding_applications_status_idx
  on public.merchant_onboarding_applications (status);

alter table public.merchant_onboarding_applications enable row level security;

-- Private bucket for KYC documents (no public URLs; view them from the dashboard or via signed URLs).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('merchant-kyc', 'merchant-kyc', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
