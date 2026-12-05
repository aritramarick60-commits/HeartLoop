import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function FaqPage() {
  return (
    <PublicInfoPage
      badge="FAQ"
      title="Frequently Asked Questions"
      subtitle="Quick answers about verification, privacy, calls, and pricing."
      sections={[
        {
          heading: "Why do I have to verify my age beyond typing a birthday?",
          body: "HeartLoop is strictly for adults 18+. Requiring ID + selfie liveness keeps minors off the platform and protects genuine members from impersonation.",
        },
        {
          heading: "Do you store my Aadhaar or PAN number?",
          body: "No. We only store a one-way salted SHA-256 hash of the last 4 characters so raw document numbers never touch our database.",
        },
        {
          heading: "Are 1:1 chats and video calls free?",
          body: "Yes! Mutual matches can text, send voice notes, share moderated images, and make 1:1 voice or video calls for free.",
        },
        {
          heading: "Does Group Connect auto-renew after 30 minutes?",
          body: "Never. Each 30-minute session is a one-time ₹5 host payment verified via Razorpay webhook, with a visible countdown timer.",
        },
      ]}
    />
  );
}
