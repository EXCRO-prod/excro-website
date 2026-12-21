// Server-only: emails merchant onboarding applications.
//   1. The onboarding team gets every detail plus the KYC documents as attachments.
//   2. The applicant gets a copy of what they submitted (no documents, bank account masked).
//
// Configure with env vars (works with any SMTP provider: Microsoft 365, Google Workspace, Azure Communication
// Services, Amazon SES, Zoho...):
//   SMTP_HOST, SMTP_PORT (587 default; 465 = implicit TLS), SMTP_USER, SMTP_PASS,
//   SMTP_FROM                        e.g. "EXCRO Onboarding <onboarding@excro.in>"
//   MERCHANT_ONBOARDING_EMAIL_TO     comma-separated team inbox(es) that receive applications
import nodemailer from "nodemailer";

export type EmailAttachment = { key: string; filename: string; content: Buffer; contentType: string; label: string };

export type Application = {
  id: string;
  submittedAt: string;
  details: Record<string, string>;
  attachments: EmailAttachment[];
};

const SECTIONS: { title: string; fields: [name: string, label: string][] }[] = [
  {
    title: "1. Client details",
    fields: [
      ["legalName", "Legal business name"],
      ["tradeName", "Brand / trade name"],
      ["businessType", "Business type"],
      ["industry", "Industry"],
      ["businessPan", "Business PAN"],
      ["gstin", "GSTIN"],
      ["incorporationDate", "Date of incorporation"],
      ["website", "Website"],
      ["monthlyVolume", "Expected monthly volume"],
      ["addressLine", "Registered address"],
      ["city", "City"],
      ["state", "State / UT"],
      ["pincode", "PIN code"],
      ["accountHolder", "Account holder name"],
      ["accountNumber", "Account number"],
      ["ifsc", "IFSC"],
    ],
  },
  {
    title: "2. Authorised signatory details",
    fields: [
      ["contactName", "Full name"],
      ["designation", "Designation"],
      ["signatoryPan", "PAN"],
      ["email", "Email"],
      ["phone", "Mobile"],
    ],
  },
];

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM && process.env.MERCHANT_ONBOARDING_EMAIL_TO);
}

function transport() {
  const port = Number(process.env.SMTP_PORT ?? 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Strips CR/LF so user input can't inject extra mail headers via the subject line.
function oneLine(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}

function maskAccount(n: string): string {
  return n.length <= 4 ? n : "•".repeat(n.length - 4) + n.slice(-4);
}

function renderHtml(app: Application, opts: { forApplicant: boolean }): string {
  const value = (name: string) => {
    const v = app.details[name] ?? "";
    if (!v) return '<span style="color:#94a3b8">—</span>';
    return esc(opts.forApplicant && name === "accountNumber" ? maskAccount(v) : v);
  };
  const row = (label: string, html: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#64748b;vertical-align:top;white-space:nowrap">${esc(label)}</td><td style="padding:6px 0;color:#0f172a">${html}</td></tr>`;
  const heading = (t: string) => `<h3 style="margin:24px 0 8px;font-size:15px;color:#1d4ed8">${esc(t)}</h3>`;

  const sections = SECTIONS.map(
    (s) => heading(s.title) + `<table style="border-collapse:collapse;font-size:14px">${s.fields.map(([n, l]) => row(l, value(n))).join("")}</table>`,
  ).join("");

  const docs =
    heading("3. Documents") +
    `<table style="border-collapse:collapse;font-size:14px">${app.attachments
      .map((a) => row(a.label, esc(opts.forApplicant ? "Received" : a.filename)))
      .join("")}</table>`;

  const intro = opts.forApplicant
    ? `<p>Hi ${esc(app.details.contactName ?? "")},</p><p>Thank you for applying to onboard <b>${esc(app.details.legalName ?? "")}</b> with EXCRO. Our team will verify your documents and get back to you within 2 business days. A copy of your application is below.</p>`
    : `<p>A new merchant onboarding application has been submitted. KYC documents are attached.</p>`;

  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:640px;color:#0f172a">
<h2 style="margin:0 0 4px">Merchant onboarding application</h2>
<p style="margin:0;color:#64748b;font-size:13px">Reference <b>${esc(app.id)}</b> · ${esc(new Date(app.submittedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))} IST</p>
${intro}${sections}${docs}
${opts.forApplicant ? `<p style="margin-top:24px;color:#64748b;font-size:13px">If you didn't submit this application, please reply to this email.</p>` : ""}
</div>`;
}

function renderText(app: Application, opts: { forApplicant: boolean }): string {
  const lines = [`Merchant onboarding application ${app.id}`, `Submitted: ${app.submittedAt}`, ""];
  for (const s of SECTIONS) {
    lines.push(s.title);
    for (const [n, l] of s.fields) {
      const v = app.details[n] ?? "";
      lines.push(`  ${l}: ${v ? (opts.forApplicant && n === "accountNumber" ? maskAccount(v) : v) : "-"}`);
    }
    lines.push("");
  }
  lines.push("3. Documents");
  for (const a of app.attachments) lines.push(`  ${a.label}: ${opts.forApplicant ? "Received" : a.filename}`);
  return lines.join("\n");
}

/** Sends the application to the onboarding team. Throws if it fails — the caller must not report success. */
export async function sendToTeam(app: Application): Promise<void> {
  const name = oneLine(app.details.legalName ?? "");
  await transport().sendMail({
    from: process.env.SMTP_FROM,
    to: process.env.MERCHANT_ONBOARDING_EMAIL_TO,
    replyTo: oneLine(app.details.email ?? "") || undefined,
    subject: `Merchant onboarding: ${name} (${app.id})`,
    html: renderHtml(app, { forApplicant: false }),
    text: renderText(app, { forApplicant: false }),
    attachments: app.attachments.map(({ filename, content, contentType }) => ({ filename, content, contentType })),
  });
}

/** Sends the applicant a copy of their submission (no documents). */
export async function sendCopyToApplicant(app: Application): Promise<void> {
  await transport().sendMail({
    from: process.env.SMTP_FROM,
    to: oneLine(app.details.email ?? ""),
    subject: `We've received your EXCRO merchant application (${app.id})`,
    html: renderHtml(app, { forApplicant: true }),
    text: renderText(app, { forApplicant: true }),
  });
}
