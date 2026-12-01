"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Loader2, ArrowRight } from "lucide-react";
import { signInAction, signUpAction } from "@/app/actions";
import { t, type Key, type Lang } from "@/lib/i18n";

function errorText(lang: Lang, key: string | null): string | null {
  if (!key) return null;
  const known = key as Key;
  const translated = t(lang, known);
  return translated === known ? t(lang, "errors.generic") : translated;
}

export function SignInForm({ lang }: { lang: Lang }) {
  const [error, action, pending] = useActionState(signInAction, null);

  return (
    <form action={action} className="space-y-3.5">
      <div>
        <label className="label" htmlFor="email">
          {t(lang, "common.email")}
        </label>
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">
          {t(lang, "common.password")}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="input"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
          {errorText(lang, error)}
        </div>
      )}

      <button type="submit" className="btn btn-primary w-full py-3" disabled={pending}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : null}
        {t(lang, "common.signIn")}
        {!pending && <ArrowRight size={15} aria-hidden />}
      </button>

      <p className="pt-1 text-center text-xs text-muted">
        {t(lang, "auth.noAccount")}{" "}
        <Link href="/signup" className="font-semibold text-forest underline underline-offset-2">
          {t(lang, "common.signUp")}
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm({ lang }: { lang: Lang }) {
  const [error, action, pending] = useActionState(signUpAction, null);

  return (
    <form action={action} className="space-y-3.5">
      <div>
        <label className="label" htmlFor="shopName">
          {t(lang, "auth.shopName")}
        </label>
        <input id="shopName" name="shopName" required className="input" placeholder="Sri Murugan Stores" />
      </div>
      <div>
        <label className="label" htmlFor="shopNameTa">
          {t(lang, "auth.shopNameTa")} <span className="normal-case text-muted">({t(lang, "common.optional")})</span>
        </label>
        <input id="shopNameTa" name="shopNameTa" className="input" placeholder="ஸ்ரீ முருகன் கடை" />
      </div>
      <div>
        <label className="label" htmlFor="email">
          {t(lang, "common.email")}
        </label>
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">
          {t(lang, "common.password")}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          className="input"
        />
        <p className="mt-1 text-[11px] text-muted">{t(lang, "auth.passwordHint")}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
          {errorText(lang, error)}
        </div>
      )}

      <button type="submit" className="btn btn-primary w-full py-3" disabled={pending}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : null}
        {t(lang, "common.signUp")}
      </button>

      <p className="pt-1 text-center text-xs text-muted">
        {t(lang, "auth.haveAccount")}{" "}
        <Link href="/login" className="font-semibold text-forest underline underline-offset-2">
          {t(lang, "common.signIn")}
        </Link>
      </p>
    </form>
  );
}
