"use client";

import { useState } from "react";
import { setTheme } from "@/app/actions";
import { t, type Lang } from "@/lib/i18n";
import { Section } from "@/components/ui";

interface ThemeToggleProps {
  lang: Lang;
  currentTheme: string;
}

export function ThemeToggle({ lang, currentTheme }: ThemeToggleProps) {
  const tr = (key: string) => t(lang, key as any);
  const [isDark, setIsDark] = useState(currentTheme === "dark");

  async function handleToggle(checked: boolean) {
    setIsDark(checked);
    await setTheme(checked ? "dark" : "light");
  }

  return (
    <Section title={tr("settings.theme")}>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={isDark}
          onChange={(e) => handleToggle(e.target.checked)}
        />
        {tr("settings.darkMode")}
      </label>
      <p className="mt-1 text-[11px] leading-relaxed text-muted">
        {tr("settings.themeHint")}
      </p>
    </Section>
  );
}
