import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function HowItWorksPage() {
  return (
    <PublicInfoPage
      badge="How It Works"
      title="Four Calm Steps to Real Connection"
      subtitle="No fake birthdays, no unsolicited DMs, and no surprise auto-renewals."
      sections={[
        {
          heading: "1. Register & Verify 18+",
          body: "Create an account with explicit DPDP consent, then verify you are 18+ using government ID verification and a selfie liveness check. Raw ID numbers are never stored.",
        },
        {
          heading: "2. Customize Your Profile",
          body: "Add up to 6 photos, your bio, interests, age/gender preferences, and privacy settings like hiding your online status or pausing discovery anytime.",
        },
        {
          heading: "3. Discover & Match Mutually",
          body: "Swipe through interest-ranked cards. Only when both people like each other does a match unlock.",
        },
        {
          heading: "4. Chat, Call 1:1, or Host Group Connect",
          body: "Enjoy free 1:1 text, voice notes, moderated images, and unrecorded 1:1 voice/video calls—or invite up to 6 matched friends to Group Connect for ₹5 per 30 minutes.",
        },
      ]}
    />
  );
}
