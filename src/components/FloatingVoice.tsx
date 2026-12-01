"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Mic, Square, MicOff, Search, ArrowRight, Download, Calculator } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { t, type Lang } from "@/lib/i18n";
import { webmToWav } from "@/lib/ai/wav-converter";

interface FloatingVoiceProps {
  lang: Lang;
}

export function FloatingVoice({ lang }: FloatingVoiceProps) {
  const tr = (key: string) => t(lang, key as any);
  const router = useRouter();
  const pathname = usePathname();
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [commandResult, setCommandResult] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Voice command mapping - English and Tamil
  const voiceCommands: { pattern: RegExp; action: () => void }[] = [
    // Navigation commands
    { pattern: /^(go to|navigate to|open|celebrate|go)\s+(dashboard|home)/i, action: () => router.push("/dashboard") },
    { pattern: /^(பகுப்பு|முகப்பு|தலைப்பு)\u00BB?\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/dashboard") },
    { pattern: /^(go to|navigate to|open)\s+sales/i, action: () => router.push("/sales") },
    { pattern: /^(விற்பனை)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/sales") },
    { pattern: /^(go to|navigate to|open)\s+inventory/i, action: () => router.push("/products") },
    { pattern: /^(இருப்பு|பொருள்)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/products") },
    { pattern: /^(go to|navigate to|open)\s+purchases/i, action: () => router.push("/purchases") },
    { pattern: /^(கொள்மutations|கொள்முதல்)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/purchases") },
    { pattern: /^(go to|navigate to|open)\s+expenses/i, action: () => router.push("/expenses") },
    { pattern: /^(செலவு)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/expenses") },
    { pattern: /^(go to|navigate to|open)\s+accounts/i, action: () => router.push("/account") },
    { pattern: /^(கணக்கு|கடன்)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/account") },
    { pattern: /^(go to|navigate to|open)\s+reports/i, action: () => router.push("/reports") },
    { pattern: /^(அறிக்கை)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/reports") },
    { pattern: /^(go to|navigate to|open)\s+ledger/i, action: () => router.push("/ledger") },
    { pattern: /^(பதிவேடு)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/ledger") },
    { pattern: /^(go to|navigate to|open)\s+settings/i, action: () => router.push("/settings") },
    { pattern: /^(அமைப்பு)\s*(செல்|போ|செல்ப்)/i, action: () => router.push("/settings") },
    // Action commands
    { pattern: /^(add|create|new)\s+product/i, action: () => router.push("/products") },
    { pattern: /^(பொருளை|பொருள்)\s*(சேர്|சேர்|புதிய)/i, action: () => router.push("/products") },
    { pattern: /^(download|csv|export)/i, action: () => {
      const url = "/api/export?type=sales&days=30";
      const a = document.createElement("a");
      a.href = url;
      a.download = "voicebook-sales.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }},
    { pattern: /^(calculate|total|sum|மொத்தம்)/i, action: () => router.push("/dashboard") },
  ];

  useEffect(() => {
    setCommandResult(null);
  }, [transcript]);

  const startVoiceInput = async () => {
    try {
      setListening(true);
      setTranscript("");
      setCommandResult(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      chunksRef.current = chunks;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 1200) {
          setListening(false);
          return;
        }
        setListening(false);
        try {
          // Convert WebM to WAV for Sarvam API compatibility
          let audioToSend: Blob = blob;
          try {
            const wavBlob = await webmToWav(blob);
            audioToSend = wavBlob;
          } catch {
            // WAV conversion failed - try sending raw WebM as fallback
          }
          const form = new FormData();
          form.append("audio", audioToSend, "voice.wav");
          form.append("lang", lang === "ta" ? "ta-IN" : "en-IN");
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
          const json = await res.json();
          if (!res.ok || !json.ok) {
            setCommandResult("transcription_failed");
            return;
          }
          const transcriptText = json.transcript;
          setTranscript(transcriptText);
          // Try to match voice command
          const matched = voiceCommands.find((cmd) => cmd.pattern.test(transcriptText));
          if (matched) {
            matched.action();
            setCommandResult(`matched: ${transcriptText}`);
          } else {
            setCommandResult(`no_match: ${transcriptText}`);
          }
        } catch {
          setCommandResult("transcription_error");
        }
      };
      recorder.start();
    } catch {
      setListening(false);
    }
  };

  const stopVoiceInput = () => {
    recorderRef.current?.stop();
    setListening(false);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Floating voice button */}
      <button
        type="button"
        onClick={listening ? stopVoiceInput : startVoiceInput}
        className={`fixed bottom-6 right-6 w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 shadow-lg ${
          listening
            ? "bg-danger text-white animate-pulse"
            : "bg-forest text-white hover:bg-forest-dark hover:scale-110"
        }`}
        aria-label={listening ? tr("voice.stop") : tr("assistant.voiceInput")}
        title={listening ? tr("voice.stop") : tr("assistant.voiceInput")}
      >
        {listening ? (
          <Square size={28} />
        ) : (
          <Mic size={28} />
        )}
      </button>

      {/* Voice feedback tooltip */}
      {commandResult && (
        <div className="fixed bottom-24 right-6 z-50 bg-charcoal text-white px-3 py-2 rounded-lg text-sm shadow-lg whitespace-nowrap animate-fade-in">
          {commandResult.startsWith("matched:") && (
            <>
              <span className="text-forest/40">✓</span> {commandResult.replace("matched: ", "")}
            </>
          )}
          {commandResult.startsWith("no_match:") && (
            <>
              <span className="text-warn/40">?</span> {tr("voice.no_match")}: {commandResult.replace("no_match: ", "")}
            </>
          )}
          {commandResult === "transcription_failed" && (
            <>
              <span className="text-danger/40">✗</span> {tr("voice.transcription_failed")}
            </>
          )}
          {commandResult === "transcription_error" && (
            <>
              <span className="text-danger/40">✗</span> {tr("voice.error")}
            </>
          )}
        </div>
      )}
    </div>
  );
}
