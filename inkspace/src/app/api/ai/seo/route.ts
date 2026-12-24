import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getGeminiClient, GEMINI_MODEL, Type } from "@/lib/ai/gemini";

const SeoRequestSchema = z.object({
  title: z.string().trim().min(3, "Title kam se kam 3 characters ka hona chahiye"),
  subtitle: z.string().optional().default(""),
  contentHtml: z.string().optional().default(""),
});

function stripHtml(html: string) {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000);
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Login required" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = SeoRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const plainText = stripHtml(parsed.data.contentHtml);
    const ai = getGeminiClient();

    const prompt = `You are an editorial SEO specialist for InkSpace.
Generate SEO metadata for the following article.

Title: ${parsed.data.title}
Subtitle: ${parsed.data.subtitle}
Content: ${plainText || "No body yet, infer from title and subtitle."}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            seoTitle: {
              type: Type.STRING,
              description: "Compelling SEO title under 65 characters",
            },
            seoDescription: {
              type: Type.STRING,
              description: "Engaging meta description between 120 and 155 characters",
            },
            primaryKeyword: {
              type: Type.STRING,
              description: "Single main focus keyword phrase",
            },
            suggestedSlug: {
              type: Type.STRING,
              description: "Lowercase hyphenated URL slug only",
            },
            excerpt: {
              type: Type.STRING,
              description: "Clean 1-2 sentence summary for homepage article card",
            },
          },
          required: ["seoTitle", "seoDescription", "primaryKeyword", "suggestedSlug", "excerpt"],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json({ error: "Empty response from Gemini" }, { status: 502 });
    }

    const seoData = JSON.parse(rawText);
    return NextResponse.json(seoData, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SEO generation failed";
    console.error("AI SEO error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
