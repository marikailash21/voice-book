import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { PageHeader } from "@/components/ui";
import { AssistantClient } from "@/components/AssistantClient";
import { geminiConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang } = ctx;

  return (
    <div>
      <PageHeader title={t(lang, "assistant.title")} subtitle={t(lang, "assistant.subtitle")} />
      {!geminiConfigured() && (
        <div className="mb-3 rounded-lg border border-warn/30 bg-[#FBF3E3] px-3 py-2 text-xs text-[#6b4a12]">
          {t(lang, "assistant.unavailable")}
        </div>
      )}
      {ctx.isDemo && (
        <p className="mb-3 text-[11px] text-muted">{t(lang, "assistant.demoNote")}</p>
      )}
      <AssistantClient lang={lang} />
    </div>
  );
}
