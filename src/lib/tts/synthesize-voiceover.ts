import { synthesizeGoogleSpeechWithMetadata } from "@/lib/tts/google-cloud-tts";
import { synthesizeEdgeSpeech } from "@/lib/tts/edge-tts";
import { alignWithGeminiStt } from "@/lib/tts/gemini-stt-align";
import { estimateMp3DurationMs } from "@/lib/tts/mp3-duration";
import { splitAuthoredSubtitlePhrases } from "@/lib/subtitles/phrases";
import {
  buildSentencesFromWords,
  type AudioSyncData,
  type SubtitlePhrase,
} from "@/lib/tts/types";
import type { VoicePersonaConfig } from "@/lib/tts/voices";
import { buildSpeakingInstructions, buildCondensedSpeakingInstructions } from "@/lib/tts/voices";

export type SynthesizeResult = {
  audioBuffer: Buffer;
  durationMs: number;
  sync: AudioSyncData;
  ttsProvider: "google" | "edge";
};

function isWav(buffer: Buffer): boolean {
  return buffer.length >= 44 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WAVE";
}

function getWavData(buffer: Buffer): Buffer | null {
  if (!isWav(buffer)) return null;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkId === "data") return buffer.subarray(dataStart, dataStart + chunkSize);
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return null;
}

function concatAudioBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length <= 1) return buffers[0] ?? Buffer.alloc(0);
  if (!buffers.every(isWav)) return Buffer.concat(buffers);

  const first = buffers[0];
  const dataChunks = buffers.map(getWavData);
  if (dataChunks.some((chunk) => !chunk)) return Buffer.concat(buffers);

  const data = Buffer.concat(dataChunks as Buffer[]);
  const header = Buffer.from(first.subarray(0, 44));
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function estimateWavDurationMs(buffer: Buffer): number {
  const data = getWavData(buffer);
  if (!data) return 0;
  const sampleRate = buffer.readUInt32LE(24);
  const byteRate = buffer.readUInt32LE(28);
  if (!sampleRate || !byteRate) return 0;
  return Math.round((data.length / byteRate) * 1000);
}

function estimateAudioDurationMs(buffer: Buffer): number {
  if (isWav(buffer)) return estimateWavDurationMs(buffer);
  return estimateMp3DurationMs(buffer);
}

function subtitlePhrasesFromGeminiSrt(
  anchors: { text: string; start: number; end: number }[],
  authoredPhrases: SubtitlePhrase[]
): SubtitlePhrase[] {
  return anchors.map((anchor, index) => ({
    id: authoredPhrases[index]?.id ?? `phrase-${index}`,
    display: anchor.text,
    spoken: authoredPhrases[index]?.spoken ?? anchor.text,
    start: anchor.start,
    end: anchor.end,
  }));
}

/* ------------------------------------------------------------------ */
/*  Concurrency helper                                                 */
/* ------------------------------------------------------------------ */

