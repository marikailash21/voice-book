"use client";

import { useEffect } from "react";
import { X, Info, Mic } from "lucide-react";
import type { Lang } from "@/lib/i18n";

const CONTENT = {
  en: {
    title: "How to place an order",
    intro:
      "Use only products available in your shop inventory. Speak naturally in Tamil, English or Tanglish. Mention the product name and the quantity you need. You do not need to follow a fixed sentence format.",
    samplesTitle: "Sample products",
    samples: [
      "Ponni Rice (Ponni Arisi) — 1 kg",
      "Wheat / Atta (Gothumai Maavu) — 500 g",
      "Black Pepper (Milagu) — 100 g",
      "Butter (Vennai) — 100 g",
      "Coconut Oil (Thengai Ennai) — 200 ml",
      "Sunflower Oil (Samayal Ennai) — 1 L",
      "Coffee Powder (Kaapi Thool) — 200 g",
      "Eggs (Muttai) — 10 pieces",
      "Bananas (Vaalapalam) — 1 dozen",
      "Biscuits — 2 packets",
    ],
    exampleTitle: "Example spoken order",
    example:
      "One kilo Ponni rice, half kilo wheat flour, hundred grams black pepper, hundred grams butter, two hundred ml coconut oil, one litre sunflower oil, two hundred grams coffee powder, ten eggs, one dozen bananas and two packets of biscuits.",
    exampleHint: "You can say this naturally in Tamil, English or Tanglish.",
    notice:
      "Please order only products available in your shop inventory. If a product is unavailable, the application will inform you.",
    close: "Close",
  },
  ta: {
    title: "ஆர்டர் செய்வது எப்படி",
    intro:
      "உங்கள் கடை இருப்பில் உள்ள பொருட்களை மட்டும் பயன்படுத்துங்கள். தமிழ், ஆங்கிலம் அல்லது தமிழ்-ஆங்கிலக் கலப்பில் இயல்பாகப் பேசுங்கள். பொருளின் பெயரையும் தேவையான அளவையும் சொல்லுங்கள். குறிப்பிட்ட வாக்கிய வடிவம் தேவையில்லை.",
    samplesTitle: "மாதிரி பொருட்கள்",
    samples: [
      "பொன்னி அரிசி (Ponni Arisi) — 1 கிலோ",
      "கோதுமை மாவு (Gothumai Maavu) — 500 கிராம்",
      "மிளகு (Milagu) — 100 கிராம்",
      "வெண்ணெய் (Vennai) — 100 கிராம்",
      "தேங்காய் எண்ணெய் (Thengai Ennai) — 200 மில்லி",
      "சமையல் எண்ணெய் (Samayal Ennai) — 1 லிட்டர்",
      "காபி தூள் (Kaapi Thool) — 200 கிராம்",
      "முட்டை (Muttai) — 10 பீஸ்",
      "வாழைப்பழம் (Vaalapalam) — 1 டஜன்",
      "பிஸ்கட் (Biscuits) — 2 பாக்கெட்",
    ],
    exampleTitle: "மாதிரி பேச்சு ஆர்டர்",
    example:
      "ஒரு கிலோ பொன்னி அரிசி, அரை கிலோ கோதுமை மாவு, நூறு கிராம் மிளகு, நூறு கிராம் வெண்ணெய், இருநூறு மில்லி தேங்காய் எண்ணெய், ஒரு லிட்டர் சமையல் எண்ணெய், இருநூறு கிராம் காபி தூள், பத்து முட்டை, ஒரு டஜன் வாழைப்பழம், இரண்டு பாக்கெட் பிஸ்கட்.",
    exampleHint: "இதை தமிழ், ஆங்கிலம் அல்லது கலப்பு மொழியில் இயல்பாகச் சொல்லலாம்.",
    notice:
      "உங்கள் கடை இருப்பில் உள்ள பொருட்களை மட்டும் ஆர்டர் செய்யுங்கள். ஏதேனும் பொருள் இல்லை என்றால், செயலி உங்களுக்குத் தெரிவிக்கும்.",
    close: "மூடு",
  },
} as const;

export function UserGuideModal({
  open,
  lang,
  onClose,
}: {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const copy = CONTENT[lang === "ta" ? "ta" : "en"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-guide-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="card max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sage text-forest">
              <Info size={16} aria-hidden />
            </span>
            <h2 id="user-guide-title" className="text-base font-bold text-forest">
              {copy.title}
            </h2>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-muted hover:bg-ivory hover:text-charcoal"
            onClick={onClose}
            aria-label={copy.close}
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-charcoal">{copy.intro}</p>

        <h3 className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
          {copy.samplesTitle}
        </h3>
        <ol className="mt-2 grid gap-1.5">
          {copy.samples.map((sample, index) => (
            <li key={sample} className="flex gap-2 text-[13px] text-charcoal">
              <span className="w-4 shrink-0 text-right text-muted">{index + 1}.</span>
              <span>{sample}</span>
            </li>
          ))}
        </ol>

        <h3 className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">
          {copy.exampleTitle}
        </h3>
        <div className="mt-2 rounded-xl border border-rule bg-ivory p-3">
          <p className="flex gap-2 text-[13px] leading-relaxed text-charcoal">
            <Mic size={15} className="mt-0.5 shrink-0 text-forest" aria-hidden />
            <span>“{copy.example}”</span>
          </p>
        </div>
        <p className="mt-2 text-[12px] text-muted">{copy.exampleHint}</p>

        <p className="mt-4 rounded-xl border border-saffron/40 bg-[#FBF3E3] px-3 py-2 text-[12px] leading-relaxed text-[#6b4a12]">
          {copy.notice}
        </p>

        <button type="button" className="btn btn-primary mt-4 w-full" onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  );
}
