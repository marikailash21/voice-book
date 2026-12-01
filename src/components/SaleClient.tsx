"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Mic,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  Keyboard,
  Volume2,
  Pause,
  Play,
  Square,
  Check,
  X,
  StopCircle,
  RotateCcw,
  Info,
} from "lucide-react";
import { saveSale } from "@/app/actions";
import { buildBillNarration, splitNarration } from "@/lib/narration";
import { UserGuideModal } from "@/components/UserGuideModal";
import { parseUtterance } from "@/lib/ai/extract";
import { getProductPricing } from "@/lib/ai/inventory";
import { formatMoney, formatQty, formatUnitRate } from "@/lib/money";
import { t, type Key, type Lang } from "@/lib/i18n";
import type { Customer, DraftItem, Product } from "@/lib/types";

// ---------------------------------------------------------------------------
// Client-side draft persistence (survives page reloads)
// ---------------------------------------------------------------------------

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp("(?:^|; )" + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, "\\$1") + "=([^;]*)")
  );
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string, days: number): void {
  if (typeof document === "undefined") return;
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function deleteCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
}

const DRAFT_STORAGE_KEY = "vb_sale_draft_v2";

type SavedDraft = {
  items: DraftItem[];
  payment?: "cash";
  customerName: string;
  note: string;
  transcript: string;
};

function saveDraftToStorage(items: DraftItem[], payment: string, customerName: string, note: string, transcript: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ items, payment, customerName, note, transcript }));
  } catch {
    // Browser storage may be unavailable.
  }
}

function loadDraftFromStorage(): SavedDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function clearDraftFromStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    // Older builds kept an in-progress order here. It is never written any
    // more, so any value is stale and must not resurface in the next sale.
    window.sessionStorage.removeItem("vb_sale_draft");
  } catch {
    // ignore
  }
}

