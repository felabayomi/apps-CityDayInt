import OpenAI from "openai";

// Configurable models, shared across the international AI integration.
const textModel = process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-6-luna";
const audioModel = process.env.OPENAI_AUDIO_MODEL?.trim() || "gpt-audio-1.5";
const imageModel = process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2.6-flare";
const openai = new OpenAI({ 
  apiKey: process.env.OPENAI_API_KEY || process.env.VITE_OPENAI_API_KEY || "default_key" 
});

// ── Text-to-Speech ──────────────────────────────────────────────────────────

function splitChunks(text: string, max = 2000): string[] {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > max) {
    let cut = remaining.lastIndexOf(". ", max);
    if (cut === -1) cut = remaining.lastIndexOf(" ", max);
    if (cut === -1) cut = max;
    else cut += 1;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

export async function textToSpeech(text: string): Promise<Buffer> {
  const chunks = splitChunks(text);
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const response = await (openai.chat.completions.create as any)({
      model: audioModel,
      modalities: ["text", "audio"],
      audio: { voice: "onyx", format: "mp3" },
      messages: [
        { role: "system", content: "You are an assistant that performs text-to-speech." },
        { role: "user", content: `Repeat the following text verbatim: ${chunk}` },
      ],
    });
    const audioData: string = response.choices[0]?.message?.audio?.data ?? "";
    if (!audioData) throw new Error("Audio model returned no narration");
    buffers.push(Buffer.from(audioData, "base64"));
  }
  return Buffer.concat(buffers);
}

export interface CityContentData {
  morning: {
    title: string;
    description: string;
    imagePrompt: string;
  };
  afternoon: {
    title: string;
    description: string;
    imagePrompt: string;
  };
  evening: {
    title: string;
    description: string;
    imagePrompt: string;
  };
  funFact: string;
  flag: string;
}

