export type VoicePersonaConfig = {
  label: string;
  languageCode: string;
  /** OpenAI TTS voice name (legacy fallback) */
  gptVoice: "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer" | "ash" | "coral" | "sage" | "ballad";
  /** The provider to use for audio generation */
  provider: "google" | "openai" | "edge";
  /** Microsoft Edge TTS voice ID, used when provider is 'edge' */
  edgeVoiceId?: string;
  /** Google Gemini TTS voice name (e.g. "Kore", "Puck", "Charon") */
  geminiVoice?: string;
  /** Google Cloud TTS voice name fallback (e.g. "en-US-Wavenet-D") */
  cloudVoiceName?: string;
  prompt: string;
  description: string;
  gender: "male" | "female" | "neutral";
  category: string;
  avatarId?: string;
};

type VoiceGender = VoicePersonaConfig["gender"];

export const TTS_LANGUAGES = [
  { label: "Kannada", code: "kn-IN" },
  { label: "English (US)", code: "en-US" },
  { label: "English (UK)", code: "en-GB" },
  { label: "English (India)", code: "en-IN" },
  { label: "Hindi", code: "hi-IN" },
] as const;

/**
 * All available Gemini TTS voices.
 * These work with any language via the Gemini 2.5 Flash TTS model.
 */
export const GEMINI_VOICES = [
  { name: "Achernar", gender: "female", tone: "Rich, resonant" },
  { name: "Achird", gender: "male", tone: "Bright, cheerful" },
  { name: "Algenib", gender: "male", tone: "Strong, confident" },
  { name: "Algieba", gender: "male", tone: "Smooth, soothing" },
  { name: "Alnilam", gender: "male", tone: "Narrative, storytelling" },
  { name: "Aoede", gender: "female", tone: "Melodic, elegant" },
  { name: "Autonoe", gender: "female", tone: "Gentle, calming" },
  { name: "Callirrhoe", gender: "female", tone: "Crisp, articulate" },
  { name: "Charon", gender: "male", tone: "Deep, authoritative" },
  { name: "Despina", gender: "female", tone: "Lively, engaging" },
  { name: "Enceladus", gender: "male", tone: "Deep, cinematic" },
  { name: "Erinome", gender: "female", tone: "Soft, intimate" },
  { name: "Fenrir", gender: "male", tone: "Bold, powerful" },
  { name: "Gacrux", gender: "female", tone: "Warm, approachable" },
  { name: "Iapetus", gender: "male", tone: "Dramatic, intense" },
  { name: "Kore", gender: "female", tone: "Warm, friendly" },
  { name: "Laomedeia", gender: "female", tone: "Refined, polished" },
  { name: "Leda", gender: "female", tone: "Clear, professional" },
  { name: "Orus", gender: "male", tone: "Calm, measured" },
  { name: "Pulcherrima", gender: "female", tone: "Luxurious, premium" },
  { name: "Puck", gender: "male", tone: "Energetic, youthful" },
  { name: "Rasalgethi", gender: "male", tone: "Trustworthy, sincere" },
  { name: "Sadachbia", gender: "male", tone: "Friendly, casual" },
  { name: "Sadaltager", gender: "male", tone: "Formal, executive" },
  { name: "Schedar", gender: "male", tone: "Vibrant, dynamic" },
  { name: "Sulafat", gender: "female", tone: "Warm, maternal" },
  { name: "Umbriel", gender: "male", tone: "Mysterious, deep" },
  { name: "Vindemiatrix", gender: "female", tone: "Sophisticated, classy" },
  { name: "Zephyr", gender: "female", tone: "Light, airy" },
  { name: "Zubenelgenubi", gender: "male", tone: "Neutral, versatile" },
] as const;

function resolveLanguage(languageCode: string | undefined) {
  return TTS_LANGUAGES.find((language) => language.code === languageCode) ?? TTS_LANGUAGES[0];
}

function fallbackGptVoice(gender: VoiceGender): VoicePersonaConfig["gptVoice"] {
  if (gender === "male") return "onyx";
  if (gender === "female") return "coral";
  return "alloy";
}

export function createGeminiVoicePersona(
  voiceName: string,
  languageCode?: string
): VoicePersonaConfig | null {
  const voice = GEMINI_VOICES.find((item) => item.name === voiceName);
  if (!voice) return null;

  const language = resolveLanguage(languageCode);
  return {
    label: `${voice.name} - ${language.label}`,
    languageCode: language.code,
    gptVoice: fallbackGptVoice(voice.gender),
    provider: "google",
    geminiVoice: voice.name,
    description: voice.tone,
    gender: voice.gender,
    category: "Gemini",
    prompt: `Speak in ${language.label} with a natural real-estate narration tone.`,
  };
}

