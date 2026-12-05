import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function SafetyPage() {
  return (
    <PublicInfoPage
      badge="Safety & DPDP Compliance"
      title="Adults 18+ Only. Protected at Every Layer."
      subtitle="Safety isn't an afterthought—it's enforced in our database constraints, API permissions, and moderation tools."
      sections={[
        {
          heading: "18+ Verification Beyond a Birthday",
          body: "Typing a birthday is never enough. HeartLoop validates document DOB consistency, hashes only the last 4 characters for deduplication, and checks selfie liveness.",
        },
        {
          heading: "Consent & Zero Call Recording",
          body: "Both 1:1 voice/video calls and group calls require explicit participant consent and are never recorded by HeartLoop.",
        },
        {
          heading: "Instant Block & Report",
          body: "Blocking someone immediately prevents them from discovering, messaging, or calling you. Reports go to MFA-protected moderators with full audit trails.",
        },
        {
          heading: "DPDP Act Data Minimisation & Erasure",
          body: "We collect only minimal data, encrypt sensitive fields at rest, hash IPs, and let you permanently erase and anonymize your account anytime.",
        },
      ]}
    />
  );
}
