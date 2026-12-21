// Shared rules for the merchant onboarding form, used by both the browser form and the API route
// so the two can't drift apart. The server re-checks everything; the browser checks are only for UX.

export const BUSINESS_TYPES = [
  "Sole Proprietorship",
  "Partnership",
  "LLP",
  "Private Limited Company",
  "Public Limited Company",
  "Trust / Society / NGO",
] as const;

export const INDUSTRIES = [
  "Marketplace / E-commerce",
  "Real Estate",
  "Construction",
  "Freelance / Services platform",
  "B2B Trade",
  "SaaS / Technology",
  "Financial Services",
  "Other",
] as const;

export const MONTHLY_VOLUMES = [
  "Below ₹10 Lakh",
  "₹10 Lakh – ₹1 Cr",
  "₹1 Cr – ₹10 Cr",
  "Above ₹10 Cr",
] as const;

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
  "West Bengal",
] as const;

type TextField = {
  name: string;
  required: boolean;
  pattern?: RegExp;
  patternMessage?: string;
  oneOf?: readonly string[];
  maxLength?: number;
};

export const TEXT_FIELDS: TextField[] = [
  { name: "legalName", required: true, maxLength: 200 },
  { name: "tradeName", required: false, maxLength: 200 },
  { name: "businessType", required: true, oneOf: BUSINESS_TYPES },
  { name: "industry", required: true, oneOf: INDUSTRIES },
  { name: "incorporationDate", required: false, pattern: /^\d{4}-\d{2}-\d{2}$/, patternMessage: "Enter a valid date" },
  { name: "website", required: false, pattern: /^https?:\/\/\S+\.\S+$/i, patternMessage: "Enter a full URL starting with https://", maxLength: 300 },
  { name: "businessPan", required: true, pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/, patternMessage: "PAN should look like ABCDE1234F" },
  { name: "gstin", required: false, pattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, patternMessage: "GSTIN should be 15 characters, e.g. 29ABCDE1234F1Z5" },
  { name: "monthlyVolume", required: true, oneOf: MONTHLY_VOLUMES },

  { name: "addressLine", required: true, maxLength: 300 },
  { name: "city", required: true, maxLength: 100 },
  { name: "state", required: true, oneOf: INDIAN_STATES },
  { name: "pincode", required: true, pattern: /^[1-9][0-9]{5}$/, patternMessage: "PIN code should be 6 digits" },

  { name: "contactName", required: true, maxLength: 150 },
  { name: "designation", required: true, maxLength: 100 },
  { name: "signatoryPan", required: true, pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/, patternMessage: "PAN should look like ABCDE1234F" },
  { name: "email", required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, patternMessage: "Enter a valid email", maxLength: 200 },
  { name: "phone", required: true, pattern: /^(\+91[\s-]?)?[6-9][0-9]{9}$/, patternMessage: "Enter a 10-digit Indian mobile number" },

  { name: "accountHolder", required: true, maxLength: 200 },
  { name: "accountNumber", required: true, pattern: /^[0-9]{9,18}$/, patternMessage: "Account number should be 9–18 digits" },
  { name: "ifsc", required: true, pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/, patternMessage: "IFSC should look like HDFC0001234" },
];

export type KycDocument = {
  key: string;
  label: string;
  hint: string;
  required: boolean;
};

export const KYC_DOCUMENTS: KycDocument[] = [
  { key: "panCard", label: "Business PAN card", hint: "PAN of the business entity (or the proprietor's PAN for sole proprietorships)", required: true },
  { key: "registrationProof", label: "Business registration proof", hint: "Certificate of Incorporation, Partnership Deed, LLP Agreement, Udyam or Shop & Establishment certificate", required: true },
  { key: "gstCertificate", label: "GST registration certificate", hint: "Required if you entered a GSTIN", required: false },
  { key: "addressProof", label: "Business address proof", hint: "Utility bill (last 3 months), rent agreement or property tax receipt", required: true },
  { key: "bankProof", label: "Cancelled cheque or bank statement", hint: "Must show the account holder name, account number and IFSC", required: true },
  { key: "signatoryId", label: "Authorised signatory ID proof", hint: "PAN, Passport or Voter ID. If you use Aadhaar, upload the masked Aadhaar only", required: true },
  { key: "boardResolution", label: "Board resolution / authorisation letter", hint: "Authorising the signatory to open an escrow arrangement (companies, LLPs and partnerships)", required: false },
];

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Applications are emailed with the documents attached. Base64 encoding adds ~33%, so 15 MB of files stays
// under the common 25 MB message limit (Gmail, Outlook/Microsoft 365).
export const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
export const ACCEPTED_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const ACCEPT_ATTR = ".pdf,.jpg,.jpeg,.png";

export type FieldErrors = Record<string, string>;

// Upper-cases the identifiers users often type in lower case, and trims everything.
export function normalizeField(name: string, value: string): string {
  const v = value.trim();
  if (name === "businessPan" || name === "signatoryPan" || name === "gstin" || name === "ifsc") return v.toUpperCase();
  if (name === "accountNumber" || name === "pincode") return v.replace(/\s+/g, "");
  return v;
}

export function validateTextFields(values: Record<string, string>): FieldErrors {
  const errors: FieldErrors = {};
  for (const f of TEXT_FIELDS) {
    const v = values[f.name] ?? "";
    if (!v) {
      if (f.required) errors[f.name] = "This field is required";
      continue;
    }
    if (f.maxLength && v.length > f.maxLength) errors[f.name] = `Keep this under ${f.maxLength} characters`;
    else if (f.oneOf && !f.oneOf.includes(v)) errors[f.name] = "Choose an option from the list";
    else if (f.pattern && !f.pattern.test(v)) errors[f.name] = f.patternMessage ?? "Invalid value";
  }
  return errors;
}

export function validateFileMeta(doc: KycDocument, file: { size: number; type: string } | null, gstinGiven: boolean): string | null {
  const required = doc.required || (doc.key === "gstCertificate" && gstinGiven);
  if (!file || file.size === 0) return required ? "Please upload this document" : null;
  if (file.size > MAX_FILE_BYTES) return "File must be 5 MB or smaller";
  if (!(ACCEPTED_FILE_TYPES as readonly string[]).includes(file.type)) return "Upload a PDF, JPG or PNG";
  return null;
}