export const VOICE_PERSONAS: Record<string, VoicePersonaConfig> = {
  /* ===== Kannada Voices (Google Gemini) ===== */
  "Kannada Male Professional": {
    label: "Kannada Male Professional",
    languageCode: "kn-IN",
    gptVoice: "ash",
    provider: "google",
    geminiVoice: "Charon",
    edgeVoiceId: "kn-IN-GaganNeural",
    description: "Professional property consultant — deep, authoritative",
    gender: "male",
    category: "Professional",
    prompt: "Speak in natural Kannada with clear, professional real-estate narration. Use a confident, authoritative tone. Mix English property terms naturally.",
  },
  "Kannada Female Professional": {
    label: "Kannada Female Professional",
    languageCode: "kn-IN",
    gptVoice: "coral",
    provider: "google",
    geminiVoice: "Kore",
    edgeVoiceId: "kn-IN-SapnaNeural",
    description: "Premium real estate presenter — warm, friendly",
    gender: "female",
    category: "Professional",
    prompt: "Speak in warm Kannada with engaging real-estate tone. Be enthusiastic and welcoming. Mix English property terms naturally.",
  },
  "Kannada Friendly Agent": {
    label: "Kannada Friendly Agent",
    languageCode: "kn-IN",
    gptVoice: "echo",
    provider: "google",
    geminiVoice: "Puck",
    edgeVoiceId: "kn-IN-GaganNeural",
    description: "Local conversational — energetic, youthful",
    gender: "male",
    category: "Conversational",
    prompt: "Speak in a friendly, conversational Kannada tone for local real estate. Be energetic and approachable.",
  },
  "Kannada Luxury Narrator": {
    label: "Kannada Luxury Narrator",
    languageCode: "kn-IN",
    gptVoice: "sage",
    provider: "google",
    geminiVoice: "Aoede",
    edgeVoiceId: "kn-IN-SapnaNeural",
    description: "Premium villa/land showcase — elegant, melodic",
    gender: "female",
    category: "Luxury",
    prompt: "Speak in an elegant, premium Kannada tone suited for luxury villas and lands. Be sophisticated and refined.",
  },
  "Kannada Investment Advisor": {
    label: "Kannada Investment Advisor",
    languageCode: "kn-IN",
    gptVoice: "onyx",
    provider: "google",
    geminiVoice: "Fenrir",
    edgeVoiceId: "kn-IN-GaganNeural",
    description: "Analytical investment style — bold, powerful",
    gender: "male",
    category: "Corporate",
    prompt: "Speak in a confident, analytical Kannada tone for property investments. Be authoritative and persuasive.",
  },

  /* ===== Hindi Voices (Google Gemini) ===== */
  "Hindi Male Professional": {
    label: "Hindi Male Professional",
    languageCode: "hi-IN",
    gptVoice: "ash",
    provider: "google",
    geminiVoice: "Achernar",
    edgeVoiceId: "hi-IN-MadhurNeural",
    description: "Professional property consultant — rich, resonant",
    gender: "male",
    category: "Professional",
    prompt: "Speak in clear, professional Hindi for real estate marketing. Be confident and trustworthy.",
  },
  "Hindi Female Professional": {
    label: "Hindi Female Professional",
    languageCode: "hi-IN",
    gptVoice: "coral",
    provider: "google",
    geminiVoice: "Leda",
    edgeVoiceId: "hi-IN-SwaraNeural",
    description: "Premium real estate presenter — clear, professional",
    gender: "female",
    category: "Professional",
    prompt: "Speak in warm, professional Hindi for real estate marketing. Be engaging and trustworthy.",
  },
  "Hindi + English Realtor": {
    label: "Hindi + English Realtor",
    languageCode: "hi-IN",
    gptVoice: "nova",
    provider: "google",
    geminiVoice: "Despina",
    edgeVoiceId: "hi-IN-SwaraNeural",
    description: "Modern bilingual agent — lively, engaging",
    gender: "female",
    category: "Conversational",
    prompt: "Speak in Hindi with natural English property terms. Be modern, relatable and enthusiastic.",
  },

  /* ===== English Voices (Google Gemini) ===== */
  "Professional Male (US)": {
    label: "Professional Male (US)",
    languageCode: "en-US",
    gptVoice: "ash",
    provider: "google",
    geminiVoice: "Orus",
    description: "Confident American male — calm, measured",
    gender: "male",
    category: "Professional",
    prompt: "Speak in a confident, professional American male voice for luxury real estate.",
  },
  "Professional Female (US)": {
    label: "Professional Female (US)",
    languageCode: "en-US",
    gptVoice: "coral",
    provider: "google",
    geminiVoice: "Laomedeia",
    description: "Confident American female — refined, polished",
    gender: "female",
    category: "Professional",
    prompt: "Speak in a confident, professional American female voice.",
  },
  "Friendly Female (US)": {
    label: "Friendly Female (US)",
    languageCode: "en-US",
    gptVoice: "nova",
    provider: "google",
    geminiVoice: "Achird",
    description: "Upbeat social video voice — bright, cheerful",
    gender: "female",
    category: "Conversational",
    prompt: "Speak in a friendly, upbeat American female voice for real estate social video.",
  },
  "Sophisticated British Narrator": {
    label: "Sophisticated British Narrator",
    languageCode: "en-GB",
    gptVoice: "ballad",
    provider: "google",
    geminiVoice: "Alnilam",
    description: "Refined British English — narrative, storytelling",
    gender: "male",
    category: "Luxury",
    prompt: "Speak in a refined British English tone suited for premium property marketing. Be elegant and sophisticated.",
  },
  "Luxury Property Expert": {
    label: "Luxury Property Expert",
    languageCode: "en-US",
    gptVoice: "sage",
    provider: "google",
    geminiVoice: "Pulcherrima",
    description: "Elegant, high-end tone — luxurious, premium",
    gender: "female",
    category: "Luxury",
    prompt: "Speak in an elegant, sophisticated voice for multi-million dollar listings.",
  },
  "Documentary Narrator": {
    label: "Documentary Narrator",
    languageCode: "en-US",
    gptVoice: "fable",
    provider: "google",
    geminiVoice: "Enceladus",
    description: "Storytelling and engaging — deep, cinematic",
    gender: "male",
    category: "Storytelling",
    prompt: "Speak in an engaging, narrative style like a property documentary. Be immersive and captivating.",
  },
  "Young Influencer": {
    label: "Young Influencer",
    languageCode: "en-US",
    gptVoice: "echo",
    provider: "google",
    geminiVoice: "Puck",
    description: "Energetic and relatable — youthful",
    gender: "male",
    category: "Social Media",
    prompt: "Speak with high energy for TikTok/Reels style property tours.",
  },
  "YouTube Shorts Host": {
    label: "YouTube Shorts Host",
    languageCode: "en-US",
    gptVoice: "nova",
    provider: "google",
    geminiVoice: "Schedar",
    description: "Fast-paced and upbeat — vibrant, dynamic",
    gender: "female",
    category: "Social Media",
    prompt: "Speak in a fast-paced, highly engaging tone for YouTube shorts.",
  },
  "Corporate Presenter": {
    label: "Corporate Presenter",
    languageCode: "en-US",
    gptVoice: "onyx",
    provider: "google",
    geminiVoice: "Sadaltager",
    description: "Formal and authoritative — executive",
    gender: "male",
    category: "Corporate",
    prompt: "Speak in a formal, authoritative tone for commercial real estate.",
  },
  "NRI Property Consultant": {
    label: "NRI Property Consultant",
    languageCode: "en-IN",
    gptVoice: "ballad",
    provider: "google",
    geminiVoice: "Gacrux",
    description: "Global Indian accent — warm, approachable",
    gender: "male",
    category: "Professional",
    prompt: "Speak in a global Indian English accent tailored for NRI investors. Be professional yet relatable.",
  },
};