async function runWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < tasks.length) {
      const index = nextIndex++;
      results[index] = await tasks[index]();
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, tasks.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

/**
 * Synthesize a single chunk of audio using Google Gemini TTS exclusively.
 */
async function synthesizeChunk(
  text: string,
  voice: VoicePersonaConfig,
  speakingInstructions?: string,
  condensedSpeakingInstructions?: string
): Promise<{ buffer: Buffer; provider: "google"; spokenText: string }> {
  const { buffer, spokenText } = await synthesizeGoogleSpeechWithMetadata({
    text,
    voice,
    speakingInstructions,
    condensedSpeakingInstructions,
  });
  return { buffer, provider: "google", spokenText };
}

async function synthesizeGeminiOnlyText(
  text: string,
  voice: VoicePersonaConfig,
  speakingInstructions?: string,
  condensedSpeakingInstructions?: string
): Promise<{ buffers: Buffer[]; spokenTexts: string[] }> {
  const safeText = text.replace(/ಈದು/g, "ಇದು");

  const repairCandidates = (value: string): string[] => {
    const candidates = [
      value,
      value.replace(/^ಇದು\s+/i, ""),
      `ಇಲ್ಲಿ ${value}`, // Helps Gemini accept short fragments by adding context
    ];
    return [...new Set(candidates.map((candidate) => candidate.trim()).filter(Boolean))];
  };

  try {
    const result = await synthesizeChunk(safeText, voice, speakingInstructions, condensedSpeakingInstructions);
    return { buffers: [result.buffer], spokenTexts: [safeText] };
  } catch (error) {
    // If it fails, try the repair candidates (e.g., stripping prefixes) on the full text
    for (const candidate of repairCandidates(safeText).slice(1)) {
      try {
        const result = await synthesizeChunk(candidate, voice, speakingInstructions, condensedSpeakingInstructions);
        console.warn(`[TTS] Gemini accepted repaired phrase: ${candidate}`);
        return { buffers: [result.buffer], spokenTexts: [candidate] };
      } catch {
        // Try the next Gemini-only repair candidate.
      }
    }

    throw new Error(
      `Gemini TTS refused phrase after cleanup: ${safeText.slice(0, 220)}. ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function synthesizeAuthoredScript(
  phrases: SubtitlePhrase[],
  voice: VoicePersonaConfig,
  speakingInstructions?: string,
  condensedSpeakingInstructions?: string
): Promise<{ buffer: Buffer; provider: "google"; spokenText: string; authoredPhrases: SubtitlePhrase[] }> {
  const spokenPhrases = phrases.map((phrase) => ({
    ...phrase,
    spoken: phrase.display,
  }));

  const chunkTexts: string[] = [];
  let current = "";
  for (const phrase of spokenPhrases) {
    const next = current ? `${current}\n${phrase.display}` : phrase.display;
    if (current && next.length > 3500) {
      chunkTexts.push(current);
      current = phrase.display;
    } else {
      current = next;
    }
  }
  if (current) chunkTexts.push(current);

  console.log(`[TTS] Synthesizing ${chunkTexts.length} chunks (parallel, max 3 concurrent)`);
  const startTime = Date.now();

  // Process chunks in parallel batches (up to 3 concurrent) for speed
  const tasks = chunkTexts.map((chunkText, index) => async () => {
    try {
      return await synthesizeGeminiOnlyText(chunkText, voice, speakingInstructions, condensedSpeakingInstructions);
    } catch (error) {
      throw new Error(
        `Gemini TTS failed on chunk ${index + 1}/${chunkTexts.length}: ${chunkText.slice(0, 180)}. ${error instanceof Error ? error.message : String(error)}`
      );
    }
  });

  const results = await runWithConcurrency(tasks, 3);

  const elapsed = Date.now() - startTime;
  console.log(`[TTS] All ${chunkTexts.length} chunks synthesized in ${elapsed}ms`);

  return {
    buffer: concatAudioBuffers(results.flatMap((result) => result.buffers)),
    provider: "google",
    spokenText: results.flatMap((result) => result.spokenTexts).join("\n"),
    authoredPhrases: spokenPhrases,
  };
}

async function buildAudioSync(
  audioBuffer: Buffer,
  authoredPhrases: SubtitlePhrase[] = [],
  scriptText?: string,
  languageCode?: string
): Promise<AudioSyncData> {
  const fileExtension = isWav(audioBuffer) ? "wav" : "mp3";
  const geminiSync = await alignWithGeminiStt({
    audioBuffer,
    fileExtension,
    phraseCount: authoredPhrases.length,
    scriptText,
    languageCode,
  });

  return {
    version: 1,
    words: geminiSync.words,
    sentences: buildSentencesFromWords(geminiSync.words),
    phrases: geminiSync.phrases,
    authoredPhrases: subtitlePhrasesFromGeminiSrt(geminiSync.phrases, authoredPhrases),
    syncSource: "google-stt",
  };
}

export async function synthesizeVoiceover(
  scriptText: string,
  voice: VoicePersonaConfig
): Promise<SynthesizeResult> {
  console.log(`[SYNTHESIZE_VOICEOVER] Starting synthesis:`, {
    voiceLabel: voice.label,
    geminiVoice: voice.geminiVoice,
    languageCode: voice.languageCode,
    textLength: scriptText.length,
    scriptPreview: scriptText.substring(0, 100)
  });

  // Build speaking instructions (Vertex-style)
  const speakingInstructions = buildSpeakingInstructions(voice);
  const condensedSpeakingInstructions = buildCondensedSpeakingInstructions(voice);
  console.log(`[SYNTHESIZE_VOICEOVER] Speaking instructions built (full: ${speakingInstructions.length}, condensed: ${condensedSpeakingInstructions.length} chars)`);
  
  const authoredPhrases = splitAuthoredSubtitlePhrases(scriptText);
  const phraseResult = await synthesizeAuthoredScript(
    authoredPhrases.length > 0 ? authoredPhrases : [{ id: "phrase-0", display: scriptText }],
    voice,
    speakingInstructions,
    condensedSpeakingInstructions
  );

  const audioBuffer = phraseResult.buffer;

  // Pass original script text and language to STT for reference-guided transcription
  const sync = await buildAudioSync(
    audioBuffer,
    phraseResult.authoredPhrases,
    scriptText,
    voice.languageCode
  );

  const actualDurationMs = estimateAudioDurationMs(audioBuffer);
  const durationMs = actualDurationMs > 0
    ? actualDurationMs
    : sync.words.length > 0
      ? Math.round(sync.words[sync.words.length - 1].end * 1000)
      : 10000;

  return { audioBuffer, durationMs, sync, ttsProvider: phraseResult.provider };
}
