"use client";

import { Button } from "@/components/ui/Button";
import {
  ACCEPT_ATTR,
  BUSINESS_TYPES,
  INDIAN_STATES,
  INDUSTRIES,
  KYC_DOCUMENTS,
  MAX_TOTAL_BYTES,
  MONTHLY_VOLUMES,
  TEXT_FIELDS,
  normalizeField,
  validateFileMeta,
  validateTextFields,
  type FieldErrors,
} from "@/lib/merchantOnboarding";
import { motion } from "framer-motion";
import { AlertCircle, Building2, CheckCircle2, FileText, Landmark, Loader2, MapPin, Upload, UserRound, X } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

const inputClass =
  "w-full rounded-xl border px-4 py-3 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 bg-transparent";

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-slate-100 pt-8 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="mb-6 flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-light-blue text-primary">{icon}</div>
        <div>
          <h3 className="text-lg font-bold text-foreground">{title}</h3>
          {description && <p className="text-sm text-muted">{description}</p>}
        </div>
      </div>
      {children}
    </fieldset>
  );
}

function SubHeading({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="mt-8 mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
      {icon}
      {children}
    </h4>
  );
}

type FieldProps = {
  name: string;
  label: string;
  error?: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children?: ReactNode;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "children">;

function Field({ name, label, error, required, hint, className = "", children, ...input }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={name} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
        {required ? <span className="text-red-500"> *</span> : <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {children ?? (
        <input
          id={name}
          name={name}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${name}-error` : undefined}
          className={`${inputClass} ${error ? "border-red-400" : "border-slate-200"}`}
          {...input}
        />
      )}
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-xs text-red-500">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function Select({ name, options, error }: { name: string; options: readonly string[]; error?: string }) {
  return (
    <select
      id={name}
      name={name}
      defaultValue=""
      aria-invalid={Boolean(error)}
      className={`${inputClass} ${error ? "border-red-400" : "border-slate-200"}`}
    >
      <option value="" disabled>Select…</option>
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MerchantOnboardingForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const clearError = (name: string) =>
    setErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });

  const pickFile = (key: string, file: File | null) => {
    setFiles((prev) => ({ ...prev, [key]: file }));
    clearError(key);
    clearError("documents");
  };

  const removeFile = (key: string) => {
    const input = formRef.current?.elements.namedItem(key) as HTMLInputElement | null;
    if (input) input.value = "";
    pickFile(key, null);
  };

  const focusFirstError = (errs: FieldErrors) => {
    const first = Object.keys(errs)[0];
    const el = first ? (formRef.current?.elements.namedItem(first) as HTMLElement | null) : null;
    if (!el) return;
    el.closest("div")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if ((el as HTMLInputElement).type !== "file") el.focus({ preventScroll: true });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "submitting") return;
    setFormError(null);
    const form = e.currentTarget;
    const data = new FormData(form);

    const values: Record<string, string> = {};
    for (const f of TEXT_FIELDS) {
      const raw = data.get(f.name);
      values[f.name] = typeof raw === "string" ? normalizeField(f.name, raw) : "";
      data.set(f.name, values[f.name]);
    }
    const errs = validateTextFields(values);
    for (const doc of KYC_DOCUMENTS) {
      const msg = validateFileMeta(doc, files[doc.key] ?? null, Boolean(values.gstin));
      if (msg) errs[doc.key] = msg;
    }
    if (data.get("consent") !== "yes") errs.consent = "Please confirm the declaration";
    const totalBytes = Object.values(files).reduce((sum, f) => sum + (f?.size ?? 0), 0);
    if (totalBytes > MAX_TOTAL_BYTES) errs.documents = "All documents together must be 15 MB or smaller";

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError(errs.documents ?? "Please fix the highlighted fields.");
      focusFirstError(errs);
      return;
    }

    setStatus("submitting");
    try {
      const res = await fetch("/api/merchant-onboarding", { method: "POST", body: data });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.fields) {
          setErrors(body.fields);
          focusFirstError(body.fields);
        }
        setFormError(body.message ?? "Something went wrong. Please try again.");
        setStatus("idle");
        return;
      }
      setReferenceId(body.id);
      setStatus("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setFormError("Network error — please check your connection and try again.");
      setStatus("idle");
    }
  };

  if (status === "done") {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="card-shadow mx-auto max-w-2xl rounded-3xl border border-slate-100 bg-white p-8 text-center md:p-12"
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-50">
          <CheckCircle2 className="h-8 w-8 text-success" />
        </div>
        <h2 className="text-2xl font-bold text-foreground">Application submitted</h2>
        <p className="mt-2 text-muted">
          Thank you! Our onboarding team will verify your documents and get back to you within 2 business days. Please
          keep your reference number for any follow-up.
        </p>
        {referenceId && (
          <p className="mt-6 inline-block rounded-xl bg-light-blue px-4 py-2 font-mono text-sm text-primary">
            Reference: {referenceId}
          </p>
        )}
      </motion.div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="card-shadow space-y-8 rounded-3xl border border-slate-100 bg-white p-6 md:p-10"
    >
      <Section icon={<Building2 className="h-5 w-5" />} title="1. Client details" description="Business details as registered with the government.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="legalName" label="Legal business name" required error={errors.legalName} placeholder="Acme Technologies Pvt Ltd" onChange={() => clearError("legalName")} />
          <Field name="tradeName" label="Brand / trade name" error={errors.tradeName} placeholder="Acme" />
          <Field name="businessType" label="Business type" required error={errors.businessType}>
            <Select name="businessType" options={BUSINESS_TYPES} error={errors.businessType} />
          </Field>
          <Field name="industry" label="Industry" required error={errors.industry}>
            <Select name="industry" options={INDUSTRIES} error={errors.industry} />
          </Field>
          <Field name="businessPan" label="Business PAN" required error={errors.businessPan} maxLength={10} placeholder="ABCDE1234F" onChange={() => clearError("businessPan")} />
          <Field name="gstin" label="GSTIN" error={errors.gstin} maxLength={15} placeholder="29ABCDE1234F1Z5" onChange={() => clearError("gstin")} />
          <Field name="incorporationDate" label="Date of incorporation" type="date" error={errors.incorporationDate} />
          <Field name="website" label="Website" type="url" error={errors.website} placeholder="https://example.com" onChange={() => clearError("website")} />
          <Field name="monthlyVolume" label="Expected monthly escrow volume" required error={errors.monthlyVolume} className="sm:col-span-2">
            <Select name="monthlyVolume" options={MONTHLY_VOLUMES} error={errors.monthlyVolume} />
          </Field>
        </div>

        <SubHeading icon={<MapPin className="h-4 w-4" />}>Registered address</SubHeading>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="addressLine" label="Address" required error={errors.addressLine} placeholder="Building, street, area" className="sm:col-span-2" onChange={() => clearError("addressLine")} />
          <Field name="city" label="City" required error={errors.city} onChange={() => clearError("city")} />
          <Field name="state" label="State / UT" required error={errors.state}>
            <Select name="state" options={INDIAN_STATES} error={errors.state} />
          </Field>
          <Field name="pincode" label="PIN code" required error={errors.pincode} inputMode="numeric" maxLength={6} placeholder="560076" onChange={() => clearError("pincode")} />
        </div>

        <SubHeading icon={<Landmark className="h-4 w-4" />}>Settlement bank account</SubHeading>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="accountHolder" label="Account holder name" required error={errors.accountHolder} hint="Current account in the business's name, used for payouts" className="sm:col-span-2" onChange={() => clearError("accountHolder")} />
          <Field name="accountNumber" label="Account number" required error={errors.accountNumber} inputMode="numeric" autoComplete="off" onChange={() => clearError("accountNumber")} />
          <Field name="ifsc" label="IFSC" required error={errors.ifsc} maxLength={11} placeholder="HDFC0001234" onChange={() => clearError("ifsc")} />
        </div>
      </Section>

      <Section icon={<UserRound className="h-5 w-5" />} title="2. Authorised signatory details" description="The person who will sign escrow agreements on behalf of the business.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="contactName" label="Full name" required error={errors.contactName} autoComplete="name" onChange={() => clearError("contactName")} />
          <Field name="designation" label="Designation" required error={errors.designation} placeholder="Director" onChange={() => clearError("designation")} />
          <Field name="signatoryPan" label="PAN of signatory" required error={errors.signatoryPan} maxLength={10} placeholder="ABCDE1234F" onChange={() => clearError("signatoryPan")} />
          <Field name="email" label="Email" type="email" required error={errors.email} autoComplete="email" placeholder="you@company.com" hint="We'll send a copy of this application here" onChange={() => clearError("email")} />
          <Field name="phone" label="Mobile number" type="tel" required error={errors.phone} autoComplete="tel" placeholder="+91 98765 43210" onChange={() => clearError("phone")} />
        </div>
      </Section>

      <Section icon={<FileText className="h-5 w-5" />} title="3. Documents" description="KYC documents · PDF, JPG or PNG · up to 5 MB each, 15 MB total.">
        <div className="grid gap-4 sm:grid-cols-2">
          {KYC_DOCUMENTS.map((doc) => {
            const file = files[doc.key];
            const error = errors[doc.key];
            return (
              <div key={doc.key}>
                <label
                  htmlFor={doc.key}
                  className={`flex h-full cursor-pointer flex-col rounded-2xl border border-dashed p-4 transition-colors hover:border-primary ${
                    error ? "border-red-400" : file ? "border-primary/50 bg-light-blue/40" : "border-slate-200"
                  }`}
                >
                  <span className="text-sm font-medium text-foreground">
                    {doc.label}
                    {doc.required ? <span className="text-red-500"> *</span> : <span className="font-normal text-muted"> (optional)</span>}
                  </span>
                  <span className="mt-1 text-xs text-muted">{doc.hint}</span>
                  <span className="mt-auto pt-3">
                    {file ? (
                      <span className="flex items-center gap-2 text-sm text-primary">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span className="truncate">{file.name}</span>
                        <span className="shrink-0 text-xs text-muted">{formatSize(file.size)}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${doc.label}`}
                          onClick={(e) => {
                            e.preventDefault();
                            removeFile(doc.key);
                          }}
                          className="ml-auto shrink-0 rounded-full p-1 text-muted hover:bg-slate-100 hover:text-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-primary">
                        <Upload className="h-4 w-4" /> Choose file
                      </span>
                    )}
                  </span>
                </label>
                <input
                  id={doc.key}
                  name={doc.key}
                  type="file"
                  accept={ACCEPT_ATTR}
                  className="sr-only"
                  onChange={(e) => pickFile(doc.key, e.target.files?.[0] ?? null)}
                />
                {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
              </div>
            );
          })}
        </div>
      </Section>

      <div className="border-t border-slate-100 pt-8">
        <label className="flex items-start gap-3 text-sm text-muted">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            onChange={() => clearError("consent")}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
          />
          <span>
            I confirm that the information and documents provided are true and belong to the business named above, and I
            authorise EXCRO to verify them for KYC purposes as described in the{" "}
            <a href="/privacy-policy" target="_blank" className="text-primary hover:underline">Privacy Policy</a>.
          </span>
        </label>
        {errors.consent && <p className="mt-1 text-xs text-red-500">{errors.consent}</p>}
      </div>

      {formError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" /> {formError}
        </div>
      )}

      <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto">
        {status === "submitting" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Submitting…
          </>
        ) : (
          "Submit application"
        )}
      </Button>
    </form>
  );
}
