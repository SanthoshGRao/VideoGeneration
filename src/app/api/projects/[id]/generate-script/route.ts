import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db/prisma";
import { generateText } from "ai";
import { defaultModel } from "@/lib/ai/client";
import { extractFactsFromText } from "@/lib/ai/extract-facts";
import { requireProjectAccess } from "@/lib/auth/require-project";
import { handleRouteError, badRequest } from "@/lib/api/errors";
import { generateScriptBodySchema } from "@/lib/validations/upload";
import { trackEvent } from "@/lib/analytics/track";
import { getNextScriptBatchMeta, VARIATIONS } from "@/lib/scripts/versioning";
import {
  canGenerateScripts,
  createEnvelopeFromExtracted,
  parseEnvelope,
} from "@/lib/facts/envelope";
import { factSchema } from "@/lib/ai/extract-facts";

const LANGUAGE_INSTRUCTIONS: Record<string, string> = {
  english: `Write the script entirely in English.
Strict TTS-ready rules:
- Format all decimal numbers by writing them out with 'point' as text (e.g. '1.22' must be written as '1 point 22') to ensure correct pronunciation by text-to-speech engines. Do NOT use dot notation (like '1.22') in the script.
- Ensure the script is natural, conversational, and direct.`,

  kannada: `Write the script entirely in Kannada (ಕನ್ನಡ) — no English words except unavoidable proper nouns.
Strict TTS-ready rules:
- Format all decimal numbers by writing them out using the English word 'point' as text (e.g. '1.22' must be written as '1 point 22') to ensure correct pronunciation by text-to-speech engines. Do NOT use dot notation (like '1.22') in the script.
- Write other numbers in digits.`,

  kannada_english: `Write the script in a natural, highly engaging conversational hybrid mix of Kannada (ಕನ್ನಡ) and English (commonly known as Kanglish), roughly 50/50 mix.

Style Guidelines:
- Decimals: Format all decimal numbers by writing them out with the English word 'point' as text (e.g. '1.22' must be written as '1 point 22') to ensure correct pronunciation by text-to-speech engines. Do NOT use dot notation (like '1.22') in the script.
- Numbers/Quantities: Use English digits for measurements, sizes, prices, distances, and road widths (e.g. "30 feet road", "65 lakhs", "25 ಕಿಲೋಮೀಟರ್", "42 ತೆಂಗಿನ ಮರಗಳು").
- Technical/Legal property facts: Use English terms (e.g., "RTC available", "drip irrigation done", "borewell", "electricity available", "legal clarity", "smooth entry").
- Sentence Flow: Connect facts with natural conversational Kannada verbs and particles (e.g. "ಇದೆ", "ಕೇವಲ", "ಮಾಡಿ", "ಬಂದಿದೆ").
- Sentence Structure: Do NOT generate full English sentences. The overall sentence structure must be Kannada-driven, ending in Kannada verbs/particles (e.g. "ಇದೆ", "ಕೇವಲ", "ಮಾಡಿ", "ಬಂದಿದೆ"). Only embed English nouns, adjectives, or short phrases (like "entry smooth", "drip irrigation done", "maintenance easy", "water already sorted", "price per acre", "RTC available") inside the Kannada flow.
- Call to Action: Use a hybrid phrasing like "ಸೈಟ್ ವಿಸಿಟ್ ಗೇ WhatsApp ನಲ್ಲಿ D M ಮಾಡಿ" (Note: write "D M" with a space between D and M).

FEW-SHOT REFERENCE EXAMPLE:
If input details are:
"Location : 25 km from mysore.5 km from shooting Mahadevapura,from banglore 120 km,t Narsipura 28 km,Bannur 8 km plot size: 1.22acre Price : price 65 lakhs per acre (slightly negotiable) Road access : 30 feet road Water,electricity:1 borewell, Legal clarity: Rtc Property: general property Plantation: coconut 42 drip irrigation done"

Then you must generate these exact styles based on the variation selected.
IMPORTANT: The examples below are ONLY to demonstrate the linguistic style, grammar, and tone. DO NOT copy their short length. You MUST expand the content significantly to meet the requested target word count of the script.

For Variation Style "Premium + Clear facts | TTS-ready":
"1 point 22 acre coconut farmland, ಮೈಸೂರಿನಿಂದ 25 ಕಿಲೋಮೀಟರ್. ಶೂಟಿಂಗ್ ಮಹದೇವಪುರದಿಂದ ಕೇವಲ 5 ಕಿಲೋಮೀಟರ್. ಬೆಂಗಳೂರುದಿಂದ 120 ಕಿಲೋಮೀಟರ್, ಟಿ ನರಸೀಪುರ 28 ಕಿಲೋಮೀಟರ್, ಬನ್ನೂರು 8 ಕಿಲೋಮೀಟರ್. 30 feet road access ಇದೆ, entry smooth. Plantation ready, 42 ತೆಂಗಿನ ಮರಗಳು ಇದೆ. Drip irrigation done, maintenance easy. Water already sorted, 1 ಬೋರ್ವೆಲ್ ಇದೆ, electricity availability ಕೂಡ ಇದೆ. Legal clarity full clear, RTC available. Price per acre 65 lakhs, slightly negotiable, serious buyers only. ಸೈಟ್ ವಿಸಿಟ್ ಗೇ WhatsApp ನಲ್ಲಿ D M ಮಾಡಿ."

For Variation Style "Weekend farmhouse + Low maintenance | TTS-ready":
"ನಿಮಗೆ small size farmland ಬೇಕಾ, coconut plantation ಜೊತೆಗೆ calm farmhouse plan ಇದ್ರೆ ಇದು nice option. 1 point 22 acre land, Mysuru 25 ಕಿಲೋಮೀಟರ್. Shooting Mahadevapura 5 ಕಿಲೋಮೀಟರ್, Bannur 8 ಕಿಲೋಮೀಟರ್, T Narasipura 28 ಕಿಲೋಮೀಟರ್, Bangalore 120 ಕಿಲೋಮೀಟರ್. 30 feet road access ಇದೆ. 42 ತೆಂಗಿನ ಮರಗಳ plantation ಇದೆ. Drip irrigation done. Water tension ಇಲ್ಲ, 1 ಬೋರ್ವೆಲ್ ಇದೆ, electricity available. Documents clear, RTC available. Price per acre 65 lakhs, slightly negotiable. ಸೈಟ್ ವಿಸಿಟ್ ಗೇ WhatsApp ನಲ್ಲಿ D M ಮಾಡಿ."

For Variation Style "Urgent + Fast moving deal | TTS-ready":
"Fast moving coconut land deal near ಮೈಸೂರು. 1 point 22 acre land, location Mysuru 25 ಕಿಲೋಮೀಟರ್, Shooting Mahadevapura 5 ಕಿಲೋಮೀಟರ್, Bannur 8 ಕಿಲೋಮೀಟರ್. 30 feet road access already there. 42 ತೆಂಗಿನ ಮರಗಳು, drip irrigation done, ready setup. Water ready, 1 ಬೋರ್ವೆಲ್, electricity available. Legal side safe, RTC available. Price per acre 65 lakhs, slightly negotiable, serious buyers only. ಸೈಟ್ ವಿಸಿಟ್ ಗೇ WhatsApp ನಲ್ಲಿ D M ಮಾಡಿ."`,

  hindi_english: `Write the script in a natural, highly engaging conversational hybrid mix of Hindi (हिन्दी) and English (commonly known as Hinglish), roughly 50/50 mix.

Style Guidelines:
- Decimals: Format all decimal numbers by writing them out with the English word 'point' as text (e.g. '1.22' must be written as '1 point 22') to ensure correct pronunciation by text-to-speech engines. Do NOT use dot notation (like '1.22') in the script.
- Numbers/Quantities: Use English digits for measurements, sizes, prices, distances, and road widths (e.g. "30 feet road", "65 lakhs", "25 किलोमीटर", "42 नारियल के पेड़").
- Technical/Legal property facts: Use English terms (e.g., "RTC available", "drip irrigation done", "borewell", "electricity available", "legal clarity", "smooth entry").
- Sentence Flow: Connect facts with natural conversational Hindi verbs and particles.
- Sentence Structure: Do NOT generate full English sentences. The overall sentence structure must be Hindi-driven, ending in Hindi verbs/particles. Only embed English nouns, adjectives, or short phrases inside the Hindi flow.
- Call to Action: Use a hybrid phrasing like "साइट विजिट के लिए WhatsApp पर D M करें".`,
};

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { user } = await requireProjectAccess(id);

    let body = {};
    try {
      const raw = await request.json();
      body = generateScriptBodySchema.parse(raw);
    } catch {
      body = {};
    }

    const project = await prisma.project.findUnique({
      where: { id },
      include: { template: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const propertyData = project.propertyData as { rawText?: string } | null;
    const rawText = propertyData?.rawText?.trim() ?? "";

    let factsToUse: Record<string, unknown> | null = null;
    let envelope = parseEnvelope(project.validatedFacts);

    if (!project.extractedFacts) {
      if (!rawText) {
        throw badRequest("Add property details before generating scripts.");
      }
      const extracted = await extractFactsFromText(
        rawText,
        project.template?.aiSystemPrompt
      );
      await prisma.project.update({
        where: { id },
        data: {
          extractedFacts: extracted as object,
          validatedFacts: Prisma.DbNull,
          status: "CONTENT_READY",
        },
      });
      throw badRequest(
        "Facts extracted. You can generate scripts from the Scripts tab."
      );
    }

    if (!envelope && rawText) {
      envelope = createEnvelopeFromExtracted(
        factSchema.parse(project.extractedFacts),
        rawText
      );
    }

    if (!canGenerateScripts(envelope, !!project.extractedFacts)) {
      throw badRequest("Extract property facts before generating scripts.");
    }

    factsToUse = envelope!.data as Record<string, unknown>;

    const templatePrompt =
      project.template?.aiSystemPrompt || "General real estate property.";
    const scriptStrategy =
      project.template?.scriptStrategy || "Engaging and professional layout.";

    const { nextBatch, startVersion } = await getNextScriptBatchMeta(project.id);

    const generatedScripts = await Promise.all(
      VARIATIONS.map(async (v, index) => {
        const targetWordCount = Math.round((project.durationSeconds || 30) * 2.5);
        const minWordCount = Math.max(targetWordCount - 15, 0);
        
        const prompt = `
You are an expert real estate copywriter.
Template Strategy: ${scriptStrategy}
Template Context: ${templatePrompt}

Generate a voiceover script for a short-form real estate video.
Target Duration: ${project.durationSeconds} seconds.
CRITICAL WORD COUNT INSTRUCTION: You MUST generate a script that is exactly ${targetWordCount} words long. YOU WILL BE PENALIZED IF THE SCRIPT IS LESS THAN ${minWordCount} WORDS. To reach this length, expand deeply on the property details, paint a vivid picture of the local area, discuss the investment potential, and detail the amenities. Do NOT stop writing until you reach at least ${minWordCount} words.
Target Audience: ${project.targetAudience || "General buyers"}
Tone: ${project.tone}
Language Guidelines:
${LANGUAGE_INSTRUCTIONS[project.language] || LANGUAGE_INSTRUCTIONS.english}

CTA Style: ${project.ctaStyle}

Variation Strategy:
You are generating Variation style: "${v.style}".
Style focus instructions: ${v.angle}

Use these exact facts from the property data:
${JSON.stringify(factsToUse, null, 2)}

CRITICAL TTS-READY FORMATTING RULES:
1. OUTPUT ONLY THE SPOKEN SCRIPT TEXT.
2. Absolutely NO stage directions, NO bracketed cues (like [Video], [Music], [Audio], [Background]), NO sound effects (SFX) notes.
3. Absolutely NO markdown formatting of any kind: NO bold (**text**), NO italics (*text*), NO headers (# text), NO bullet points, NO lists, NO dash signs. Just raw paragraphs.
4. DECIMAL FORMATTING: If the source facts contain any decimals (like "1.22 acre" or "6.5 lakhs"), they MUST be written in words (e.g. "1 point 22 acre", "65 lakhs", "6 point 5 lakhs") so the Text-To-Speech engine pronounces them correctly.
5. Do NOT include any introductory or concluding conversational chat from the AI (like "Here is your script:"). Output only the raw spoken script content.
6. NO EMOJIS: Do not include ANY emojis in the generated text. Emojis break the TTS engine.
`;

        const { text } = await generateText({
          model: defaultModel,
          prompt,
        });

        const trimmed = text.trim();
        const wordCount = trimmed.split(/\s+/).length;

        return {
          projectId: project.id,
          generationBatch: nextBatch,
          versionNumber: startVersion + index + 1,
          variationStyle: v.style,
          content: trimmed,
          language: project.language,
          wordCount,
          estimatedDuration: Math.round(wordCount / 2.5),
          isActive: true,
          isApproved: false,
        };
      })
    );

    const savedScripts = await prisma.$transaction(async (tx) => {
      await tx.scriptVersion.updateMany({
        where: { projectId: project.id },
        data: { isActive: false },
      });

      await tx.scriptVersion.createMany({ data: generatedScripts });

      return tx.scriptVersion.findMany({
        where: { projectId: project.id, generationBatch: nextBatch },
        orderBy: { versionNumber: "asc" },
      });
    });

    await trackEvent(user.id, "scripts_generated", {
      projectId: project.id,
      generationBatch: nextBatch,
      count: savedScripts.length,
    });

    return NextResponse.json({
      scripts: savedScripts,
      generationBatch: nextBatch,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
