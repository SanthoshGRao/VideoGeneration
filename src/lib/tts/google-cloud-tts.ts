import { badRequest } from "@/lib/api/errors";
import type { VoicePersonaConfig } from "@/lib/tts/voices";

/* ------------------------------------------------------------------ */
/*  Gemini TTS via generateContent (primary)                          */
/* ------------------------------------------------------------------ */

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

function getApiKey(): string {
  const key = process.env.GOOGLE_AI_API_KEY ?? process.env.GOOGLE_CLOUD_API_KEY;
  if (!key?.trim()) {
    throw badRequest("Google AI API key not configured.");
  }
  return key.trim();
}

function getGeminiModel(): string {
  return process.env.GOOGLE_TTS_MODEL ?? "gemini-2.5-pro-preview-tts";
}

function parsePcmSampleRate(mimeType: string | undefined): number {
  const match = mimeType?.match(/(?:rate|sample_rate)=(\d+)/i);
  return match ? Number(match[1]) : 24000;
}

function wrapPcmAsWav(pcmBuffer: Buffer, sampleRate: number): Buffer {
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * bitsPerSample / 8;
  const blockAlign = channels * bitsPerSample / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function normalizeGeminiAudio(data: string, mimeType: string | undefined): Buffer {
  const buffer = Buffer.from(data, "base64");
  if (mimeType?.includes("mpeg") || mimeType?.includes("mp3")) {
    return buffer;
  }

  return wrapPcmAsWav(buffer, parsePcmSampleRate(mimeType));
}

function prepareMixedLanguageTtsText(text: string): string {
  return text
    .replace(/ಈದು/g, "ಇದು")
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/[•*_#`]/g, " ")
    .replace(/\s*\n\s*/g, ". ")
    .replace(/\s+/g, " ")
    .replace(/\.{2,}/g, ".")
    .trim();
}

async function sanitizeAndNormalizeTextForTTS(
  text: string,
  languageCode: string,
  apiKey: string
): Promise<string> {
  let targetInstructions = "";
  if (languageCode.startsWith("en-")) {
    targetInstructions = "Translate any non-English text (such as Kannada, Hindi, Tamil, Telugu script, etc.) into standard, natural English words. For example, 'ಮೈಸೂರಿನಿಂದ ಕೇವಲ 25 ಕಿಲೋಮೀಟರ್' should become 'just 25 kilometers from Mysore'.";
  } else {
    targetInstructions = `The target language is ${languageCode}. You MUST transliterate all English words, abbreviations, place names, and property terms into the native script of ${languageCode}.
CRITICAL FOR PRONUNCIATION: Write the phonetic transliteration of the modern/English pronunciation, NOT the traditional local spelling. This ensures a modern Kannada-English mix accent.
For example in Kannada: 
- 'Bangalore' → 'ಬ್ಯಾಂಗ್ಲೂರ್' (NOT ಬೆಂಗಳೂರು)
- 'Mysore' → 'ಮೈಸೂರ್' (NOT ಮೈಸೂರು)
- 'premium' → 'ಪ್ರೀಮಿಯಮ್'
- 'farmland' → 'ಫಾರ್ಮ್ಲ್ಯಾಂಡ್'

IMPORTANT: Keep all numbers as Arabic numerals (40, 165, 2.22, 120). Do NOT convert numbers to native script numerals.
CRITICAL: The output must NOT contain any English alphabet characters (A-Z, a-z). All English words must be transliterated to native script phonetically. Only Arabic numerals (0-9) may remain.
Clean unspoken symbols or unsafe punctuation.`;
  }

  const prompt = `You are a text-to-speech text normalization assistant.
Rewrite the following narration script to be perfectly readable by a TTS voice model configured for language "${languageCode}".
Follow these rules:
1. ${targetInstructions}
2. Replace currency symbols (like "₹" or "$") with their spoken names (e.g. "Rupees").
3. Remove all emojis, hashtags, and special punctuation that cannot be spoken.
4. Keep all existing spoken words, meaning, script, and flow exactly. Output ONLY the rewritten text. Do not include any explanations, markdown formatting, or notes.

Text:
${text}`;

  console.warn(`[TTS] Normalizing text for language ${languageCode}...`);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{
        parts: [{ text: prompt }],
        role: "user"
      }],
      safetySettings: [
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
      ]
    })
  });

  if (!res.ok) {
    console.warn(`[TTS] Normalization API failed: ${res.status}`);
    return text;
  }
  const json = await res.json();
  const normalized = json.candidates?.[0]?.content?.parts?.[0]?.text;
  console.warn(`[TTS] Normalized result: ${normalized?.substring(0, 100)}...`);
  return normalized?.trim() || text;
}

