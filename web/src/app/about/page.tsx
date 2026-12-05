import { PublicInfoPage } from "@/components/PublicInfoPage";

export default function AboutPage() {
  return (
    <PublicInfoPage
      badge="About HeartLoop"
      title="Love. Connect. Repeat."
      subtitle="HeartLoop was created for adults 18+ who want calmer, safer, and more genuine conversations online."
      sections={[
        {
          heading: "Why HeartLoop Exists",
          body: "Modern dating apps often prioritize endless swiping over real conversation. HeartLoop centers shared interests, verified adulthood, and mutual consent before any chat or call begins.",
        },
        {
          heading: "Built for Privacy & Safety",
          body: "From salted ID hashing to encrypted secrets and one-click account erasure, HeartLoop treats your personal data with respect aligned with India's Digital Personal Data Protection (DPDP) Act.",
        },
        {
          heading: "Web & Mobile Together",
          body: "Whether you connect from our Next.js web app or our React Native Expo mobile app, your verified profile, matches, and conversations stay in sync over one secure API.",
        },
      ]}
    />
  );
}
