"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { setLanguage } from "@/app/actions";
import type { Lang } from "@/lib/i18n";
import { t } from "@/lib/i18n";

export function LangToggle({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const next: Lang = lang === "ta" ? "en" : "ta";

  return (
    <button
      type="button"
      className={`btn btn-ghost ${compact ? "px-2.5 py-1.5 text-xs" : ""}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setLanguage(next);
          router.refresh();
        })
      }
      aria-label="Switch language"
    >
      <Languages size={compact ? 14 : 16} aria-hidden />
      <span>{t(lang, "common.language")}</span>
    </button>
  );
}
