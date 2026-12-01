import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Mic, ShieldCheck, CheckCircle2, Database } from "lucide-react";
import { Logo } from "@/components/Logo";
import { LangToggle } from "@/components/LangToggle";
import { startDemo } from "@/app/actions";
import { getLang, getShopContext } from "@/lib/shop";
import { demoConfigured, supabaseConfigured } from "@/lib/env";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const lang = await getLang();

  if (supabaseConfigured()) {
    const ctx = await getShopContext();
    if (ctx) redirect("/dashboard");
  }

  const canDemo = demoConfigured();

  return (
    <div className="min-h-dvh bg-ivory">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2.5">
          <Logo size={38} />
          <div className="leading-tight">
            <div className="text-lg font-bold text-forest">{t(lang, "app.name")}</div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-muted">
              {t(lang, "app.subtitle")}
            </div>
          </div>
        </div>
        <LangToggle lang={lang} compact />
      </div>

      <main className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-4 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:pt-10">
        <section>
          <div className="inline-flex items-center gap-2 rounded-full border border-rule bg-card px-3 py-1 text-[11px] font-semibold text-forest">
            <span className="h-1.5 w-1.5 rounded-full bg-saffron" />
            {t(lang, "app.tagline")}
          </div>

          <h1 className="mt-5 text-[2.15rem] font-bold leading-[1.12] tracking-tight text-forest sm:text-[2.9rem]">
            {t(lang, "welcome.pitch1")}
          </h1>

          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-charcoal/75">
            {t(lang, "welcome.pitch3")}
          </p>

          <div className="mt-6 rounded-xl border border-rule bg-card px-4 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              {t(lang, "sales.heard")}
            </div>
            <p className="mt-1 text-[15px] font-medium leading-relaxed text-forest">
              {t(lang, "welcome.pitch2")}
            </p>
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            {canDemo ? (
              <form action={startDemo} className="sm:flex-1">
                <button type="submit" className="btn btn-primary w-full py-3.5 text-[15px] shadow-sm">
                  <Mic size={18} aria-hidden />
                  {t(lang, "welcome.demo")}
                  <ArrowRight size={16} aria-hidden />
                </button>
              </form>
            ) : (
              <button type="button" className="btn btn-primary w-full py-3.5 text-[15px] opacity-60 sm:flex-1" disabled>
                <Mic size={18} aria-hidden />
                {t(lang, "welcome.demo")}
              </button>
            )}
            <Link href="/login" className="btn btn-ghost py-3.5 text-[15px] sm:w-auto">
              {t(lang, "welcome.signin")}
            </Link>
          </div>

          <p className="mt-3 text-xs text-muted">{t(lang, "welcome.demoHint")}</p>

          {!canDemo && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-warn/30 bg-[#FBF3E3] px-3 py-2 text-xs text-[#6b4a12]">
              <Database size={14} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                {supabaseConfigured() ? t(lang, "errors.notConfigured") : t(lang, "errors.noDatabase")}
              </span>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} aria-hidden /> RLS-isolated demo data
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={13} aria-hidden /> {t(lang, "welcome.noAi")}
            </span>
          </div>
        </section>

        <section className="relative">
          <div className="card overflow-hidden">
            <div className="border-b border-rule bg-forest px-5 py-4 text-white">
              <div className="text-[10px] uppercase tracking-[0.16em] text-sage/80">
                {t(lang, "app.name")} · {t(lang, "demo.mode")}
              </div>
              <div className="mt-0.5 text-lg font-semibold">ஸ்ரீ முருகன் கடை</div>
              <div className="text-xs text-sage/80">Sri Murugan Stores · Madurai</div>
            </div>

            <div className="space-y-3 p-5">
              {[
                { n: "1", title: t(lang, "welcome.step1"), desc: t(lang, "welcome.step1d") },
                { n: "2", title: t(lang, "welcome.step2"), desc: t(lang, "welcome.step2d") },
                { n: "3", title: t(lang, "welcome.step3"), desc: t(lang, "welcome.step3d") },
              ].map((step) => (
                <div key={step.n} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage text-xs font-bold text-forest">
                    {step.n}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-charcoal">{step.title}</div>
                    <div className="text-xs leading-relaxed text-muted">{step.desc}</div>
                  </div>
                </div>
              ))}

              <div className="mt-2 rounded-lg bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                {t(lang, "welcome.fictional")}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-rule px-5 py-3 text-[11px] text-muted">
              <span>{t(lang, "welcome.features")}</span>
              <span className="font-semibold text-forest">₹ INR</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule px-5 py-5 text-center text-[11px] text-muted">
        {t(lang, "app.name")} · {t(lang, "app.tagline")} · ₹0 infrastructure
      </footer>
    </div>
  );
}