export const VOICE_PERSONA_LABELS = Object.keys(VOICE_PERSONAS);

/**
 * Build Vertex-style speaking instructions for the Gemini TTS model.
 * These instructions guide tone, pacing, emphasis, and delivery style.
 */
export function buildSpeakingInstructions(voice: VoicePersonaConfig): string {
  return `# AUDIO PROFILE
You are a charismatic, youthful, and energetic Kannada voice-over artist recording a promotional advertisement. Your voice archetype is: bright, smiling, and confident — like a popular local brand ambassador from Mysore.

# THE SCENE
You are in a professional recording studio, recording an upbeat promotional video for social media (Instagram Reels, YouTube Shorts). The energy is high. Upbeat background music is playing. The audience is local Kannada-speaking viewers.

### DIRECTOR'S NOTES

* Language Delivery: Fluent Kannada with clear pronunciation. If English words appear, read them naturally with a Kannada-speaking rhythm. Do not over-accent or dramatize unnecessarily.

* Numbers: Always speak numbers in English (e.g. "40 kilometers", "2.22 acres", "120 trees"). Do NOT translate numbers into Kannada. Keep them sounding natural and modern.

* Place Names & Modern Words: Use modern, casual pronunciations — say "Bangalore" not "Bengaluru", "Mysore" not "Mysuru". Pronounce English loanwords (like "premium", "farmland", "road access") naturally with a modern Kannada-English mix accent, like how young educated locals actually speak.

* Only Read What Is Written: Do not add, explain, translate, improvise, or include headings. Read only the exact script text provided.

* Vocal Tone: Bright, friendly, confident, and energetic. The voice should feel like a person smiling while speaking — warm, inviting, and positive.

* Rhythm: Smooth and lively Kannada flow with a slight bounce. Keep transitions natural with no awkward pauses or dead air.

* Pace: Energetic but understandable. Maintain a fast promotional pace, matching upbeat background music, but do not rush important product or brand names.

* Dynamics: Strong projection without shouting. Use punchy consonants and slightly stretch exciting words naturally, especially words that express freshness, happiness, surprise, or excitement.

* Emotion: The delivery should feel cheerful, trustworthy, and convincing — like a modern local brand ad made for Mysore audiences.

* Brand/Product Words: Read brand names, product names, contact numbers, and website details clearly and slightly slower for better recall.

### SAMPLE CONTEXT

This voice style is ideal for Kannada-English mix Instagram reels, product ads, gym promos, home-care product videos, event announcements, and energetic local business commercials. The voice should sound charismatic, smiling, youthful, and promotional while still being clear and natural.`;
}

