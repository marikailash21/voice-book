/**
 * VoiceBook - Voice Processing Utilities
 *
 * This module handles:
 * 1. Converting WebM audio blobs to WAV format using Web Audio API
 *   - Decodes WebM/Opus using AudioContext.decodeAudioData()
 *   * Converts to mono, resamples to 16 kHz, writes WAV header
 *   2. Splits long WAV audio into chunks for Sarvam API (max ~27 seconds)
 *   3. Calculates audio duration
 */
export type ExtractedItem = {
  product_id: string | null;
  name: string;
  name_ta?: string | null;
  qty: number;
  unit_price_paise: number;
  unit?: string;
  cancelled?: boolean;
};

export type SpeechUnavailable = Error & {
  code: "quota" | "unavailable" | "not_configured";
};

export class SpeechUnavailableError extends Error {
  code: "quota" | "unavailable" | "not_configured";
  constructor(code: "quota" | "unavailable" | "not_configured", message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

/**
 * Convert WebM audio blob to WAV format for Sarvam API compatibility.
 * Decodes WebM/Opus audio using the browser's AudioContext.decodeAudioData()
 * API, converts to mono, resamples to 16 kHz, converts to signed 16-bit PCM,
 * and writes a proper WAV header.
 */
export async function webmToWav(webmBlob: Blob): Promise<Blob> {
  const arrayBuffer = await webmBlob.arrayBuffer();

  // Check for AudioContext support
  const AudioContextClass =
    (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error(
      "AudioContext is not supported in this browser. Cannot decode WebM audio."
    );
  }

  const audioContext = new AudioContextClass();

  try {
    // Step 1: Decode WebM/Opus audio to PCM float samples
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    // Step 2: Convert to mono (average all channels)
    const numberOfChannels = audioBuffer.numberOfChannels;
    const rawLength = audioBuffer.length;
    const monoSamples = new Float32Array(rawLength);

    for (let i = 0; i < rawLength; i++) {
      let sum = 0;
      for (let c = 0; c < numberOfChannels; c++) {
        sum += audioBuffer.getChannelData(c)[i];
      }
      monoSamples[i] = sum / numberOfChannels;
    }

    // Step 3: Resample to 16 kHz if needed
    const sourceSampleRate = audioBuffer.sampleRate;
    const targetSampleRate = 16000;
    let resampledSamples: Float32Array;

    if (sourceSampleRate !== targetSampleRate) {
      const ratio = sourceSampleRate / targetSampleRate;
      const newLength = Math.round(rawLength / ratio);
      resampledSamples = new Float32Array(newLength);
      for (let i = 0; i < newLength; i++) {
        const sourceIndex = i * ratio;
        const index0 = Math.floor(sourceIndex);
        const index1 = Math.min(index0 + 1, rawLength - 1);
        const frac = sourceIndex - index0;
        resampledSamples[i] =
          monoSamples[index0] * (1 - frac) + monoSamples[index1] * frac;
      }
    } else {
      resampledSamples = monoSamples;
    }

    // Step 4: Convert float32 samples to signed 16-bit PCM
    const pcmData = new Int16Array(resampledSamples.length);
    for (let i = 0; i < pcmData.length; i++) {
      // Clamp to [-1, 1] range
      const sample = Math.max(-1, Math.min(1, resampledSamples[i]));
      pcmData[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }

    // Step 5: Build WAV header
    const wavHeader = createWavHeader(
      pcmData.length * 2, // data size in bytes (2 bytes per sample)
      targetSampleRate,   // 16000 Hz
      1,                  // mono
      16                  // 16-bit
    );

    // Step 6: Combine header + PCM data
    const wavBuffer = new Uint8Array(wavHeader.length + pcmData.length * 2);
    wavBuffer.set(wavHeader, 0);

    // Write PCM data as little-endian int16
    const pcmView = new DataView(wavBuffer.buffer, wavHeader.length, pcmData.length * 2);
    for (let i = 0; i < pcmData.length; i++) {
      pcmView.setInt16(i * 2, pcmData[i], true); // little-endian
    }

    return new Blob([wavBuffer], { type: "audio/wav" });
  } finally {
    audioContext.close();
  }
}

/**
 * Calculate audio duration in seconds from a WAV blob.
 * Reads the WAV header to determine sample rate, channels, bit depth,
 * and data chunk size, then computes duration = dataSize / byteRate.
 */
export function getWavDuration(wavBlob: Blob): Promise<number> {
  return wavBlob.arrayBuffer().then((arrayBuffer) => {
    const bytes = new Uint8Array(arrayBuffer);
    return calculateDurationFromWav(bytes);
  });
}

/**
 * Calculate duration in seconds from WAV ArrayBuffer.
 * Reads the WAV header to extract sample rate, channels, bit depth,
 * and data chunk size.
 */
function calculateDurationFromWav(bytes: Uint8Array): number {
  // RIFF header check: bytes 0-3 should be "RIFF"
  if (bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) {
    throw new Error("Invalid WAV file: missing RIFF header");
  }

  // WAVE header: bytes 8-11 should be "WAVE"
  if (bytes[8] !== 0x57 || bytes[9] !== 0x41 || bytes[10] !== 0x56 || bytes[11] !== 0x45) {
    throw new Error("Invalid WAV file: missing WAVE header");
  }

  // fmt chunk: bytes 12-15 should be "fmt "
  if (bytes[12] !== 0x66 || bytes[13] !== 0x6d || bytes[14] !== 0x74 || bytes[15] !== 0x20) {
    throw new Error("Invalid WAV file: missing fmt chunk");
  }

  // Audio format: bytes 20-21 (little-endian)
  const audioFormat = bytes[20] | (bytes[21] << 8);
  if (audioFormat !== 1) {
    throw new Error(`Unsupported audio format: ${audioFormat}. Only PCM (format 1) is supported.`);
  }

  // Number of channels: bytes 22-23
  const channels = bytes[22] | (bytes[23] << 8);

  // Sample rate: bytes 24-27
  const sampleRate =
    bytes[24] | (bytes[25] << 8) | (bytes[26] << 16) | (bytes[27] << 24);

  // Byte rate: bytes 28-31
  const byteRate =
    bytes[28] | (bytes[29] << 8) | (bytes[30] << 16) | (bytes[31] << 24);

  // Data chunk: find "data" marker
  let dataOffset = 36;
  while (dataOffset < bytes.length - 8) {
    if (
      bytes[dataOffset] === 0x64 && // 'd'
      bytes[dataOffset + 1] === 0x61 && // 'a'
      bytes[dataOffset + 2] === 0x74 && // 't'
      bytes[dataOffset + 3] === 0x61 // 'a'
    ) {
      break;
    }
    dataOffset += 8;
  }

  // Data size: bytes dataOffset+4 to dataOffset+7
  const dataSize =
    bytes[dataOffset + 4] |
    (bytes[dataOffset + 5] << 8) |
    (bytes[dataOffset + 6] << 16) |
    (bytes[dataOffset + 7] << 24);

  // Duration = dataSize / byteRate
  const duration = dataSize / byteRate;
  return duration;
}

/**
 * Split a WAV blob into chunks of approximately maxDurationSeconds each,
 * with overlapDuration seconds of overlap between consecutive chunks.
 * Returns an array of WAV blobs, each with proper WAV headers.
 */
export function splitWavIntoChunks(
  wavBlob: Blob,
  maxDurationSeconds: number = 25,
  overlapSeconds: number = 1
): Promise<Blob[]> {
  return webmToWav(wavBlob).then((wavBlob) => {
    const arrayBuffer = wavBlob.arrayBuffer();
    return arrayBuffer.then((buffer) => {
      const bytes = new Uint8Array(buffer);

      // Parse WAV header to get format info
      const sampleRate =
        bytes[24] | (bytes[25] << 8) | (bytes[26] << 16) | (bytes[27] << 24);
      const channels = bytes[22] | (bytes[23] << 8);
      const bitDepth = bytes[34] | (bytes[35] << 8);
      const byteRate =
        bytes[28] | (bytes[29] << 8) | (bytes[30] << 16) | (bytes[31] << 24);

      // Find data chunk
      let dataOffset = 36;
      while (dataOffset < bytes.length - 8) {
        if (
          bytes[dataOffset] === 0x64 &&
          bytes[dataOffset + 1] === 0x61 &&
          bytes[dataOffset + 2] === 0x74 &&
          bytes[dataOffset + 3] === 0x61
        ) {
          break;
        }
        dataOffset += 8;
      }

      const dataStart = dataOffset + 8; // Skip "data" + size fields
      const dataSize =
        bytes[dataOffset + 4] |
        (bytes[dataOffset + 5] << 8) |
        (bytes[dataOffset + 6] << 16) |
        (bytes[dataOffset + 7] << 24);

      const samplesPerChunk = Math.floor(
        (maxDurationSeconds * sampleRate) / (channels * (bitDepth / 8))
      );
      const samplesPerOverlap = Math.floor(
        (overlapSeconds * sampleRate) / (channels * (bitDepth / 8))
      );

      const totalSamples = dataSize / (bitDepth / 8) / channels;
      const numChunks = Math.ceil(totalSamples / samplesPerChunk);

      const chunks: Blob[] = [];

      for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
        const startSample = Math.max(
          0,
          chunkIndex * samplesPerChunk -
            (chunkIndex > 0 ? samplesPerOverlap : 0)
        );
        const endSample = Math.min(
          totalSamples,
          startSample + samplesPerChunk
        );

        const chunkSampleCount = endSample - startSample;
        const chunkByteSize =
          chunkSampleCount * channels * (bitDepth / 8);

        // Build WAV header for this chunk
        const chunkHeader = createWavHeader(
          chunkByteSize,
          sampleRate,
          channels,
          bitDepth
        );

        // Copy PCM data for this chunk
        const chunkDataStart = dataStart + startSample * channels * (bitDepth / 8);
        const chunkDataEnd = dataStart + chunkSampleCount * channels * (bitDepth / 8);

        const chunkBuffer = new Uint8Array(
          chunkHeader.length + chunkByteSize
        );
        chunkBuffer.set(chunkHeader, 0);
        chunkBuffer.set(
          new Uint8Array(buffer.slice(dataStart, chunkDataEnd)),
          chunkHeader.length
        );

        chunks.push(new Blob([chunkBuffer], { type: "audio/wav" }));
      }

      return chunks;
    });
  });
}

/**
 * Create a WAV file header (RIFF format).
 *
 * @param dataSize - Size of PCM data in bytes
 * @param sampleRate - Sample rate in Hz (e.g., 16000)
 * @param channels - Number of channels (1 = mono, 2 = stereo)
 * @param bitDepth - Bits per sample (16 for PCM)
 */
export function createWavHeader(
  dataSize: number,
  sampleRate: number,
  channels: number,
  bitDepth: number
): Uint8Array {
  const byteRate = sampleRate * channels * (bitDepth / 8);
  const blockAlign = channels * (bitDepth / 8);
  const totalSize = 36 + dataSize;

  const header = new Uint8Array(44);

  // RIFF header
  header[0] = 0x52; // 'R'
  header[1] = 0x49; // 'I'
  header[2] = 0x46; // 'F'
  header[3] = 0x46; // 'F'

  // File size
  header[4] = totalSize & 0xff;
  header[5] = (totalSize >> 8) & 0xff;
  header[6] = (totalSize >> 16) & 0xff;
  header[7] = (totalSize >> 24) & 0xff;

  // WAVE header
  header[8] = 0x57; // 'W'
  header[9] = 0x41; // 'A'
  header[10] = 0x56; // 'V'
  header[11] = 0x45; // 'E'

  // fmt chunk
  header[12] = 0x66; // 'f'
  header[13] = 0x6d; // 'm'
  header[14] = 0x74; // 't'
  header[15] = 0x20; // ' '

  // fmt chunk size (16 for PCM)
  header[16] = 0x10;
  header[17] = 0x00;
  header[18] = 0x00;
  header[19] = 0x00;

  // Audio format (1 = PCM)
  header[20] = 0x01;
  header[21] = 0x00;

  // Number of channels
  header[22] = channels & 0xff;
  header[23] = (channels >> 8) & 0xff;

  // Sample rate
  header[24] = sampleRate & 0xff;
  header[25] = (sampleRate >> 8) & 0xff;
  header[26] = (sampleRate >> 16) & 0xff;
  header[27] = (sampleRate >> 24) & 0xff;

  // Byte rate
  header[28] = byteRate & 0xff;
  header[29] = (byteRate >> 8) & 0xff;
  header[30] = (byteRate >> 16) & 0xff;
  header[31] = (byteRate >> 24) & 0xff;

  // Block align
  header[32] = blockAlign & 0xff;
  header[33] = (blockAlign >> 8) & 0xff;

  // Bits per sample
  header[34] = bitDepth & 0xff;
  header[35] = (bitDepth >> 8) & 0xff;

  // data chunk header
  header[36] = 0x64; // 'd'
  header[37] = 0x61; // 'a'
  header[38] = 0x74; // 't'
  header[39] = 0x61; // 'a'

  // Data size
  header[40] = dataSize & 0xff;
  header[41] = (dataSize >> 8) & 0xff;
  header[42] = (dataSize >> 16) & 0xff;
  header[43] = (dataSize >> 24) & 0xff;

  return header;
}
