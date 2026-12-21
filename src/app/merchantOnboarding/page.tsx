import { SiteShell } from "@/components/layout/SiteShell";
import { MerchantOnboardingForm } from "@/components/MerchantOnboardingForm";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Merchant Onboarding",
  description:
    "Onboard your business with EXCRO. Share your business details and KYC documents to start using secure escrow.",
};

export default function MerchantOnboardingPage() {
  return (
    <SiteShell>
      <PageHeader
        title="Merchant Onboarding"
        description="Tell us about your business and upload your KYC documents. Our team verifies applications within 2 business days."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Merchant Onboarding" }]}
        pills={["Bank-grade security", "~10 minutes to complete", "Verified in 2 business days"]}
      />

      <section className="section-padding section-surface">
        <div className="container-max max-w-4xl">
          <MerchantOnboardingForm />
        </div>
      </section>
    </SiteShell>
  );
}
