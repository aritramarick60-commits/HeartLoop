import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function TermsPage() {
  return (
    <PublicInfoPage
      badge="Legal"
      title="Terms of Service"
      subtitle="Effective 2026 • Eligibility, respectful conduct, and Group Connect billing."
      sections={[
        {
          heading: "1. Adults 18+ Eligibility",
          body: "You must be at least 18 years old and complete age verification to access discovery, matching, messaging, or calls on HeartLoop.",
        },
        {
          heading: "2. Community Conduct",
          body: "Harassment, non-consensual content, impersonation, automated scraping, or attempts to bypass blocks result in immediate suspension or permanent ban.",
        },
        {
          heading: "3. Group Connect Payments",
          body: "Group Connect calls cost ₹5 per 30-minute session paid by the host via Razorpay. Sessions do not auto-renew.",
        },
      ]}
    />
  );
}
