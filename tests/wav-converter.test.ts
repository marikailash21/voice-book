import { describe, expect, it } from "vitest";
import { createWavHeader, getWavDuration } from "@/lib/ai/wav-converter";

describe("createWavHeader", () => {
  it("produces a valid 44-byte RIFF WAV header", () => {
    const header = createWavHeader(4400, 16000, 1, 16);
    expect(header.length).toBe(44);
  });

  it("writes correct RIFF and WAVE markers", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    // "RIFF"
    expect(header[0]).toBe(0x52);
    expect(header[1]).toBe(0x49);
    expect(header[2]).toBe(0x46);
    expect(header[3]).toBe(0x46);
    // "WAVE"
    expect(header[8]).toBe(0x57);
    expect(header[9]).toBe(0x41);
    expect(header[10]).toBe(0x56);
    expect(header[11]).toBe(0x45);
  });

  it("writes correct fmt chunk marker", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    expect(header[12]).toBe(0x66); // 'f'
    expect(header[13]).toBe(0x6d); // 'm'
    expect(header[14]).toBe(0x74); // 't'
    expect(header[15]).toBe(0x20); // ' '
  });

  it("writes PCM audio format (1)", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    expect(header[20]).toBe(0x01);
    expect(header[21]).toBe(0x00);
  });

  it("writes correct channel count", () => {
    const mono = createWavHeader(1000, 16000, 1, 16);
    expect(mono[22]).toBe(1);
    expect(mono[23]).toBe(0);

    const stereo = createWavHeader(1000, 16000, 2, 16);
    expect(stereo[22]).toBe(2);
    expect(stereo[23]).toBe(0);
  });

  it("writes correct sample rate (16000 Hz)", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    // little-endian: 16000 = 0x3E80
    expect(header[24]).toBe(0x80);
    expect(header[25]).toBe(0x3E);
    expect(header[26]).toBe(0x00);
    expect(header[27]).toBe(0x00);
  });

  it("writes correct byte rate (sampleRate * channels * bitDepth/8)", () => {
    // 16000 * 1 * 2 = 32000 = 0x7D00
    const header = createWavHeader(1000, 16000, 1, 16);
    expect(header[28]).toBe(0x00);
    expect(header[29]).toBe(0x7D);
    expect(header[30]).toBe(0x00);
    expect(header[31]).toBe(0x00);
  });

  it("writes correct block align (channels * bitDepth/8)", () => {
    const mono = createWavHeader(1000, 16000, 1, 16);
    expect(mono[32]).toBe(2);
    expect(mono[33]).toBe(0);

    const stereo = createWavHeader(1000, 16000, 2, 16);
    expect(stereo[32]).toBe(4);
    expect(stereo[33]).toBe(0);
  });

  it("writes correct bits per sample (16)", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    expect(header[34]).toBe(16);
    expect(header[35]).toBe(0);
  });

  it("writes correct data chunk marker", () => {
    const header = createWavHeader(1000, 16000, 1, 16);
    expect(header[36]).toBe(0x64); // 'd'
    expect(header[37]).toBe(0x61); // 'a'
    expect(header[38]).toBe(0x74); // 't'
    expect(header[39]).toBe(0x61); // 'a'
  });

  it("writes correct data size in little-endian", () => {
    const dataSize = 4400; // 0x1130
    const header = createWavHeader(dataSize, 16000, 1, 16);
    expect(header[40]).toBe(0x30); // low byte
    expect(header[41]).toBe(0x11);
    expect(header[42]).toBe(0x00);
    expect(header[43]).toBe(0x00);
  });

  it("computes correct total RIFF size (36 + dataSize)", () => {
    const dataSize = 4400;
    const totalSize = 36 + dataSize; // 4436
    const header = createWavHeader(dataSize, 16000, 1, 16);
    expect(header[4]).toBe(totalSize & 0xff);
    expect(header[5]).toBe((totalSize >> 8) & 0xff);
    expect(header[6]).toBe((totalSize >> 16) & 0xff);
    expect(header[7]).toBe((totalSize >> 24) & 0xff);
  });
});

describe("getWavDuration", () => {
  it("calculates duration from a valid WAV buffer", async () => {
    // Build a minimal valid WAV: 1 second of mono 16-bit PCM at 16000 Hz
    // dataSize = 16000 samples * 2 bytes = 32000
    // byteRate = 16000 * 1 * 2 = 32000
    // duration = 32000 / 32000 = 1 second
    const header = createWavHeader(32000, 16000, 1, 16);
    const pcmData = new Uint8Array(32000); // silence
    const wavBuffer = new Uint8Array(header.length + pcmData.length);
    wavBuffer.set(header, 0);
    wavBuffer.set(pcmData, header.length);

    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const duration = await getWavDuration(blob);
    expect(duration).toBeCloseTo(1.0, 2);
  });

  it("calculates duration for 2 seconds of audio", async () => {
    const header = createWavHeader(64000, 16000, 1, 16);
    const pcmData = new Uint8Array(64000);
    const wavBuffer = new Uint8Array(header.length + pcmData.length);
    wavBuffer.set(header, 0);
    wavBuffer.set(pcmData, header.length);

    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const duration = await getWavDuration(blob);
    expect(duration).toBeCloseTo(2.0, 2);
  });

  it("calculates duration for stereo audio", async () => {
    // Stereo 16-bit: byteRate = 16000 * 2 * 2 = 64000
    // 1 second = 64000 bytes of data
    const header = createWavHeader(64000, 16000, 2, 16);
    const pcmData = new Uint8Array(64000);
    const wavBuffer = new Uint8Array(header.length + pcmData.length);
    wavBuffer.set(header, 0);
    wavBuffer.set(pcmData, header.length);

    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const duration = await getWavDuration(blob);
    expect(duration).toBeCloseTo(1.0, 2);
  });

  it("throws on invalid WAV (missing RIFF header)", async () => {
    const blob = new Blob([new Uint8Array([0, 0, 0, 0])], { type: "audio/wav" });
    await expect(getWavDuration(blob)).rejects.toThrow("Invalid WAV file");
  });
});
