import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function PrivacyPage() {
  return (
    <PublicInfoPage
      badge="DPDP Act 2023"
      title="Privacy Policy"
      subtitle="Data minimisation, explicit consent, encryption, and your right to erasure."
      sections={[
        {
          heading: "1. What We Collect & Why",
          body: "We collect only the information needed to verify you are 18+, show your dating profile to matched preferences, and keep conversations safe.",
        },
        {
          heading: "2. Encryption & Retention",
          body: "All traffic uses HTTPS/TLS in transit. Sensitive secrets are encrypted at rest, IP addresses are salted hashes, and verification metadata has an automatic 30-day purge deadline.",
        },
        {
          heading: "3. Consent Withdrawal & Erasure",
          body: "You can inspect or withdraw optional consents anytime, or permanently delete and anonymize your account via Account Settings.",
        },
      ]}
    />
  );
}