/**
 * Synthesize speech using Google Gemini TTS (generateContent with AUDIO modality).
 * This provides high-fidelity, controllable speech synthesis with 30+ voices.
 */
async function synthesizeWithGemini(options: {
  text: string;
  voice: VoicePersonaConfig;
  speakingInstructions?: string;
  condensedSpeakingInstructions?: string;
}): Promise<{ buffer: Buffer; spokenText: string }> {
  const apiKey = getApiKey();
  const model = getGeminiModel();
  const voiceName = options.voice.geminiVoice ?? "Kore";

  console.log(`[TTS] Synthesizing with Gemini:`, {
    voiceName,
    geminiVoice: options.voice.geminiVoice,
    voiceLabel: options.voice.label,
    languageCode: options.voice.languageCode,
    textLength: options.text.length,
  });

  // Step 1: Pre-normalize text to native script for non-English languages
  // This prevents the mixed-script "OTHER" rejection from the TTS model
  let ttsText = prepareMixedLanguageTtsText(options.text);
  if (!options.voice.languageCode.startsWith("en-")) {
    const hasEnglish = /[a-zA-Z]{2,}/.test(ttsText);
    if (hasEnglish) {
      console.log(`[TTS] Pre-normalizing mixed-language text to ${options.voice.languageCode}...`);
      const normalized = prepareMixedLanguageTtsText(
        await sanitizeAndNormalizeTextForTTS(options.text, options.voice.languageCode, apiKey)
      );
      if (normalized.trim()) {
        ttsText = normalized;
        console.log(`[TTS] Pre-normalized text (${ttsText.length} chars): ${ttsText.substring(0, 100)}...`);
      }
    }
  }

  // Step 2: Build the request body with tiered fallback strategy
  // Tier 1: TTS model (stable name) + systemInstruction with FULL director's notes
  // Tier 2: TTS model (configured) + systemInstruction with FULL director's notes
  // Tier 3: TTS model + condensed inline style instructions
  // Tier 4: TTS model + plain text (no style guidance)
  const attempts: { label: string; mode: "system" | "inline" | "plain"; useModel: string }[] = [];

  if (options.speakingInstructions) {
    // Try systemInstruction with different model name variants
    // The stable name (gemini-2.5-pro-tts) may support features the preview doesn't
    if (model !== "gemini-2.5-pro-tts") {
      attempts.push({ label: "stable model + system instruction", mode: "system", useModel: "gemini-2.5-pro-tts" });
    }
    attempts.push({ label: "configured model + system instruction", mode: "system", useModel: model });
    // Condensed inline instructions as reliable fallback
    attempts.push({ label: "inline style", mode: "inline", useModel: model });
  }
  // Last resort: plain text
  attempts.push({ label: "plain text only", mode: "plain", useModel: model });

  for (const attempt of attempts) {
    console.log(`[TTS] Attempting TTS (${attempt.label}, model: ${attempt.useModel}, ${ttsText.length} chars)`);

    // Build contents based on mode
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let contents: any[];

    if (attempt.mode === "inline") {
      // Condensed instructions + script in one message
      const inlineInstructions = options.condensedSpeakingInstructions ?? options.speakingInstructions;
      const contentText = inlineInstructions
        ? [inlineInstructions, "", "---", "", ttsText].join("\n")
        : ttsText;
      contents = [{ parts: [{ text: contentText }], role: "user" }];
    } else {
      // Regular system or plain — just the script text in contents
      contents = [{ parts: [{ text: ttsText }], role: "user" }];
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = {
      contents,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
      safetySettings: [
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
      ],
    };

    // Add full systemInstruction with the director's notes
    if (attempt.mode === "system" && options.speakingInstructions) {
      body.systemInstruction = {
        parts: [{ text: options.speakingInstructions }],
      };
    }

    const url = `${GEMINI_ENDPOINT}/${attempt.useModel}:generateContent?key=${apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      let errorMsg = `Gemini TTS API error: ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson.error?.message) {
          errorMsg += ` - ${errJson.error.message}`;
        }
      } catch {
        errorMsg += ` - ${await res.text()}`;
      }
      console.warn(`[TTS] ${attempt.label} failed: ${errorMsg}`);
      // Try next attempt
      continue;
    }

    const json = await res.json();
    const candidates = json.candidates;

    if (!candidates?.[0]?.content?.parts) {
      const jsonStr = JSON.stringify(json);
      if (jsonStr.includes(`"finishReason":"OTHER"`)) {
        console.warn(`[TTS] Gemini returned OTHER (${attempt.label}), trying next attempt...`);
        continue;
      }
      console.warn(`[TTS] No audio content (${attempt.label}): ${jsonStr.substring(0, 200)}`);
      continue;
    }

    for (const part of candidates[0].content.parts) {
      if (part.inlineData?.mimeType?.startsWith("audio/")) {
        console.log(`[TTS] Success (${attempt.label})`);
        return {
          buffer: normalizeGeminiAudio(part.inlineData.data, part.inlineData.mimeType),
          spokenText: options.text,
        };
      }
    }

    console.warn(`[TTS] Response had no audio data (${attempt.label})`);
  }

  throw new Error(`Gemini TTS failed after all attempts. Text preview: ${ttsText.substring(0, 200)}`);
}

