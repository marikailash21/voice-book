import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { formatMoney } from "@/lib/money";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[1.45rem] font-bold leading-tight tracking-tight text-forest sm:text-2xl">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-forest/80">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent" | "ok" | "warn" | "danger";
}) {
  const toneClass =
    tone === "accent"
      ? "text-[#8a5a10]"
      : tone === "ok"
        ? "text-ok"
        : tone === "warn"
          ? "text-warn"
          : tone === "danger"
            ? "text-danger"
            : "text-charcoal";

  return (
    <div className="card px-4 py-3.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted">{label}</div>
      <div className={`money mt-1.5 text-[1.3rem] font-bold leading-none ${toneClass}`}>{value}</div>
      {hint && <div className="mt-1.5 text-[11px] leading-snug text-muted">{hint}</div>}
    </div>
  );
}

export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sage/60 text-forest">
        <Inbox size={20} aria-hidden />
      </div>
      <div className="text-sm font-semibold text-charcoal">{title}</div>
      {hint && <div className="max-w-xs text-xs text-muted">{hint}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function Money({ paise, className = "" }: { paise: number; className?: string }) {
  return <span className={`money ${className}`}>{formatMoney(paise)}</span>;
}

export function BarChart({
  data,
  labelFor,
  height = 132,
}: {
  data: { day: string; total_paise: number }[];
  labelFor: (day: string) => string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => Number(d.total_paise) || 0));

  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d) => {
          const value = Number(d.total_paise) || 0;
          const h = Math.max(3, Math.round((value / max) * (height - 18)));
          return (
            <div key={d.day} className="group flex flex-1 flex-col items-center justify-end gap-1">
              <span className="pointer-events-none text-[9px] font-medium text-muted opacity-0 transition-opacity group-hover:opacity-100">
                {formatMoney(value, { compact: true })}
              </span>
              <div
                className="w-full rounded-t-[3px] bg-forest/85 transition-colors group-hover:bg-saffron"
                style={{ height: h }}
                title={`${labelFor(d.day)}: ${formatMoney(value)}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {data.map((d) => (
          <div key={d.day} className="flex-1 truncate text-center text-[9px] text-muted">
            {labelFor(d.day)}
          </div>
        ))}
      </div>
    </div>
  );
}
