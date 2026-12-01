"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import {
  LayoutDashboard,
  ReceiptText,
  Mic,
  RotateCcw,
  LogOut,
  Loader2,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { LangToggle } from "@/components/LangToggle";
import { t, type Key, type Lang } from "@/lib/i18n";
import { resetDemo, exitDemo, signOutAction } from "@/app/actions";

type NavItem = { href: string; label: Key; icon: typeof LayoutDashboard };

const PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "nav.dashboard", icon: LayoutDashboard },
  { href: "/sales", label: "nav.sales", icon: ReceiptText },
];

const MOBILE: NavItem[] = [
  { href: "/dashboard", label: "nav.dashboard", icon: LayoutDashboard },
  { href: "/sales", label: "nav.sales", icon: ReceiptText },
];

export function Shell({
  lang,
  shopName,
  isDemo,
  email,
  children,
}: {
  lang: Lang;
  shopName: string;
  isDemo: boolean;
  email: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [resetOpen, setResetOpen] = useState(false);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="min-h-dvh bg-ivory">
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-rule bg-card lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Logo size={34} />
          <div className="leading-tight">
            <div className="text-[15px] font-bold text-forest">{t(lang, "app.name")}</div>
            <div className="text-[10px] uppercase tracking-wider text-muted">
              {t(lang, "app.subtitle")}
            </div>
          </div>
        </div>

        <div className="mx-3 mb-3 rounded-xl bg-sage/50 px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-forest/60">
            {isDemo ? t(lang, "demo.mode") : t(lang, "settings.shop")}
          </div>
          <div className="truncate text-sm font-semibold text-forest">{shopName}</div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
          {PRIMARY.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-forest text-white"
                    : "text-charcoal/80 hover:bg-sage/50 hover:text-forest"
                }`}
              >
                <Icon size={17} aria-hidden />
                {t(lang, item.label)}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-rule p-3">
          <LangToggle lang={lang} compact />
          {isDemo ? (
            <form action={exitDemo}>
              <button type="submit" className="btn btn-ghost w-full justify-start text-xs">
                <LogOut size={14} aria-hidden /> {t(lang, "demo.exit")}
              </button>
            </form>
          ) : (
            <form action={signOutAction}>
              <button type="submit" className="btn btn-ghost w-full justify-start text-xs">
                <LogOut size={14} aria-hidden /> {t(lang, "common.signOut")}
              </button>
            </form>
          )}
          {email && <div className="truncate px-1 text-[10px] text-muted">{email}</div>}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-rule bg-ivory/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <Logo size={28} />
          <span className="text-sm font-bold text-forest">{shopName}</span>
        </div>
        <div className="flex items-center gap-1">
          <LangToggle lang={lang} compact />
          <Link href="/sales" className="btn btn-primary px-3 py-2 text-xs" aria-label={t(lang, "sales.new")}>
            <Mic size={14} aria-hidden />
          </Link>
        </div>
      </header>

      {isDemo && (
        <div className="no-print sticky top-[53px] z-20 flex items-center justify-between gap-3 border-b border-saffron/30 bg-[#FBF3E3] px-4 py-2 text-[11px] font-medium text-[#6b4a12] lg:static lg:top-0 lg:ml-60">
          <span className="truncate">● {t(lang, "demo.banner")}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-saffron/50 px-2 py-1 font-semibold hover:bg-saffron/10"
            >
              <RotateCcw size={12} aria-hidden /> {t(lang, "demo.reset")}
            </button>
            <form action={exitDemo}>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md border border-saffron/50 px-2 py-1 font-semibold hover:bg-saffron/10"
              >
                <LogOut size={12} aria-hidden /> {t(lang, "demo.exit")}
              </button>
            </form>
          </div>
        </div>
      )}

      <main className={`min-h-[calc(100dvh-56px)] px-4 pb-24 pt-5 sm:px-6 lg:ml-60 lg:px-8 lg:pb-10 lg:pt-8`}>
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-rule bg-card/95 backdrop-blur lg:hidden">
        {MOBILE.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${
                active ? "text-forest" : "text-muted"
              }`}
            >
              <Icon size={19} aria-hidden />
              {t(lang, item.label)}
            </Link>
          );
        })}
      </nav>

      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4">
          <div className="card w-full max-w-sm p-5">
            <h2 className="text-base font-semibold text-forest">{t(lang, "demo.reset")}</h2>
            <p className="mt-1.5 text-sm text-muted">{t(lang, "demo.resetConfirm")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)}>
                {t(lang, "common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await resetDemo();
                    setResetOpen(false);
                    window.location.reload();
                  })
                }
              >
                {pending ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                {t(lang, "common.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
