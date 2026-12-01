import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { normalizeLang } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoiceBook — Your Business. Your Voice. Your Books.",
  description:
    "Voice-first bookkeeping for Indian shops. Speak in Tamil or English, review, confirm, save.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml", sizes: "16x16" }],
    apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
    other: [
      { rel: "android-chrome", url: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { rel: "android-chrome", url: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#087F70",
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const lang = normalizeLang(store.get("vb_lang")?.value);
  const theme = store.get("vb_theme")?.value;

  return (
    <html lang={lang === "ta" ? "ta-IN" : "en-IN"} className={theme === "dark" ? "dark" : ""} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
