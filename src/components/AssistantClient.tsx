"use client";

import { useState, useRef, useCallback } from "react";
import { Loader2, Sparkles, Send, Keyboard, Mic, Volume2, Square, StopCircle, MicOff, RotateCcw } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { webmToWav } from "@/lib/ai/wav-converter";

type Message = { role: "user" | "assistant"; text: string; engine?: "live" | "rule" };

type AskVoiceState =
  | "idle"
  | "permission"
  | "listening"
  | "stopping"
  | "transcribing"
  | "transcript"
  | "answering"
  | "completed"
  | "error";

export function AssistantClient({ lang }: { lang: Lang }) {
  const tr = (key: string) => t(lang, key as any);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [voiceState, setVoiceState] = useState<AskVoiceState>("idle");
  const [voiceLang, setVoiceLang] = useState<"ta-IN" | "en-IN">(lang === "ta" ? "ta-IN" : "en-IN");
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [recordingTimeLeft, setRecordingTimeLeft] = useState(25);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState("");
  const [answerEngine, setAnswerEngine] = useState<"live" | "rule" | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isProcessingRef = useRef<boolean>(false);

  // ---------------------------------------------------------------------------
  // Text-based ask (existing)
  // ---------------------------------------------------------------------------

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setQuestion("");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setMessages((prev) => [...prev, { role: "assistant", text: tr("assistant.noAnswer") }]);
        return;
      }
      const answerText = json.answer;
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: answerText, engine: json.engine === "live" ? "live" : "rule" },
      ]);
      if (speakEnabled) {
        await speakAnswer(answerText);
      }
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: tr("errors.network") }]);
    } finally {
      setBusy(false);
    }
  }

  async function speakAnswer(text: string) {
    try {
      const clipped = text.slice(0, 400);
      const res = await fetch("/api/voice/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clipped, lang: voiceLang }),
      });
      const json = await res.json();
      if (res.ok && json.ok && json.audio) {
        const audio = new Audio(`data:audio/wav;base64,${json.audio}`);
        audioRef.current = audio;
        await audio.play().catch(() => undefined);
        audio.onended = () => {
          if (audioRef.current === audio) audioRef.current = null;
        };
      }
    } catch {
      // TTS failure is non-fatal
    }
  }

  function stopSpeaking() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Voice ask workflow (Tasks 3, 4, 5)
  // ---------------------------------------------------------------------------

  function resetVoice() {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    recorderRef.current?.stop();
    recorderRef.current = null;
    setVoiceState("idle");
    setRecordingTimeLeft(25);
    setTranscript("");
    setAnswer("");
    setAnswerEngine(null);
    isProcessingRef.current = false;
  }

  async function startVoiceAsk() {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    try {
      setVoiceState("permission");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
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
        stream.getTracks().forEach((track) => track.stop());
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }

        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 1200) {
          setVoiceState("error");
          setTimeout(() => setVoiceState("idle"), 2000);
          isProcessingRef.current = false;
          return;
        }

        // Convert WebM to WAV for Sarvam
        let audioToSend: Blob = blob;
        try {
          const wavBlob = await webmToWav(blob);
          audioToSend = wavBlob;
        } catch {
          // WAV conversion failed - try raw WebM as fallback
        }

        setVoiceState("transcribing");
        try {
          const form = new FormData();
          form.append("audio", audioToSend, "voice.wav");
          form.append("lang", voiceLang);
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
          const json = await res.json();
          if (!res.ok || !json.ok) {
            setVoiceState("error");
            setTimeout(() => setVoiceState("idle"), 2000);
            isProcessingRef.current = false;
            return;
          }
          const transcriptText = json.transcript || "";
          setTranscript(transcriptText);
          setVoiceState("transcript");
        } catch {
          setVoiceState("error");
          setTimeout(() => setVoiceState("idle"), 2000);
          isProcessingRef.current = false;
        }
      };

      recorder.start();
      setVoiceState("listening");

      // Start 25-second countdown
      recordingTimerRef.current = setInterval(() => {
        setRecordingTimeLeft((prev) => {
          if (prev <= 1) {
            recorder.stop();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      setVoiceState("error");
      setTimeout(() => setVoiceState("idle"), 2000);
      isProcessingRef.current = false;
    }
  }

  async function stopAndAnalyse() {
    setVoiceState("stopping");
    recorderRef.current?.stop();
  }

  async function analyseTranscript() {
    if (!transcript.trim()) {
      setVoiceState("error");
      setTimeout(() => setVoiceState("idle"), 2000);
      isProcessingRef.current = false;
      return;
    }

    setVoiceState("answering");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: transcript }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setMessages((prev) => [...prev, { role: "assistant", text: tr("assistant.noAnswer") }]);
        setVoiceState("completed");
        setBusy(false);
        return;
      }
      const answerText = json.answer;
      const engine = json.engine === "live" ? "live" : "rule";
      setAnswer(answerText);
      setAnswerEngine(engine);

      setMessages((prev) => [
        ...prev,
        { role: "user", text: transcript },
        { role: "assistant", text: answerText, engine },
      ]);

      if (speakEnabled) {
        await speakAnswer(answerText);
      }

      setVoiceState("completed");
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: tr("errors.network") }]);
      setVoiceState("completed");
    } finally {
      setBusy(false);
    }
  }

  async function playAnswerAgain() {
    if (answer && audioRef.current) {
      // Already playing or have audio
      return;
    }
    if (answer) {
      await speakAnswer(answer);
    }
  }

  function retryVoice() {
    resetVoice();
  }

  function askAnother() {
    resetVoice();
    setTranscript("");
    setAnswer("");
    setAnswerEngine(null);
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const isListening = voiceState === "listening";
  const isProcessing = voiceState === "transcribing" || voiceState === "stopping" || voiceState === "answering";
  const canRecord = voiceState === "idle" || voiceState === "error" || voiceState === "completed";

  return (
    <div className="card flex min-h-[26rem] flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && voiceState === "idle" && (
          <div className="py-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-sage text-forest">
              <Sparkles size={20} aria-hidden />
            </div>
            <p className="mt-2 text-sm font-medium text-charcoal">{tr("assistant.title")}</p>
            <p className="mt-0.5 text-xs text-muted">{tr("assistant.subtitle")}</p>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed ${
                m.role === "user"
                  ? "rounded-br-sm bg-forest text-white"
                  : "rounded-bl-sm border border-rule bg-ivory text-charcoal"
              }`}
            >
              {m.text}
              {m.role === "assistant" && m.engine && (
                <div className="mt-1 flex items-center gap-1 text-[9px] uppercase tracking-wide text-muted">
                  {m.engine === "live" ? <Sparkles size={9} aria-hidden /> : <Keyboard size={9} aria-hidden />}
                  {m.engine === "live" ? tr("demo.live") : tr("demo.typed")}
                </div>
              )}
              {m.role === "assistant" && speakEnabled && (
                <button
                  type="button"
                  className="mt-1 inline-flex items-center gap-1 rounded border border-rule bg-ivory text-xs text-forest hover:bg-sage/50"
                  onClick={() => speakAnswer(m.text)}
                >
                  <Volume2 size={12} aria-hidden /> {tr("assistant.voiceOutput")}
                </button>
              )}
            </div>
          </div>
        ))}

        {/* Voice state: Listening indicator */}
        {isListening && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-danger/25 bg-[#fdf1f0] px-3.5 py-2 text-xs text-danger animate-pulse">
              <Mic size={13} aria-hidden /> {tr("voice.listening")}
            </div>
          </div>
        )}

        {/* Voice state: Recording timer */}
        {isListening && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-rule bg-ivory px-3.5 py-2 text-xs text-muted">
              <span>{tr("voice.recordingLimit")} {recordingTimeLeft}s</span>
              <div className="flex-1">
                <div className="w-full bg-gray-200 rounded-full h-1.5">
                  <div
                    className="h-1.5 rounded-full bg-forest transition-all duration-1000"
                    style={{ width: `${(recordingTimeLeft / 25) * 100}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Voice state: Stopping / Transcribing / Answering */}
        {isProcessing && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-warn/25 bg-[#fdf6f0] px-3.5 py-2 text-xs text-warn animate-pulse">
              <Loader2 size={13} aria-hidden />
              {voiceState === "stopping" ? tr("sales.stopping") : voiceState === "transcribing" ? tr("voice.processing") : tr("assistant.thinking")}
            </div>
          </div>
        )}

        {/* Voice state: Transcript display */}
        {voiceState === "transcript" && transcript && (
          <div className="flex min-w-0 justify-start">
            <div className="flex min-w-0 max-w-full items-start gap-2 rounded-2xl border border-rule bg-ivory px-3.5 py-2 text-xs text-charcoal">
              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted">{tr("sales.heard")}</span>
              <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{transcript}</span>
            </div>
          </div>
        )}

        {/* Voice state: Answer display */}
        {voiceState === "completed" && answer && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-bl-sm border border-rule bg-ivory p-3.5 text-[13px] leading-relaxed text-charcoal">
              {answer}
              {answerEngine && (
                <div className="mt-1 flex items-center gap-1 text-[9px] uppercase tracking-wide text-muted">
                  {answerEngine === "live" ? <Sparkles size={9} aria-hidden /> : <Keyboard size={9} aria-hidden />}
                  {answerEngine === "live" ? tr("demo.live") : tr("demo.typed")}
                </div>
              )}
            </div>
          </div>
        )}

        {busy && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-rule bg-ivory px-3.5 py-2 text-xs text-muted">
              <Loader2 size={13} className="animate-spin" aria-hidden /> {tr("assistant.thinking")}
            </div>
          </div>
        )}

        {voiceState === "error" && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl border border-danger/25 bg-[#fdf1f0] px-3.5 py-2 text-xs text-danger">
              <MicOff size={13} aria-hidden /> {tr("voice.error")}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-rule p-3">
        {/* Quick question chips */}
        <div className="mb-2 flex flex-wrap gap-1.5">
          {["q1", "q2", "q3", "q4", "q5", "q6"].map((s) => (
            <button
              key={s}
              type="button"
              className="chip hover:border-forest hover:text-forest"
              onClick={() => ask(tr(`assistant.${s}` as any))}
              disabled={busy || isProcessing}
            >
              {tr(`assistant.${s}` as any)}
            </button>
          ))}
        </div>

        {/* Voice language */}
        <div className="mb-2 flex items-center gap-2">
          <label className="text-[10px] uppercase tracking-wide text-muted">{tr("assistant.voiceLang")}</label>
          <select
            className="input text-xs border border-rule rounded-md px-2 py-1"
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value as "ta-IN" | "en-IN")}
          >
            <option value="ta-IN">{tr("assistant.voiceLangTa")}</option>
            <option value="en-IN">{tr("assistant.voiceLangEn")}</option>
          </select>
        </div>

        {/* Speak answers toggle */}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={speakEnabled} onChange={(e) => setSpeakEnabled(e.target.checked)} />
            {tr("assistant.speakAnswers")}
          </label>
        </div>

        {/* Text input form */}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
        >
          <input
            className="input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={tr("assistant.placeholder")}
            maxLength={300}
            aria-label={tr("assistant.placeholder")}
          />
          <button
            type="button"
            className="btn btn-ghost text-xs"
            onClick={startVoiceAsk}
            disabled={busy || isProcessing || !canRecord}
            title={tr("assistant.voiceInput")}
          >
            {isListening ? <Square size={14} aria-hidden /> : <Mic size={14} aria-hidden />}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !question.trim() || voiceState !== "idle"}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} aria-hidden />}
            {tr("assistant.ask")}
          </button>
        </form>

        {/* Voice workflow controls */}
        {voiceState === "listening" && (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={stopAndAnalyse}
              disabled={isProcessing}
            >
              <StopCircle size={14} aria-hidden /> {tr("sales.stop")}
            </button>
          </div>
        )}

        {voiceState === "transcript" && transcript && (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={analyseTranscript}
              disabled={isProcessing}
            >
              <Send size={14} aria-hidden /> {tr("assistant.ask")}
            </button>
            <button
              type="button"
              className="btn btn-ghost flex-1"
              onClick={retryVoice}
            >
              <RotateCcw size={14} aria-hidden /> {tr("sales.retry")}
            </button>
          </div>
        )}

        {voiceState === "completed" && answer && (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="btn btn-ghost flex-1"
              onClick={playAnswerAgain}
              disabled={!answer || busy}
            >
              <Volume2 size={14} aria-hidden /> {tr("assistant.speakAnswers")}
            </button>
            <button
              type="button"
              className="btn btn-ghost flex-1"
              onClick={retryVoice}
            >
              <RotateCcw size={14} aria-hidden /> {tr("sales.retry")}
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={askAnother}
            >
              <Keyboard size={14} aria-hidden /> {tr("assistant.ask")}
            </button>
          </div>
        )}

        <p className="mt-1.5 text-center text-[10px] text-muted">{tr("assistant.subtitle")}</p>
      </div>
    </div>
  );
}
