import { serverEnv } from "@/lib/env";
import { webmToWav, getWavDuration, splitWavIntoChunks } from "@/lib/ai/wav-converter";

export class SpeechUnavailable extends Error {
  code: "quota" | "unavailable" | "not_configured";
  constructor(code: "quota" | "unavailable" | "not_configured", message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

const STT_URL = "https://api.sarvam.ai/speech-to-text";
const TTS_URL = "https://api.sarvam.ai/text-to-speech";

// TTS speaker mapping by language. Sarvam `bulbul:v3` only accepts its own
// speaker list (aditya, ritu, ashutosh, priya, neha, rahul, pooja, rohan,
// simran, kavya, amit, dev, ishita, shreya, ratan, ...). Older names such as
// `vidya`/`gokul` return HTTP 400 for this model, which made Read Bill Aloud
// fail for every language. Keep both entries inside the supported list.
const TTS_SPEAKERS: Record<string, string> = {
  en: "priya",
  ta: "kavya",
};

function getTtsSpeaker(lang: "en" | "ta"): string {
  return TTS_SPEAKERS[lang] ?? "priya";
}

// Maximum audio duration Sarvam supports per request (seconds)
const MAX_AUDIO_DURATION_SECONDS = 29;
// Chunk duration for splitting long audio
const CHUNK_DURATION_SECONDS = 25;
// Overlap between chunks to avoid cutting words
const CHUNK_OVERLAP_SECONDS = 1;

function assertKey() {
  if (!serverEnv.sarvamKey) throw new SpeechUnavailable("not_configured");
}

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Transcribe an audio blob. Handles long audio by splitting into chunks
 * if it exceeds Sarvam's 30-second limit.
 */
export async function transcribe(
  audio: Blob,
  languageCode: "ta-IN" | "en-IN",
): Promise<{ transcript: string; language_code: string | null }> {
  assertKey();

  const form = new FormData();
  const filename = audio.type.includes("wav") ? "audio.wav" : "audio.webm";
  form.append("file", new File([audio], filename, { type: audio.type || "audio/webm" }));
  form.append("model", "saaras:v4");
  form.append("language_code", languageCode);
  form.append("mode", "transcribe");

  try {
    // Step 1: Convert WebM to WAV if needed (Sarvam requires WAV format)
    let wavBlob: Blob;
    if (audio.type.includes("wav")) {
      wavBlob = audio;
    } else {
      wavBlob = await webmToWav(audio);
    }

    // Step 2: Check duration - if under 30s, transcribe directly
    const duration = await getWavDuration(wavBlob);

    if (duration <= MAX_AUDIO_DURATION_SECONDS) {
      return await transcribeChunk(wavBlob, languageCode).then((text) => ({
        transcript: text,
        language_code: languageCode,
      }));
    }

    // Step 3: Split into chunks and transcribe each
    const chunks = await splitWavIntoChunks(wavBlob, CHUNK_DURATION_SECONDS, 1);
    const transcripts: string[] = [];

    for (let i = 0; i < chunks.length; i++) {
      const chunkResult = await transcribeChunk(chunks[i], languageCode);
      transcripts.push(chunkResult);
    }

    // Step 6: Merge transcripts with overlap deduplication
    const combinedTranscript = mergeTranscripts(transcripts);

    return { transcript: combinedTranscript.trim(), language_code: languageCode };
  } catch (err) {
    if (err instanceof SpeechUnavailable) throw err;
    throw new SpeechUnavailable("unavailable", (err as Error).message);
  }
}

/**
 * Transcribe a single WAV chunk via Sarvam API.
 */
async function transcribeChunk(
  audio: Blob,
  languageCode: "ta-IN" | "en-IN",
): Promise<string> {
  const form = new FormData();
  form.append("file", new File([audio], "audio.wav", { type: "audio/wav" }));
  form.append("model", "saaras:v4");
  form.append("language_code", languageCode);
  form.append("mode", "transcribe");

  const res = await withTimeout(
    (signal) =>
      fetch(STT_URL, {
        method: "POST",
        headers: { "api-subscription-key": serverEnv.sarvamKey },
        body: form,
        signal,
        cache: "no-store",
      }),
    30000,
  );

  if (res.status === 429) throw new SpeechUnavailable("quota");
  if (!res.ok) {
    const errorBody = await res.text().catch(() => "unknown error");
    throw new SpeechUnavailable("unavailable", `Sarvam HTTP ${res.status}: ${errorBody}`);
  }

  const json = await res.json();
  if (typeof json?.transcript !== "string" || json.transcript.trim() === "") {
    throw new SpeechUnavailable("unavailable", "empty transcript");
  }
  return json.transcript.trim();
}

/**
 * Merge transcript chunks, removing duplicated words at chunk boundaries.
 * When chunks overlap, the last N words of one chunk may appear at the start
 * of the next chunk. We detect and remove these duplicates.
 */
function mergeTranscripts(chunks: string[]): string {
  if (chunks.length === 0) return "";
  if (chunks.length === 1) return chunks[0].trim();

  const merged: string[] = [];
  let previousTail = "";

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i].trim();
    if (!chunk) continue;

    if (i === 0) {
      // First chunk - add entirely
      merged.push(chunk);
      previousTail = getLastWords(chunk, 5); // Remember last 5 words for overlap detection
      continue;
    }

    // Check if this chunk starts with words from the previous chunk's end
    const previousWords = previousTail.split(" ");
    let overlapFound = false;

    for (let overlapLen = previousWords.length; overlapLen > 0; overlapLen--) {
      const overlapPhrase = previousWords.slice(0, overlapLen).join(" ");
      if (chunk.startsWith(overlapPhrase)) {
        // Remove the overlapping prefix from this chunk
        const remaining = chunk.substring(overlapPhrase.length).trim();
        if (remaining) {
          merged.push(overlapPhrase); // Keep the overlapping part once
          merged.push(remaining);
        } else {
          // Entire chunk was a duplicate, skip it entirely
        }
        overlapFound = true;
        break;
      }
    }

    if (!overlapFound) {
      // No overlap detected, add the whole chunk
      merged.push(chunk);
    }

    // Update previous tail with this chunk's ending
    previousTail = getLastWords(chunk, 5);
  }

  return merged.join(" ");
}

/**
 * Get the last N words from a text string.
 */
function getLastWords(text: string, count: number): string {
  const words = text.trim().split(/\s+/);
  return words.slice(Math.max(0, words.length - count)).join(" ");
}

export async function speak(
  text: string,
  languageCode: "ta-IN" | "en-IN",
  lang: "en" | "ta" = "en",
): Promise<string> {
  assertKey();
  const clipped = text.slice(0, 400);

  try {
    const res = await withTimeout(
      (signal) =>
        fetch(TTS_URL, {
          method: "POST",
          headers: {
            "api-subscription-key": serverEnv.sarvamKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            text: clipped,
            target_language_code: languageCode,
            speaker: getTtsSpeaker(lang),
            model: "bulbul:v3",
            speech_sample_rate: 22050,
          }),
          signal,
          cache: "no-store",
        }),
      30000,
    );

    if (res.status === 429) throw new SpeechUnavailable("quota");
    if (!res.ok) throw new SpeechUnavailable("unavailable", `Sarvam HTTP ${res.status}`);

    const json = await res.json();
    const audio = json?.audios?.[0];
    if (typeof audio !== "string") throw new SpeechUnavailable("unavailable", "empty audio");
    return audio;
  } catch (err) {
    if (err instanceof SpeechUnavailable) throw err;
    throw new SpeechUnavailable("unavailable", (err as Error).message);
  }
}
