import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function PricingPage() {
  return (
    <PublicInfoPage
      badge="Transparent Pricing"
      title="Free 1:1 Connections. ₹5 Group Connect."
      subtitle="Core dating, 1:1 chat, and 1:1 calls are completely free. Pay only when hosting a group call."
      sections={[
        {
          heading: "Free Forever — Core 1:1 Experience",
          body: "Profile creation, 18+ verification, interest-based discovery, mutual matching, 1:1 text & voice notes, moderated images, and consent-based 1:1 voice/video calls cost ₹0.",
        },
        {
          heading: "Group Connect — ₹5 per 30 Minutes (Host Pays)",
          body: "Invite matched users only (max 6 participants total). A live 30-minute countdown timer is displayed to everyone. No subscriptions and zero auto-renewal.",
        },
        {
          heading: "Verified Before Joining",
          body: "Payments are processed via Razorpay and verified by server-side webhook before any Group Connect room opens.",
        },
      ]}
    />
  );
}
