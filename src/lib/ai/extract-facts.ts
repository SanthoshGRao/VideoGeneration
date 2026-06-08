import { generateText } from "ai";
import { z } from "zod";
import { defaultModel } from "@/lib/ai/client";
import { parseJsonFromText } from "@/lib/ai/parse-json";

export const factSchema = z.object({
  location: z.string().nullish(),
  plotSize: z.string().nullish(),
  price: z.string().nullish(),
  priceUnit: z.string().nullish(),
  roadAccess: z.string().nullish(),
  water: z.array(z.string()).default([]),
  electricity: z.boolean().nullish(),
  legal: z.array(z.string()).default([]),
  plantation: z
    .array(z.object({ type: z.string(), count: z.number().nullish() }))
    .default([]),
  irrigation: z.string().nullish(),
  propertyType: z.string().nullish(),
  distances: z
    .array(z.object({ place: z.string(), km: z.number().nullish() }))
    .default([]),
  nearbyLandmarks: z.array(z.string()).default([]),
  additionalFeatures: z.array(z.string()).default([]),
  highlights: z.array(z.string()).default([]),
});

export type ExtractedFactsResult = z.infer<typeof factSchema>;

export async function extractFactsFromText(
  rawText: string,
  templatePrompt?: string | null
): Promise<ExtractedFactsResult> {
  const ctx = templatePrompt || "General real estate property.";

  const { text } = await generateText({
    model: defaultModel,
    prompt: `You are an expert Indian real estate data extractor (farmland, plantations, layouts).
Template Context: ${ctx}

Extract structured facts from the raw property description below.
Use null for missing scalar fields. Use empty arrays when none apply. Do not invent data.

Respond with JSON only:
{
  "location": "string or null",
  "plotSize": "string or null",
  "price": "string or null",
  "priceUnit": "string or null",
  "roadAccess": "string or null",
  "water": [],
  "electricity": true or false or null,
  "legal": [],
  "plantation": [{"type": "coconut", "count": 42}],
  "irrigation": "string or null",
  "propertyType": "string or null",
  "distances": [{"place": "Mysore", "km": 25}],
  "nearbyLandmarks": [],
  "additionalFeatures": [],
  "highlights": []
}

RAW DESCRIPTION:
"""
${rawText}
"""`,
  });

  return parseJsonFromText(text, factSchema);
}
