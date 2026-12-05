import { PageTransition, ScrollReveal } from "@/components/MotionPrimitives";

export interface InfoSection {
  heading: string;
  body: string;
}

export function PublicInfoPage({
  badge,
  title,
  subtitle,
  sections,
}: {
  badge: string;
  title: string;
  subtitle: string;
  sections: InfoSection[];
}) {
  return (
    <PageTransition>
      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <span className="glass-pill inline-block rounded-full px-4 py-1 text-xs font-semibold text-pink-300">
          {badge}
        </span>
        <h1 className="mt-4 text-3xl font-bold text-white sm:text-4xl">{title}</h1>
        <p className="mt-3 text-base text-slate-300">{subtitle}</p>

        <div className="mt-10 space-y-5">
          {sections.map((section, idx) => (
            <ScrollReveal key={section.heading} delay={idx * 0.06}>
              <div className="glass-card rounded-3xl p-6 sm:p-7">
                <h2 className="text-lg font-semibold text-white">{section.heading}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{section.body}</p>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </section>
    </PageTransition>
  );
}
