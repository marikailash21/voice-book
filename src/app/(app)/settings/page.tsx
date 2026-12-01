import Link from "next/link";
import { CheckCircle2, XCircle, ShieldCheck, Database, Sparkles } from "lucide-react";
import { cookies } from "next/headers";
import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { PageHeader, Section } from "@/components/ui";
import { LangToggle } from "@/components/LangToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { exitDemo, signOutAction } from "@/app/actions";
import { geminiConfigured, sarvamConfigured, supabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-[13px] text-charcoal">{label}</span>
      <span className={`chip ${ok ? "chip-ok" : "chip-warn"}`}>
        {ok ? <CheckCircle2 size={11} aria-hidden /> : <XCircle size={11} aria-hidden />}
        {label ? (ok ? "OK" : "—") : ""}
      </span>
    </div>
  );
}

export default async function SettingsPage() {
  const store = await cookies();
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, shop, isDemo } = ctx;
  const theme = store.get("vb_theme")?.value ?? "light";

  return (
    <div>
      <PageHeader title={t(lang, "settings.title")} />

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title={t(lang, "settings.language")}>
          <p className="text-[13px] text-charcoal">{t(lang, "settings.languageHint")}</p>
          <div className="mt-3">
            <LangToggle lang={lang} />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            {t(lang, "sales.voiceLang")}: {lang === "ta" ? "தமிழ் (ta-IN)" : "English (en-IN)"}
          </p>
        </Section>

        <Section title={t(lang, "settings.shop")}>
          <div className="space-y-1 text-[13px]">
            <div className="flex justify-between gap-3">
              <span className="text-muted">{t(lang, "common.name")}</span>
              <span className="text-right font-medium text-charcoal">{shop.name}</span>
            </div>
            {shop.name_ta && (
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t(lang, "products.nameTa")}</span>
                <span className="text-right font-medium text-charcoal">{shop.name_ta}</span>
              </div>
            )}
            {shop.address && (
              <div className="flex justify-between gap-3">
                <span className="text-muted">{t(lang, "settings.shop")}</span>
                <span className="text-right text-charcoal">{shop.address}</span>
              </div>
            )}
          </div>
          {isDemo && (
            <p className="mt-3 rounded-lg bg-[#FBF3E3] px-3 py-2 text-[11px] leading-relaxed text-[#6b4a12]">
              {t(lang, "demo.banner")}
            </p>
          )}
        </Section>

        <Section title={t(lang, "settings.aiStatus")}>
          <Status ok={supabaseConfigured()} label="Supabase" />
          <Status ok={sarvamConfigured()} label="Sarvam (Tamil voice)" />
          <Status ok={geminiConfigured()} label="Gemini (understanding)" />
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            {t(lang, "welcome.noAi")}
          </p>
        </Section>

        <ThemeToggle lang={lang} currentTheme={store.get("vb_theme")?.value ?? "light"} />

        <Section title={t(lang, "settings.about")}>
          <div className="space-y-2 text-[12px] leading-relaxed text-muted">
            <p className="flex items-center gap-1.5">
              <ShieldCheck size={13} aria-hidden /> RLS on every table · server-only secrets
            </p>
            <p className="flex items-center gap-1.5">
              <Database size={13} aria-hidden /> Money stored as integer paise
            </p>
            <p className="flex items-center gap-1.5">
              <Sparkles size={13} aria-hidden /> {t(lang, "sales.draftNote")}
            </p>
            <p>{t(lang, "common.neverProfit")}</p>
          </div>
        </Section>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {isDemo ? (
          <form action={exitDemo}>
            <button type="submit" className="btn btn-ghost text-xs">
              {t(lang, "demo.exit")}
            </button>
          </form>
        ) : (
          <form action={signOutAction}>
            <button type="submit" className="btn btn-ghost text-xs">
              {t(lang, "common.signOut")}
            </button>
          </form>
        )}
        <Link href="/" className="btn btn-ghost text-xs">
          {t(lang, "app.name")}
        </Link>
      </div>
    </div>
  );
}