export async function generateCityContent(cityName: string): Promise<CityContentData> {
  try {
    const prompt = `Generate engaging travel content for ${cityName} as today's Daily Felix – City of the Day International feature.

This city must be treated as a world-famous, popular international tourist destination. Focus on experiences that are iconic, widely beloved, and genuinely useful for international visitors.

Please provide:
1. Morning discovery: The city's most iconic landmark or must-see cultural site — describe what makes it unmissable for international tourists
2. Afternoon experience: The best local food scene or cultural experience that defines the city's international identity
3. Evening insight: A practical budget tip or insider travel hack that international visitors will find valuable
4. A surprising fun fact most international tourists don't know
5. The country flag emoji

Format the response as JSON with this exact structure:
{
  "morning": {
    "title": "Short, punchy title (e.g., 'The Eiffel Tower at Sunrise')",
    "description": "2-3 sentences describing why this is a must-see for international tourists, what to expect, and a practical tip",
    "imagePrompt": "Detailed visual prompt for an iconic photo of this landmark/attraction"
  },
  "afternoon": {
    "title": "Local food or cultural experience title",
    "description": "2-3 sentences on the must-try dish, market, or cultural activity that defines the city internationally",
    "imagePrompt": "Detailed visual prompt for vibrant food or cultural scene imagery"
  },
  "evening": {
    "title": "Smart travel tip or budget insight",
    "description": "2-3 sentences of practical advice: best time to visit, how to save money, what to avoid as a tourist, or a local secret",
    "imagePrompt": "Visual prompt for a city scene at golden hour or evening that reflects the tip"
  },
  "funFact": "A surprising, specific, and memorable fact about ${cityName} that even frequent travelers often don't know",
  "flag": "Country flag emoji for ${cityName}"
}

Ensure the tone is enthusiastic yet informative — the kind of content that makes someone want to book a flight immediately.`;

    const response = await openai.chat.completions.create({
      model: textModel,
      messages: [
        {
          role: "system",
          content: "You are a world-class travel editor for Daily Felix – City of the Day International, a platform that features one iconic international tourist destination every day. You write content that is vivid, accurate, and inspires people to explore the world's most popular destinations. Always respond with valid JSON formatted exactly as requested."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: 6000,
    });

    const choice = response.choices[0];
    console.log(`[OpenAI] finish_reason=${choice.finish_reason} content_length=${choice.message.content?.length ?? 0}`);
    const content = choice.message.content;
    if (!content) {
      throw new Error(`No content from OpenAI (finish_reason: ${choice.finish_reason})`);
    }

    const parsedContent = JSON.parse(content) as CityContentData;
    
    // Validate the structure
    if (!parsedContent.morning || !parsedContent.afternoon || !parsedContent.evening) {
      throw new Error("Invalid content structure from OpenAI");
    }

    return parsedContent;
  } catch (error) {
    console.error("Error generating city content:", error);
    throw new Error(`Failed to generate content for ${cityName}: ${error.message}`);
  }
}

export async function generateImageUrl(imagePrompt: string): Promise<string> {
  try {
    const response = await openai.images.generate({
      model: imageModel,
      prompt: imagePrompt,
      n: 1,
      size: "1024x1024",
      quality: "medium",
    });

    const encoded = response.data?.[0]?.b64_json;
    if (!encoded) throw new Error("Image response missing base64 data");
    return `data:image/png;base64,${encoded}`;
  } catch (error) {
    console.error("Error generating image:", error);
    // Return a fallback Unsplash URL based on the prompt keywords
    const keywords = imagePrompt.split(' ').slice(0, 3).join(',');
    return `https://images.unsplash.com/photo-1506905925346-21bda4d32df4?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80`;
  }
}

export async function analyzeCityImage(base64Image: string): Promise<string> {
  try {
    const response = await openai.chat.completions.create({
      model: textModel,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Analyze this city image and describe what you see. Focus on architectural features, cultural elements, and any identifying landmarks that would help international travelers understand the location."
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${base64Image}`
              }
            }
          ],
        },
      ],
      max_completion_tokens: 2000,
    });

    return response.choices[0].message.content || "Unable to analyze image";
  } catch (error) {
    console.error("Error analyzing image:", error);
    return "Image analysis not available";
  }
}

export interface TravelDestination {
  name: string;
  country: string;
  region: string;
}

export async function selectInternationalTravelDestination(
  usedDestinations: string[]
): Promise<TravelDestination> {
  const exclusions = usedDestinations
    .map((name) => String(name || "").trim())
    .filter(Boolean)
    .slice(0, 5000);

  const prompt = `Select ONE real international travel destination for the next Daily Felix - City of the Day International feature.

PRODUCT PURPOSE:
Daily Felix is trying to inspire international travel. Choose a destination that gives travelers a genuine reason to consider visiting or booking a trip.

A qualifying destination can be:
- a major tourism city
- a culturally or historically significant destination
- an island or beach destination
- a resort destination
- a food, arts, nightlife, shopping, pilgrimage, wellness, or festival destination
- a nature or adventure gateway
- an established or emerging international tourism destination

RULES:
1. The destination must be outside the United States.
2. It must be a real destination that international leisure travelers plausibly visit.
3. Do not choose an arbitrary municipality merely because it exists.
4. Prefer destinations with meaningful visitor experiences, attractions, culture, scenery, food, history, recreation, or tourism infrastructure.
5. Do not repeat ANY destination in the exclusion list below.
6. Return the commonly recognized travel-destination name.
7. Return the sovereign country name in "country".
8. "region" must be one of: Europe, Asia, Africa, Middle East, Americas, Oceania, Caribbean.
9. Return JSON only, exactly in this form:
{"name":"Destination","country":"Country","region":"Region"}

ALREADY FEATURED - DO NOT SELECT:
${exclusions.length ? exclusions.join("\n") : "None yet"}`;

  const response = await openai.chat.completions.create({
    model: textModel,
    messages: [
      {
        role: "system",
        content:
          "You are the destination editor for an international travel discovery publication. Select compelling, real travel destinations with strong tourism relevance. Never knowingly repeat a destination supplied in the exclusion list. Respond only with valid JSON.",
      },
      { role: "user", content: prompt },
    ],
    response_format: { type: "json_object" },
  });

  const raw = response.choices[0]?.message?.content;
  if (!raw) {
    throw new Error("No destination returned by OpenAI");
  }

  const parsed = JSON.parse(raw) as TravelDestination;

  if (!parsed.name?.trim() || !parsed.country?.trim() || !parsed.region?.trim()) {
    throw new Error("OpenAI returned an incomplete travel destination");
  }

  const usNames = new Set([
    "usa",
    "united states",
    "united states of america",
    "u.s.a",
    "u.s.",
  ]);

  if (usNames.has(parsed.country.trim().toLowerCase())) {
    throw new Error("OpenAI selected a United States destination");
  }

  const normalizedUsed = new Set(
    exclusions.map((name) => name.toLowerCase())
  );

  if (normalizedUsed.has(parsed.name.trim().toLowerCase())) {
    throw new Error(
      `OpenAI selected an already-featured destination: ${parsed.name}`
    );
  }

  return {
    name: parsed.name.trim(),
    country: parsed.country.trim(),
    region: parsed.region.trim(),
  };
}


// Transcribe the actual saved narration; never synthesize audio again for alignment.
export async function transcribeNarration(buffer: Buffer): Promise<{text: string; timestamps: {word:string;start:number;end:number}[]}> {
  const response = await openai.audio.transcriptions.create({
    file: new File([new Uint8Array(buffer)], "narration.mp3", {type:"audio/mpeg"}),
    model: process.env.OPENAI_TRANSCRIPTION_MODEL?.trim() || "whisper-1",
    response_format: "verbose_json",
    timestamp_granularities: ["word"],
  } as any);
  const data = response as any;
  const timestamps = (Array.isArray(data.words) ? data.words : []).filter((w:any) => typeof w.word === "string" && w.word.trim() && Number.isFinite(w.start) && Number.isFinite(w.end) && w.start >= 0 && w.end >= w.start);
  return {text: typeof data.text === "string" ? data.text : "", timestamps};
}
