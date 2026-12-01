import Link from "next/link";
import { Logo } from "@/components/Logo";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/shop";

export const dynamic = "force-dynamic";

export default async function NotFound() {
  const lang = await getLang();

  return (
    <div className="min-h-dvh bg-ivory flex flex-col items-center justify-center px-5">
      <Logo size={64} horizontal />
      <h1 className="mt-8 text-2xl font-bold tracking-tight text-forest">
        {t(lang, "errors.generic")}
      </h1>
      <p className="mt-2 text-lg text-charcoal/75">
        Page not found.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 btn btn-primary w-full py-3 text-[15px] shadow-sm"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}
