// Server-only: stores merchant onboarding applications in Supabase.
//   - Row in public.merchant_onboarding_applications (schema: supabase/migrations/*_merchant_onboarding.sql)
//   - KYC documents in the private `merchant-kyc` Storage bucket, under <application id>/<document key>.<ext>
//
// Env vars:
//   SUPABASE_URL          https://<project-ref>.supabase.co
//   SUPABASE_SECRET_KEY   secret key (sb_secret_...) or legacy service_role key. NEVER expose it to the browser,
//                         so don't prefix it with NEXT_PUBLIC_. It bypasses RLS; that's why only this route uses it.
import { createClient } from "@supabase/supabase-js";
import type { Application } from "@/lib/merchantOnboardingEmail";

const TABLE = "merchant_onboarding_applications";
const BUCKET = "merchant-kyc";

function secretKey() {
  return process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && secretKey());
}

function client() {
  return createClient(process.env.SUPABASE_URL!, secretKey()!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const orNull = (v: string | undefined) => (v ? v : null);

/** Uploads the documents, then inserts the row. Throws on failure, after removing any files it uploaded. */
export async function saveApplication(app: Application): Promise<void> {
  const supabase = client();
  const bucket = supabase.storage.from(BUCKET);
  const uploaded: string[] = [];

  try {
    const documents = [];
    for (const a of app.attachments) {
      const ext = a.filename.slice(a.filename.lastIndexOf(".") + 1);
      const path = `${app.id}/${a.key}.${ext}`;
      const { error } = await bucket.upload(path, a.content, { contentType: a.contentType, upsert: false });
      if (error) throw new Error(`upload ${path}: ${error.message}`);
      uploaded.push(path);
      documents.push({ key: a.key, label: a.label, path, contentType: a.contentType, size: a.content.length });
    }

    const d = app.details;
    const { error } = await supabase.from(TABLE).insert({
      id: app.id,
      submitted_at: app.submittedAt,
      legal_name: d.legalName,
      trade_name: orNull(d.tradeName),
      business_type: d.businessType,
      industry: d.industry,
      business_pan: d.businessPan,
      gstin: orNull(d.gstin),
      incorporation_date: orNull(d.incorporationDate),
      website: orNull(d.website),
      monthly_volume: d.monthlyVolume,
      address_line: d.addressLine,
      city: d.city,
      state: d.state,
      pincode: d.pincode,
      account_holder: d.accountHolder,
      account_number: d.accountNumber,
      ifsc: d.ifsc,
      signatory_name: d.contactName,
      signatory_designation: d.designation,
      signatory_pan: d.signatoryPan,
      signatory_email: d.email,
      signatory_phone: d.phone,
      documents,
    });
    if (error) throw new Error(`insert ${TABLE}: ${error.message}`);
  } catch (err) {
    if (uploaded.length > 0) {
      const { error } = await bucket.remove(uploaded);
      if (error) console.error(`merchant-onboarding: could not clean up orphaned files for ${app.id}`, error);
    }
    throw err;
  }
}