export function SaleClient({ products, customers, lang, shopName }: {
  products: Product[];
  customers: Customer[];
  lang: Lang;
  shopName: string;
}) {
  const tr = (key: Key) => t(lang, key as any);
  const router = useRouter();
  const [pending, start] = useTransition();

  // Draft state
  const [items, setItems] = useState<DraftItem[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");
  const [transcript, setTranscript] = useState("");
  const payment = "cash" as const;
  const [typedRequest, setTypedRequest] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    total: number;
    id: string;
    createdAt: string;
    /** Snapshot of the completed sale so the receipt survives the form reset. */
    items: DraftItem[];
    customerName: string;
  } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechPaused, setSpeechPaused] = useState(false);
  const [speechReady, setSpeechReady] = useState(false);
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "transcribing" | "answering" | "completed" | "error">("idle");
  const [saving, setSaving] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(25);
  const [speakLanguage, setSpeakLanguage] = useState<"en" | "ta">(lang === "ta" ? "ta" : "en");
  const [guideOpen, setGuideOpen] = useState(false);
  const [pipeline, setPipeline] = useState<"idle" | "transcribing" | "matching" | "done">("idle");
  const [extractEngine, setExtractEngine] = useState<"live" | "rule" | "simulated" | "local" | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechAbortRef = useRef<AbortController | null>(null);
  const speakingRef = useRef(false);
  const stopReadAloudRef = useRef<() => void>(() => {});
  /**
   * Bumped whenever the sale draft is reset (successful save, cancel, new sale).
   * Late transcription/extraction results captured under an older epoch are
   * dropped so a finished order can never leak into the next sale.
   */
  const transcriptEpochRef = useRef(0);

  // Product lookup by id
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  function productSellingPrice(product: Product): number {
    return getProductPricing(product)?.pricePerSellingUnitPaise ?? product.price_paise;
  }

  // Idempotency key for this draft (stable across retries)
  const idemRef = useRef<string>(crypto.randomUUID());
  const saleSourceRef = useRef<"voice" | "manual">("manual");

  // ---------------------------------------------------------------------------
  // Computed totals — catalogue rate is authoritative
  // ---------------------------------------------------------------------------

  const activeItems = useMemo(() => items.filter((it) => !it.cancelled), [items]);

  const lineItems = useMemo(() => {
    return activeItems.map((it) => {
      const product = productById.get(it.product_id ?? "");
      const unitPricePaise = product ? productSellingPrice(product) : it.unit_price_paise;
      const lineTotalPaise = Math.round(it.qty * unitPricePaise);
      return { ...it, unit_price_paise: unitPricePaise, line_total_paise: lineTotalPaise };
    });
  }, [activeItems, productById]);

  const total = useMemo(() => {
    return lineItems.reduce((sum, it) => sum + it.line_total_paise, 0);
  }, [lineItems]);

  // ---------------------------------------------------------------------------
  // Draft persistence (auto-save across routes and browser tabs)
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const draft = loadDraftFromStorage();
    if (draft) {
      setItems(draft.items ?? []);
      setCustomerName(draft.customerName ?? "");
      setNote(draft.note ?? "");
      setTranscript(draft.transcript ?? "");
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    saveDraftToStorage(items, payment, customerName, note, transcript);
  }, [draftReady, items, payment, customerName, note, transcript]);

  useEffect(() => {
    function syncDraft(event: StorageEvent) {
      if (event.key !== DRAFT_STORAGE_KEY) return;
      if (!event.newValue) {
        setItems([]);
        setCustomerName("");
        setNote("");
        setTranscript("");
        return;
      }
      try {
        const draft = JSON.parse(event.newValue) as SavedDraft;
        setItems(draft.items ?? []);
        setCustomerName(draft.customerName ?? "");
        setNote(draft.note ?? "");
        setTranscript(draft.transcript ?? "");
      } catch { /* Ignore malformed drafts from another tab. */ }
    }
    window.addEventListener("storage", syncDraft);
    return () => window.removeEventListener("storage", syncDraft);
  }, []);

  // ---------------------------------------------------------------------------
  // Item management
  // ---------------------------------------------------------------------------

  function addItem(product: Product, qty: number, unit: string) {
    if (!Number.isFinite(qty) || qty <= 0) return;
    // Use catalogue rate (rupees per selling unit) — never DB price_paise.
    // Keep exact decimals (fractional paise preserved) — round only at line total.
      const unitPricePaise = productSellingPrice(product);
    setItems((prev) => [
      ...prev,
      {
        product_id: product.id,
        name: product.name,
        name_ta: product.name_ta,
        qty,
        unit,
        unit_price_paise: unitPricePaise,
        spoken: "",
        clarificationNeeded: false,
        confidence: "high",
        matchedVia: "exact",
      },
    ]);
    setError(null);
  }

  function updateItemQty(index: number, qty: number) {
    if (!Number.isFinite(qty) || qty <= 0) {
      setItems((prev) => prev.filter((_, i) => i !== index));
      return;
    }
    setItems((prev) =>
      prev.map((it, i) => (i === index ? { ...it, qty } : it))
    );
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  function changeItemProduct(index: number, productId: string) {
    const product = productById.get(productId);
    if (!product) return;
    setItems((prev) => prev.map((item, i) => i === index ? {
      ...item,
      product_id: product.id,
      name: product.name,
      name_ta: product.name_ta,
      unit: product.unit,
      unit_price_paise: productSellingPrice(product),
      clarificationNeeded: false,
    } : item));
    setError(null);
  }

  // ---------------------------------------------------------------------------
  // Voice input
  // ---------------------------------------------------------------------------

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function resetVoice() {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    recorderRef.current?.stop();
    recorderRef.current = null;
    setVoiceState("idle");
    setSecondsLeft(25);
  }

  async function startVoiceAsk() {
    if (voiceState === "listening" || voiceState === "transcribing" || voiceState === "answering") return;

    setSecondsLeft(25);
    setPipeline("idle");
    setExtractEngine(null);

    try {
      setVoiceState("listening");
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const mime =
        MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        const epoch = transcriptEpochRef.current;
        stream.getTracks().forEach((track) => track.stop());
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }

        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 1200) {
          if (epoch !== transcriptEpochRef.current) return;
          setVoiceState("error");
          setPipeline("idle");
          setError("I did not hear enough audio. Tap the microphone and speak a little longer.");
          setTimeout(() => setVoiceState("idle"), 2000);
          return;
        }

        // Convert WebM to WAV for Sarvam
        let audioToSend: Blob = blob;
        try {
          const { webmToWav } = await import("@/lib/ai/wav-converter");
          const wavBlob = await webmToWav(blob);
          audioToSend = wavBlob;
        } catch {
          // WAV conversion failed - try raw WebM as fallback
        }

        setVoiceState("transcribing");
        setPipeline("transcribing");
        try {
          const form = new FormData();
          form.append("audio", audioToSend, "voice.wav");
          form.append("lang", lang === "ta" ? "ta-IN" : "en-IN");
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
          const json = await res.json();
          if (epoch !== transcriptEpochRef.current) return;
          if (!res.ok || !json.ok) {
            setVoiceState("error");
            setPipeline("idle");
            setError(json.code === "not_configured"
              ? "Speech recognition is not configured. You can type the order instead."
              : json.code === "quota"
                ? "Speech recognition has reached its daily limit. You can type the order instead."
                : "I could not transcribe that recording. Please try again or type the order.");
            setTimeout(() => setVoiceState("idle"), 2000);
            return;
          }
          const transcriptText = json.transcript || "";
          setTranscript((prev) => (prev ? `${prev}. ${transcriptText}` : transcriptText));
          await applyTranscript(transcriptText, "voice", epoch);
        } catch {
          if (epoch !== transcriptEpochRef.current) return;
          setVoiceState("error");
          setPipeline("idle");
          setError("Speech recognition failed. Please try again or type the order.");
          setTimeout(() => setVoiceState("idle"), 2000);
        }
      };

      recorder.start();

      // 25-second countdown timer
      recordingTimerRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          const next = prev - 1;
          if (next <= 0) {
            recorder.stop();
            return 0;
          }
          return next;
        });
      }, 1000);
    } catch {
      setVoiceState("error");
      setPipeline("idle");
      setError("Microphone access was blocked or is unavailable. Allow microphone access and try again.");
      setTimeout(() => setVoiceState("idle"), 2000);
    }
  }

  async function applyTranscript(
    transcriptText: string,
    source: "voice" | "manual" = "voice",
    epoch: number = transcriptEpochRef.current,
  ) {
    if (!transcriptText.trim()) {
      setVoiceState("error");
      setTimeout(() => setVoiceState("idle"), 2000);
      return;
    }

    setVoiceState("answering");
    setPipeline("matching");
    saleSourceRef.current = source;
    try {
      let result: ReturnType<typeof parseUtterance>;
      let usedEngine: "live" | "rule" | "simulated" | "local" = "local";
      try {
        const response = await fetch("/api/voice/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: transcriptText }),
        });
        const payload = await response.json();
        if (epoch !== transcriptEpochRef.current) return;
        if (response.ok && payload.ok && payload.draft) {
          result = payload.draft;
          usedEngine = payload.engine ?? "rule";
        } else {
          result = parseUtterance(transcriptText, products, customers);
        }
      } catch {
        result = parseUtterance(transcriptText, products, customers);
      }
      if (epoch !== transcriptEpochRef.current) return;
      setExtractEngine(usedEngine);
      const { items: extractedItems, unmatchedSegments } = result;
      const spokenCustomer = customers.find(customer => customer.id === result.customer_id);
      if (spokenCustomer) setCustomerName(spokenCustomer.name);

      if (extractedItems.length === 0) {
        setError(unmatchedSegments.length > 0 ? `${tr("sales.unknownProduct")}: ${unmatchedSegments.join(", ")}` : tr("sales.noItemsRecognized"));
        setVoiceState("error");
        setPipeline("idle");
        setTimeout(() => setVoiceState("idle"), 2000);
        return;
      }

      // Add extracted items using server-side catalogue prices
      const newItems: DraftItem[] = extractedItems.map((it) => {
        const product = productById.get(it.product_id ?? "");
        const unitPricePaise = product ? productSellingPrice(product) : it.unit_price_paise;
        return {
          ...it,
          product_id: it.product_id,
          name: product ? product.name : it.name,
          name_ta: product ? product.name_ta : it.name_ta,
          unit_price_paise: unitPricePaise,
          spoken: it.spoken,
          clarificationNeeded: it.clarificationNeeded,
          confidence: it.confidence,
          matchedVia: it.matchedVia,
        };
      });

      setItems((prev) => [...prev, ...newItems]);

      if (unmatchedSegments.length > 0) {
        setError(`${tr("sales.unknownProduct")}: ${unmatchedSegments.join(", ")}`);
      }

      setVoiceState("completed");
      setPipeline("done");
    } catch {
      if (epoch !== transcriptEpochRef.current) return;
      setError(tr("errors.network"));
      setVoiceState("error");
      setPipeline("idle");
      setTimeout(() => setVoiceState("idle"), 2000);
    }
  }

  // ---------------------------------------------------------------------------
  // Confirm sale
  // ---------------------------------------------------------------------------

  async function confirmSale() {
    const activeItems = items.filter((it) => !it.cancelled);
    if (activeItems.length === 0) {
      setError(tr("sales.needItems"));
      return;
    }

    setError(null);
    setSaving(true);

    try {
      // The server re-derives price and stock quantities from the shop inventory.
      const saleItems = activeItems.map((it) => {
        return {
          product_id: it.product_id,
          name: it.name,
          qty: it.qty,
          unit_price_paise: it.unit_price_paise,
          unit: it.unit,
        };
      });

      const res = await saveSale({
        items: saleItems,
        payment_method: payment,
        customer_name: customerName,
        customer_id: undefined,
        note,
        idempotency_key: idemRef.current,
        source: saleSourceRef.current,
      });

      if (!res.ok) {
        setError(res.detail ? `${tr(res.error as Key)} — ${res.detail}` : tr(res.error as Key));
        setSaving(false);
        return;
      }

      // Snapshot the completed sale for the receipt, then reset the form so the
      // next customer starts fresh. The saved sale, stock deduction and history
      // entry are untouched by this reset.
      const receipt = {
        total: res.total ?? total,
        id: res.id ?? "",
        createdAt: res.createdAt ?? new Date().toISOString(),
        items: lineItems,
        customerName,
      };

      // Clear draft and session
      deleteCookie("vb_session");
      resetDraftState();
      setSaved(receipt);

      start(() => router.refresh());
    } catch {
      setError(tr("errors.network"));
      setSaving(false);
    }
  }

  // ---------------------------------------------------------------------------
  // TTS confirmation
  // ---------------------------------------------------------------------------

  const playbackRef = useRef<{ chunks: string[] } | null>(null);
  const playbackTokenRef = useRef(0);

  function resetSpeechState() {
    setSpeaking(false);
    setSpeechPaused(false);
    setSpeechReady(false);
  }

  function releaseAudio() {
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
  }

  function stopReadAloud() {
    // Invalidate any in-flight chunk sequence before tearing audio down.
    playbackTokenRef.current += 1;
    playbackRef.current = null;
    speechAbortRef.current?.abort();
    speechAbortRef.current = null;
    releaseAudio();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    resetSpeechState();
  }

  // Keep a stable reference so effects (bill edits, unmount) can stop playback
  // without depending on function identity.
  useEffect(() => {
    stopReadAloudRef.current = stopReadAloud;
  });

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  // Editing the bill must never leave a stale narration playing. Stop, then the
  // user replays and the new narration is built from the edited values.
  const billSignature = lineItems
    .map((item) => `${item.product_id ?? ""}:${item.qty}:${item.unit_price_paise}`)
    .join("|");
  useEffect(() => {
    if (speakingRef.current) stopReadAloudRef.current();
  }, [billSignature]);

  // Never leave audio playing after the Sales screen unmounts.
  useEffect(() => {
    return () => {
      playbackTokenRef.current += 1;
      playbackRef.current = null;
      speechAbortRef.current?.abort();
      releaseAudio();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function toggleReadAloudPause() {
    if (!speaking) return;
    if (speechPaused) {
      if (audioRef.current) void audioRef.current.play();
      else window.speechSynthesis.resume();
      setSpeechPaused(false);
    } else {
      if (audioRef.current) audioRef.current.pause();
      else window.speechSynthesis.pause();
      setSpeechPaused(true);
    }
  }

  function speakWithBrowser(text: string, token: number) {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      !("SpeechSynthesisUtterance" in window)
    ) {
      resetSpeechState();
      setError("Audio playback is not supported by this browser.");
      return;
    }
    const tamil = speakLanguage === "ta";
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = tamil ? "ta-IN" : "en-IN";
    utterance.rate = 0.95;
    const voices = window.speechSynthesis.getVoices();
    const voice =
      voices.find((candidate) => candidate.lang.toLowerCase() === utterance.lang.toLowerCase()) ??
      voices.find((candidate) => candidate.lang.toLowerCase().startsWith(tamil ? "ta" : "en"));
    if (tamil && !voice) {
      resetSpeechState();
      setError(
        "A Tamil voice is unavailable in this browser. Configure the Tamil voice service or use a device with Tamil speech.",
      );
      return;
    }
    if (voice) utterance.voice = voice;
    utterance.onstart = () => {
      if (token === playbackTokenRef.current) setSpeechReady(true);
    };
    utterance.onend = () => {
      if (token === playbackTokenRef.current) resetSpeechState();
    };
    utterance.onerror = () => {
      if (token !== playbackTokenRef.current) return;
      resetSpeechState();
      setError(tamil ? "Tamil speech playback failed." : "English speech playback failed.");
    };
    window.speechSynthesis.speak(utterance);
  }

  async function playChunk(index: number, token: number, controller: AbortController) {
    const playback = playbackRef.current;
    if (!playback || token !== playbackTokenRef.current || controller.signal.aborted) return;
    const chunk = playback.chunks[index];
    if (!chunk) {
      playbackRef.current = null;
      resetSpeechState();
      return;
    }

    try {
      const res = await fetch("/api/voice/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: chunk, lang: speakLanguage === "ta" ? "ta-IN" : "en-IN" }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted || token !== playbackTokenRef.current) return;
      if (!res.ok || !json?.ok || !json.audio) {
        // The configured voice service is unavailable: fall back once, in the
        // selected language only, never to an English voice for Tamil.
        if (index === 0) {
          speakWithBrowser(playback.chunks.join(" "), token);
          return;
        }
        throw new Error(json?.code ?? "tts_failed");
      }

      const audio = new Audio(`data:audio/wav;base64,${json.audio}`);
      audioRef.current = audio;
      audio.onended = () => {
        if (token !== playbackTokenRef.current) return;
        audioRef.current = null;
        void playChunk(index + 1, token, controller);
      };
      audio.onerror = () => {
        if (token !== playbackTokenRef.current) return;
        stopReadAloud();
        setError("Audio could not be played. Press Play to try again.");
      };
      await audio.play();
      if (token !== playbackTokenRef.current) {
        audio.pause();
        return;
      }
      // Only report "playing" once playback has actually begun.
      setSpeechReady(true);
      setSpeechPaused(false);
    } catch (err) {
      if (controller.signal.aborted || token !== playbackTokenRef.current) return;
      if (index === 0) {
        speakWithBrowser(playback.chunks.join(" "), token);
        return;
      }
      stopReadAloud();
      setError(
        (err as Error)?.message === "not_configured"
          ? "The voice service is not configured. Add voice credentials on the server to read the bill aloud."
          : "The voice service could not finish reading the bill. Please try again.",
      );
    }
  }

  async function playNarration(text: string) {
    // Never allow two narrations to overlap.
    stopReadAloud();
    const chunks = splitNarration(text);
    if (chunks.length === 0) {
      setError("There is nothing to read yet.");
      return;
    }
    const token = playbackTokenRef.current + 1;
    playbackTokenRef.current = token;
    playbackRef.current = { chunks };
    const controller = new AbortController();
    speechAbortRef.current = controller;
    setError(null);
    setSpeaking(true);
    setSpeechReady(false);
    setSpeechPaused(false);
    await playChunk(0, token, controller);
  }

  function speakBillSummary() {
    // Always build from the CURRENT bill (names, qty, units, line totals and
    // grand total). This never recalculates or mutates the bill.
    const narration = buildBillNarration(
      lineItems.map((item) => ({
        name: item.name,
        name_ta: item.name_ta,
        qty: item.qty,
        unit: item.unit,
        lineTotalPaise: item.line_total_paise,
      })),
      lineItems.reduce((sum, item) => sum + item.line_total_paise, 0),
      speakLanguage,
    );
    if (!narration) {
      setError("There is nothing to read yet.");
      return;
    }
    void playNarration(narration);
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (saved) {
    const receiptItems = saved.items;
    return (
      <div className="mx-auto max-w-md">
        <div className="card printable-invoice relative overflow-hidden p-6 text-center">
          <div className="mb-3 text-left">
            <h1 className="text-xl font-bold text-forest">{shopName}</h1>
            <p className="text-xs text-muted">Sales invoice · {saved.id}</p>
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage text-forest">
            <CheckCircle2 size={28} aria-hidden />
          </div>
          <h2 className="mt-3 text-lg font-bold text-forest">{tr("sales.saved")}</h2>
          <div className="mt-3 text-left">
            <div className="flex justify-between text-[11px] text-muted mb-1">
              <span>{tr("common.name")}</span>
              <span>{shopName}</span>
            </div>
            <div className="flex justify-between text-[11px] text-muted mb-1">
              <span>{tr("common.payment")}</span>
              <span>{payment.toUpperCase()}</span>
            </div>
            <div className="flex justify-between text-[11px] text-muted mb-3">
              <span>{tr("common.date")}</span>
                <span>{new Date(saved.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span>
            </div>
            <div className="border-t border-rule mb-3" />
            <ul className="text-left mb-3">
              {receiptItems.map((it, i) => {
                const lineTotal = Math.round(it.qty * it.unit_price_paise);
                return (
                  <li key={i} className="flex justify-between text-[12px] mb-1">
                    <span>
                      {formatQty(it.qty)} {it.unit} × {lang === "ta" ? it.name_ta || it.name : it.name}
                      <small className="block text-muted">{formatUnitRate(it.unit_price_paise, it.unit)}</small>
                    </span>
                    <span>{formatMoney(lineTotal)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-between text-[13px] font-bold text-charcoal mb-2">
              <span>{tr("common.total")}</span>
              <span>{formatMoney(saved.total)}</span>
            </div>
            {saved.customerName && <p className="text-xs text-muted">Customer: {saved.customerName}</p>}
          </div>

          <div className="mt-1 text-xs text-muted">
            {payment.toUpperCase()}
          </div>

          <div className="no-print mt-5 grid grid-cols-2 gap-2">
            <a className="btn btn-ghost flex-1" href={`/sales/${saved.id}/invoice`} target="_blank" rel="noreferrer">Open / edit bill</a>
            <button type="button" className="btn btn-ghost flex-1" onClick={() => window.print()}>Download PDF</button>
            <button type="button" className="btn btn-ghost flex-1" onClick={() => { setSaved(null); resetDraftState(); }}>
              <RotateCcw size={14} aria-hidden /> {tr("sales.new")}
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => router.push("/sales")}
            >
              {tr("common.viewAll")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isListening = voiceState === "listening";
  const isProcessing = voiceState === "transcribing" || voiceState === "answering";

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Input panel */}
      <div className="card min-w-0 p-4">
        <div className="relative mb-4 rounded-2xl border border-rule bg-ivory p-4 text-center">
          <button
            type="button"
            aria-label="How to place an order"
            title="How to place an order"
            className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-rule bg-card text-muted transition-colors hover:text-forest"
            onClick={() => setGuideOpen(true)}
          >
            <Info size={15} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={isListening ? "Stop recording" : "Start voice order"}
            className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition-all focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-forest ${isListening ? "bg-danger animate-pulse" : "bg-forest hover:bg-forest-deep hover:scale-105"}`}
            onClick={() => isListening ? recorderRef.current?.stop() : void startVoiceAsk()}
            disabled={isProcessing || pending}
          >
            {isListening ? <StopCircle size={30} aria-hidden /> : <Mic size={34} aria-hidden />}
          </button>
          <p className="mt-3 text-sm font-semibold text-forest">{isListening ? "Listening… tap to finish" : "Tap to speak an order"}</p>
          <p className="mt-1 text-xs text-muted">Speak again to add more products. You can edit every line before saving.</p>
          <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-muted underline underline-offset-2" onClick={() => setTypedRequest((value) => value || transcript || " ")}>
            <Keyboard size={14} aria-hidden /> Type an order instead
          </button>
        </div>

        {typedRequest !== "" && (
          <div className="mt-2 flex gap-2">
            <input className="input text-xs flex-1" value={typedRequest} onChange={e => setTypedRequest(e.target.value)} placeholder="Example: 2 kg rice, 1 litre milk" />
            <button type="button" className="btn btn-primary text-xs" onClick={() => { const request = typedRequest.trim(); if (request) { setTranscript(request); void applyTranscript(request, "manual"); setTypedRequest(""); } }}>Add</button>
          </div>
        )}

        {/* Voice state indicators */}
        {isListening && (
          <div className="mt-2 flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger animate-pulse">
              <Mic size={13} aria-hidden /> {tr("voice.listening")}
            </div>
          </div>
        )}
        {isListening && (
          <div className="mt-1 flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-rule bg-ivory px-3 py-2 text-xs text-muted">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">{tr("voice.recordingLimit")}</span>
              <span className="font-mono text-forest">{secondsLeft}s</span>
              <div className="flex-1">
                <div className="w-full bg-gray-200 rounded-full h-1.5">
                  <div
                    className="h-1.5 rounded-full bg-forest transition-all duration-1000"
                    style={{ width: `${(secondsLeft / 25) * 100}%` }}
                  ></div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost text-xs"
                onClick={() => recorderRef.current?.stop()}
                title={tr("sales.stop")}
              >
                <StopCircle size={12} aria-hidden />
              </button>
            </div>
          </div>
        )}
        {(isProcessing || pipeline === "done") && (
          <ol className="mt-3 grid gap-2 rounded-xl border border-rule bg-card p-3 text-xs sm:grid-cols-3">
            <li className={`flex items-center gap-2 ${pipeline === "transcribing" ? "font-semibold text-forest" : "text-ok"}`}>
              {pipeline === "transcribing" ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Speech to text
            </li>
            <li className={`flex items-center gap-2 ${pipeline === "matching" ? "font-semibold text-forest" : pipeline === "done" ? "text-ok" : "text-muted"}`}>
              {pipeline === "matching" ? <Loader2 size={14} className="animate-spin" /> : pipeline === "done" ? <Check size={14} /> : <span className="h-3.5 w-3.5 rounded-full border border-rule" />} Inventory lookup
            </li>
            <li className={`flex items-center gap-2 ${pipeline === "matching" ? "font-semibold text-forest" : pipeline === "done" ? "text-ok" : "text-muted"}`}>
              {pipeline === "matching" ? <Loader2 size={14} className="animate-spin" /> : pipeline === "done" ? <Check size={14} /> : <span className="h-3.5 w-3.5 rounded-full border border-rule" />} Gemini understanding
            </li>
            {pipeline === "done" && <li className="sm:col-span-3 text-muted">{extractEngine === "live" ? "Gemini matched the spoken order to your shop inventory." : "Offline matching used because Gemini is unavailable."}</li>}
          </ol>
        )}
        {/* Transcript */}
        {transcript && (
          <div className="mt-3 min-w-0 max-w-full rounded-lg border border-rule bg-ivory p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">{tr("sales.heard")}</span>
            </div>
            <div className="min-w-0 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] text-left text-[13px] leading-relaxed text-charcoal">
              {transcript}
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="mt-2 rounded-lg border border-danger/25 bg-[#fdf1f0] p-3">
            <div className="flex items-center gap-2">
              <X size={13} aria-hidden className="text-danger" />
              <span className="text-[12px] text-danger">{error}</span>
            </div>
          </div>
        )}

        {/* Items list */}
        {activeItems.length > 0 && (
          <div className="mt-4 max-h-60 overflow-y-auto border border-rule rounded-lg">
            <ul className="divide-y divide-rule">
              {activeItems.map((it, i) => {
                const lineTotal = Math.round(it.qty * it.unit_price_paise);
                return (
                  <li key={`${it.product_id}-${i}`} className="grid grid-cols-[minmax(0,1fr)_84px_38px] items-center gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <select
                        aria-label="Product"
                        className="input w-full truncate text-xs font-medium"
                        value={it.product_id ?? ""}
                        onChange={(event) => changeItemProduct(i, event.target.value)}
                      >
                        {products.map((product) => <option key={product.id} value={product.id}>{lang === "ta" ? product.name_ta || product.name : product.name}</option>)}
                      </select>
                      <div className="mt-1 text-[11px] text-muted">{formatUnitRate(it.unit_price_paise, it.unit)}</div>
                    </div>
                    <div className="text-right">
                      <label className="sr-only" htmlFor={`sale-qty-${i}`}>Quantity</label>
              <input id={`sale-qty-${i}`} aria-label="Quantity" className="input w-full px-2 py-1 text-right text-sm" type="number" min="0.001" step="0.001" value={it.qty} onChange={(event) => { const qty = event.currentTarget.valueAsNumber; if (Number.isFinite(qty) && qty > 0) updateItemQty(i, qty); }} onBlur={() => updateItemQty(i, it.qty)} />
                      <div className="mt-1 text-[11px] font-semibold text-forest">{formatMoney(lineTotal)}</div>
                    </div>
                    <button type="button" className="rounded-lg p-2 text-danger hover:bg-danger/10" onClick={() => removeItem(i)} title={tr("common.remove")} aria-label="Remove item">
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Replay bill summary */}
        {activeItems.length > 0 && (
          <div className="mt-3 rounded-xl border border-rule bg-ivory p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-forest">Read the bill aloud</span>
              <div className="flex rounded-lg border border-rule bg-card p-1" role="group" aria-label="Spoken bill language">
                <button type="button" className={`rounded-md px-3 py-1 text-xs ${speakLanguage === "en" ? "bg-forest text-white" : "text-muted"}`} onClick={() => { stopReadAloud(); setSpeakLanguage("en"); }}>English</button>
                <button type="button" className={`rounded-md px-3 py-1 text-xs ${speakLanguage === "ta" ? "bg-forest text-white" : "text-muted"}`} onClick={() => { stopReadAloud(); setSpeakLanguage("ta"); }}>தமிழ்</button>
              </div>
            </div>
            <button
              type="button"
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white hover:bg-forest-deep disabled:opacity-60"
              disabled={speaking && !speechReady}
              onClick={() => {
                if (speaking) toggleReadAloudPause();
                else speakBillSummary();
              }}
            >
              {!speaking ? <Volume2 size={22} aria-hidden /> : speechPaused ? <Play size={21} aria-hidden /> : speechReady ? <Pause size={21} aria-hidden /> : <Loader2 size={21} className="animate-spin" />}
              {!speaking ? "Read bill aloud" : !speechReady ? "Preparing voice…" : speechPaused ? "Resume reading" : "Pause reading"}
            </button>
            {speaking && <button type="button" className="btn btn-ghost mt-2 w-full" onClick={stopReadAloud}><Square size={15} aria-hidden /> Stop reading</button>}
          </div>
        )}

        {/* Totals */}
        {activeItems.length > 0 && (
          <div className="mt-3 pt-3 border-t border-rule">
            <div className="flex justify-between text-[13px] font-bold text-charcoal">
              <span>{tr("common.total")}</span>
              <span>{formatMoney(total)}</span>
            </div>
          </div>
        )}

        {/* Customer name (optional) */}
        <div className="mt-3">
          <label className="text-[10px] uppercase tracking-wider text-muted block mb-1">{tr("common.customer")}</label>
          <input
            className="input text-xs border border-rule rounded-md px-2 py-1"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={tr("sales.walkIn")}
          />
        </div>

        <div className="mt-3 rounded-lg bg-ivory px-3 py-2 text-xs text-muted">Payment: <strong className="text-charcoal">Cash</strong></div>

        {/* Note */}
        <div className="mt-3">
          <label className="text-[10px] uppercase tracking-wider text-muted block mb-1">{tr("common.note")}</label>
          <input
            className="input text-xs border border-rule rounded-md px-2 py-1"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr("sales.notePlaceholder")}
          />
        </div>

        {/* Confirm button */}
        <div className="mt-4">
          <button
            type="button"
            className={`btn btn-primary w-full py-2 ${
              activeItems.length === 0 ? "opacity-50 cursor-not-allowed" : ""
            }`}
            onClick={confirmSale}
            disabled={activeItems.length === 0 || pending || speaking || saving}
          >
            {pending || saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} aria-hidden />}
            {saving ? "Saving sale…" : tr("sales.confirmSale")}
          </button>
        </div>
        {activeItems.length > 0 && (
          <button type="button" className="btn btn-ghost mt-2 w-full text-danger" disabled={saving || pending} onClick={() => { stopReadAloud(); resetDraftState(); }}>
            Cancel this sale
          </button>
        )}
      </div>

      {/* Catalogue panel */}
      <div className="card p-4 overflow-y-auto max-h-[600px] min-w-[280px]">
        <h3 className="text-sm font-semibold text-forest mb-3">{lang === "ta" ? "இருப்பு" : "Inventory"}</h3>
        {Array.from(new Set(products.map((product) => product.category || "Other"))).map((category) => (
          <section key={category} className="mb-4">
          <h4 className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{category}</h4>
          <ul className="divide-y divide-rule">
          {products.filter((product) => (product.category || "Other") === category).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium text-charcoal truncate">
                  {lang === "ta" ? p.name_ta || p.name : p.name}
                </div>
                <div className="text-[11px] text-muted">
                  {tr("products.price")}: {formatUnitRate(productSellingPrice(p), p.unit)}
                </div>
                <div className="text-[11px] text-muted">In stock: {formatQty(p.stock_qty)} {p.stock_unit || p.unit}</div>
              </div>
              <button
                type="button"
                className="btn btn-primary text-xs"
                onClick={() => addItem(p, 1, p.unit)}
                disabled={p.stock_qty <= 0}
                aria-label={`Add ${p.name}`}
              >
                <Plus size={12} aria-hidden />
              </button>
            </li>
          ))}
          </ul>
          </section>
        ))}
      </div>

      <UserGuideModal open={guideOpen} lang={lang} onClose={() => setGuideOpen(false)} />
    </div>
  );

  function resetDraftState() {
    // Invalidate any transcription/extraction still in flight so the finished
    // order cannot repopulate the fresh sale.
    transcriptEpochRef.current += 1;
    setItems([]);
    setCustomerName("");
    setNote("");
    setTranscript("");
    setError(null);
    setSaved(null);
    setVoiceState("idle");
    setPipeline("idle");
    setExtractEngine(null);
    setTypedRequest("");
    setSaving(false);
    stopReadAloud();
    idemRef.current = crypto.randomUUID();
    saleSourceRef.current = "manual";
    clearDraftFromStorage();
  }
}
