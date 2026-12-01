import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { LangToggle } from "@/components/LangToggle";
import { SignInForm } from "@/components/AuthForms";
import { getLang, getShopContext } from "@/lib/shop";
import { supabaseConfigured } from "@/lib/env";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const lang = await getLang();
  if (supabaseConfigured()) {
    const ctx = await getShopContext();
    if (ctx) redirect("/dashboard");
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={34} />
          <span className="text-base font-bold text-forest">{t(lang, "app.name")}</span>
        </Link>
        <LangToggle lang={lang} compact />
      </div>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight text-forest">{t(lang, "auth.signInTitle")}</h1>
          <p className="mt-1 text-sm text-muted">{t(lang, "app.tagline")}</p>

          <div className="card mt-5 p-5">
            <SignInForm lang={lang} />
          </div>

          <div className="mt-4 rounded-xl border border-rule bg-card px-4 py-3 text-center">
            <p className="text-xs text-muted">{t(lang, "auth.demoInstead")}</p>
            <Link href="/" className="btn btn-ghost mt-2 w-full text-xs">
              {t(lang, "welcome.demo")}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
