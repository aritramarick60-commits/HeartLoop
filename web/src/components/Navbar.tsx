"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { InfinityHeartLogo } from "@/components/InfinityHeartLogo";
import { useAuth } from "@/context/AuthContext";

const PUBLIC_LINKS = [
  { href: "/about", label: "About" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/safety", label: "Safety" },
  { href: "/faq", label: "FAQ" },
];

const APP_LINKS = [
  { href: "/discover", label: "Discover" },
  { href: "/matches", label: "Matches" },
  { href: "/chat", label: "Chat" },
  { href: "/group-calls", label: "Group Connect" },
  { href: "/notifications", label: "Alerts" },
  { href: "/profile", label: "Profile" },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0B2B]/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <InfinityHeartLogo size={38} animateDraw={false} />
          <div>
            <span className="bg-gradient-to-r from-purple-300 via-pink-400 to-rose-300 bg-clip-text text-lg font-bold tracking-tight text-transparent">
              HeartLoop
            </span>
            <span className="ml-2 hidden rounded-full border border-pink-400/30 bg-pink-500/10 px-2 py-0.5 text-[10px] font-semibold text-pink-300 sm:inline">
              18+
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {(user ? APP_LINKS : PUBLIC_LINKS).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-slate-200 transition hover:text-pink-300"
            >
              {item.label}
            </Link>
          ))}
          {user && ["moderator", "admin", "superadmin"].includes(user.role) && (
            <Link
              href="/admin"
              className="text-sm font-semibold text-pink-300 transition hover:text-pink-200"
            >
              Admin
            </Link>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              {!user.is_adult_verified && (
                <Link
                  href="/verify-age"
                  className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                >
                  Verify 18+
                </Link>
              )}
              <button
                onClick={() => logout()}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full px-4 py-1.5 text-sm font-medium text-slate-200 transition hover:text-white"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.03] hover:shadow-pink-500/45"
              >
                Join 18+
              </Link>
            </>
          )}
        </div>

        <button
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-200 md:hidden"
          aria-label="Toggle Menu"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-[#0B0B2B]/95 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {(user ? APP_LINKS : PUBLIC_LINKS).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="text-sm font-medium text-slate-200"
              >
                {item.label}
              </Link>
            ))}
            {user ? (
              <button
                onClick={() => {
                  logout();
                  setOpen(false);
                }}
                className="mt-2 rounded-full border border-white/15 py-2 text-sm text-slate-200"
              >
                Logout
              </button>
            ) : (
              <div className="mt-2 flex gap-3">
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="flex-1 rounded-full border border-white/15 py-2 text-center text-sm"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="flex-1 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-2 text-center text-sm font-semibold"
                >
                  Join 18+
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