/**
 * Build the inline speaking instructions for TTS.
 * This is the exact director's notes that work on Vertex AI.
 * Kept under ~1500 chars to fit within the TTS model's inline context limit.
 */
export function buildCondensedSpeakingInstructions(voice: VoicePersonaConfig): string {
  return `### DIRECTOR'S NOTES

* Language Delivery: Fluent Kannada with clear pronunciation. If English words appear, read them naturally with a Kannada-speaking rhythm. Do not over-accent or dramatize unnecessarily.

* Only Read What Is Written: Do not add, explain, translate, improvise, or include headings. Read only the exact script text provided.

* Vocal Tone: Bright, friendly, confident, and energetic. The voice should feel like a person smiling while speaking — warm, inviting, and positive.

* Rhythm: Smooth and lively Kannada flow with a slight bounce. Keep transitions natural with no awkward pauses or dead air.

* Pace: Energetic but understandable. Maintain a fast promotional pace, matching upbeat background music, but do not rush important product or brand names.

* Dynamics: Strong projection without shouting. Use punchy consonants and slightly stretch exciting words naturally, especially words that express freshness, happiness, surprise, or excitement.

* Place Names & Accent: Speak with a modern Kannada-English mix accent like young educated locals. Pronounce place names with modern casual English style (e.g. "Bangalore" not "Bengaluru", "Mysore" not "Mysuru") and keep English loanwords sounding natural.

* Emotion: The delivery should feel cheerful, trustworthy, and convincing — like a modern local brand ad made for Mysuru audiences.

* Brand/Product Words: Read brand names, product names, contact numbers, and website details clearly and slightly slower for better recall.

### SAMPLE CONTEXT

This voice style is ideal for Kannada-English mix Instagram reels, product ads, gym promos, home-care product videos, event announcements, and energetic local business commercials. The voice should sound charismatic, smiling, youthful, and promotional while still being clear and natural.`;
}

export function resolveVoicePersona(persona: string, languageCode?: string): VoicePersonaConfig {
  console.log(`[VOICE_RESOLUTION] Resolving persona:`, {
    persona,
    languageCode,
    isInVoicePersonas: persona in VOICE_PERSONAS
  });
  
  // First try predefined personas
  if (persona in VOICE_PERSONAS) {
    console.log(`[VOICE_RESOLUTION] Found in VOICE_PERSONAS:`, persona);
    return VOICE_PERSONAS[persona];
  }
  
  // Then try creating a Gemini voice persona
  const geminiPersona = createGeminiVoicePersona(persona, languageCode);
  if (geminiPersona) {
    console.log(`[VOICE_RESOLUTION] Created Gemini persona:`, geminiPersona.label);
    return geminiPersona;
  }
  
  // Last resort - log warning and return default
  console.warn(`[VOICE_RESOLUTION] Persona not found, using fallback: ${persona}. Available personas:`, Object.keys(VOICE_PERSONAS));
  return VOICE_PERSONAS["Kannada Male Professional"];
}
