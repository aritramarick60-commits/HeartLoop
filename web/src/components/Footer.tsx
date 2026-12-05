import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#070720]/70 backdrop-blur-lg">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="text-base font-semibold text-white">HeartLoop</p>
          <p className="text-xs text-slate-300">
            Love. Connect. Repeat. Strictly for adults 18+ • Aligned with India&apos;s DPDP Act.
          </p>
        </div>
        <div className="flex flex-wrap gap-5 text-xs text-slate-300">
          <Link href="/about" className="hover:text-pink-300">About</Link>
          <Link href="/how-it-works" className="hover:text-pink-300">How It Works</Link>
          <Link href="/pricing" className="hover:text-pink-300">Pricing</Link>
          <Link href="/safety" className="hover:text-pink-300">Safety</Link>
          <Link href="/faq" className="hover:text-pink-300">FAQ</Link>
          <Link href="/terms" className="hover:text-pink-300">Terms</Link>
          <Link href="/privacy" className="hover:text-pink-300">Privacy</Link>
        </div>
      </div>
    </footer>
  );
}
