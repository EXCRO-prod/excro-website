// Receives merchant onboarding applications (client details, authorised signatory, KYC documents) from
// /merchantOnboarding. Everything is re-validated here; browser checks are only for UX.
//
// Delivery:
//   1. Saved to Supabase (table + private Storage bucket); see src/lib/merchantOnboardingStore.ts. This is the
//      record of truth: if it fails, the applicant is told to retry.
//   2. Optionally emailed (team gets documents attached, applicant gets a copy) if SMTP is configured;
//      see src/lib/merchantOnboardingEmail.ts. Email failures are logged but don't fail the submission.
// If Supabase isn't configured: in development the application is written to .data/merchant-onboarding (gitignored)
// so the form can be tested; in production the request fails loudly rather than silently dropping applications.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  KYC_DOCUMENTS,
  MAX_TOTAL_BYTES,
  TEXT_FIELDS,
  normalizeField,
  validateFileMeta,
  validateTextFields,
  type FieldErrors,
} from "@/lib/merchantOnboarding";
import { isEmailConfigured, sendCopyToApplicant, sendToTeam, type Application, type EmailAttachment } from "@/lib/merchantOnboardingEmail";
import { isSupabaseConfigured, saveApplication } from "@/lib/merchantOnboardingStore";

const DEV_STORAGE_DIR = process.env.MERCHANT_ONBOARDING_DIR ?? path.join(process.cwd(), ".data", "merchant-onboarding");

// Checks the file's leading bytes so a renamed executable can't pass as a PDF/JPG/PNG.
function sniffType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return { mime: "application/pdf", ext: "pdf" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png", ext: "png" };
  return null;
}

async function saveLocally(app: Application) {
  const dir = path.join(DEV_STORAGE_DIR, app.id);
  await mkdir(dir, { recursive: true });
  for (const a of app.attachments) await writeFile(path.join(dir, a.filename), a.content);
  const record = { ...app, attachments: app.attachments.map(({ filename, contentType, label }) => ({ filename, contentType, label })) };
  await writeFile(path.join(dir, "application.json"), JSON.stringify(record, null, 2));
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "invalid_request", message: "Could not read the submitted form." }, { status: 400 });
  }

  const values: Record<string, string> = {};
  for (const f of TEXT_FIELDS) {
    const raw = form.get(f.name);
    values[f.name] = typeof raw === "string" ? normalizeField(f.name, raw) : "";
  }
  const errors: FieldErrors = validateTextFields(values);

  if (form.get("consent") !== "yes") errors.consent = "Please confirm the declaration";

  const id = `MOB-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const attachments: EmailAttachment[] = [];
  let totalBytes = 0;
  for (const doc of KYC_DOCUMENTS) {
    const entry = form.get(doc.key);
    const file = entry instanceof File && entry.size > 0 ? entry : null;
    const metaError = validateFileMeta(doc, file, Boolean(values.gstin));
    if (metaError) {
      errors[doc.key] = metaError;
      continue;
    }
    if (!file) continue;
    totalBytes += file.size;
    const content = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffType(content);
    if (!sniffed) {
      errors[doc.key] = "This file doesn't look like a valid PDF, JPG or PNG";
      continue;
    }
    // Server-chosen name: never trust the uploaded filename.
    attachments.push({ key: doc.key, filename: `${id}-${doc.key}.${sniffed.ext}`, content, contentType: sniffed.mime, label: doc.label });
  }
  if (totalBytes > MAX_TOTAL_BYTES) errors.documents = "All documents together must be 15 MB or smaller";

  if (Object.keys(errors).length > 0) {
    return Response.json({ error: "validation_failed", message: errors.documents ?? "Please fix the highlighted fields.", fields: errors }, { status: 422 });
  }

  const app: Application = { id, submittedAt: new Date().toISOString(), details: values, attachments };

  if (isSupabaseConfigured()) {
    try {
      await saveApplication(app);
    } catch (err) {
      console.error(`merchant-onboarding: failed to save application ${id} to Supabase`, err);
      return Response.json({ error: "storage_failed", message: "We couldn't submit your application. Please try again shortly." }, { status: 502 });
    }
  } else if (process.env.NODE_ENV === "production") {
    console.error(`merchant-onboarding: Supabase is not configured; application ${id} was NOT saved`);
    return Response.json({ error: "not_configured", message: "Onboarding is temporarily unavailable. Please email us instead." }, { status: 503 });
  } else {
    await saveLocally(app);
    console.warn(`merchant-onboarding: Supabase not configured, saved ${id} to ${DEV_STORAGE_DIR}`);
  }

  // The application is safely stored; email is a notification on top, so its failures don't fail the request.
  if (isEmailConfigured()) {
    await sendToTeam(app).catch((err) => console.error(`merchant-onboarding: ${id} saved, but emailing the team failed`, err));
    await sendCopyToApplicant(app).catch((err) => console.error(`merchant-onboarding: ${id} saved, but the applicant's copy failed`, err));
  }

  return Response.json({ id }, { status: 201 });
}