/* ------------------------------------------------------------------ */
/*  Cloud TTS v1 (legacy fallback)                                    */
/* ------------------------------------------------------------------ */

const CLOUD_TTS_ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";

async function synthesizeWithCloudTTS(options: {
  text: string;
  voice: VoicePersonaConfig;
}): Promise<Buffer> {
  const apiKey = getApiKey();
  const voiceName =
    options.voice.cloudVoiceName ??
    (options.voice.languageCode === "kn-IN"
      ? "kn-IN-Wavenet-A"
      : options.voice.languageCode === "hi-IN"
        ? "hi-IN-Wavenet-A"
        : "en-US-Wavenet-D");

  const body = {
    input: { text: options.text },
    voice: {
      languageCode: options.voice.languageCode,
      name: voiceName,
    },
    audioConfig: {
      audioEncoding: "MP3",
      sampleRateHertz: 24000,
    },
  };

  const res = await fetch(`${CLOUD_TTS_ENDPOINT}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const json = (await res.json()) as {
    audioContent?: string;
    error?: { message?: string };
  };

  if (!res.ok || !json.audioContent) {
    throw new Error(
      json.error?.message ?? `Cloud TTS failed (${res.status})`
    );
  }

  return Buffer.from(json.audioContent, "base64");
}

/* ------------------------------------------------------------------ */
/*  Public API                                                         */
/* ------------------------------------------------------------------ */

export type SynthesizeOptions = {
  text: string;
  voice: VoicePersonaConfig;
  speakingInstructions?: string;
  condensedSpeakingInstructions?: string;
};

/**
 * Synthesize speech using Google Gemini TTS.
 */
export async function synthesizeGoogleSpeech(
  options: SynthesizeOptions
): Promise<Buffer> {
  // Try Gemini TTS exclusively since Cloud TTS is blocked on the project
  return (await synthesizeWithGemini(options)).buffer;
}

export async function synthesizeGoogleSpeechWithMetadata(
  options: SynthesizeOptions
): Promise<{ buffer: Buffer; spokenText: string }> {
  return await synthesizeWithGemini(options);
}
