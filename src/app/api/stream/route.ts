

import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest, NextResponse } from "next/server";
import parse from "pdf-parse-fixed";

const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
  throw new Error("Missing GEMINI_API_KEY in environment variables.");
}

const genAI = new GoogleGenerativeAI(API_KEY);

async function readPdfAsText(file: File) {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const data = await parse(Buffer.from(arrayBuffer));
    return data.text;
  } catch (e) {
    console.error(`Error parsing PDF file "${file.name}":`, e);
    return null;
  }
}

const truncateText = (text: string, maxLength: number) => {
  if (text.length > maxLength) {
    console.warn(`Truncating content from ${text.length} to ${maxLength} characters.`);
    return text.substring(0, maxLength);
  }
  return text;
};

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const message = formData.get("message") as string;
    const files = formData.getAll("files") as File[];

    if (!message && files.length === 0) {
      return NextResponse.json(
        { error: "Invalid request. 'message' or 'files' are required." },
        { status: 400 }
      );
    }

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const parts = [];
    const textToSend = message || "";

    if (textToSend) {
      parts.push({ text: textToSend });
    }

    if (files.length > 0) {
      const fileTexts = await Promise.all(
        files.map(async (file) => {
          const text = await readPdfAsText(file);
          console.log(`[PDF Content Extracted] for "${file.name}":`, text);
          
          if (text && text.trim().length > 0) {
            console.log(`Successfully extracted text from PDF: ${file.name}`);
            const truncatedText = truncateText(text, 8000);
            return `\n--- Attached PDF: ${file.name} ---\n${truncatedText}\n--- End of PDF ---`;
          } else {
            console.log(`No text extracted from PDF: ${file.name}`);
            return `\n--- Attached PDF: ${file.name} (no text extracted) ---\n`;
          }
        })
      );
      parts.push({ text: fileTexts.join("\n") });
    }

    if (parts.length === 0) {
      return NextResponse.json(
        { error: "No valid content to send to the AI." },
        { status: 400 }
      );
    }

    const stream = await model.generateContentStream({
      contents: [{ role: "user", parts: parts }],
      generationConfig: {
        maxOutputTokens: 2048, // Increased token limit
      },
    });

    let hasResponded = false;
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream.stream) {
            const finishReason = chunk.candidates?.[0]?.finishReason;
            const text = chunk.text();
            
            if (finishReason === 'STOP') {
              console.warn("Gemini API finished successfully with reason: STOP.");
              hasResponded = true;
            } else if (finishReason === 'MAX_TOKENS') {
              console.warn("Gemini API finished with reason: MAX_TOKENS.");
              hasResponded = true; // Still flag as responded to prevent fallback
              controller.enqueue("... (Response truncated due to token limit.)");
            } else if (finishReason) {
              console.warn("Gemini API finished with reason:", finishReason);
              hasResponded = true;
              if (finishReason === 'SAFETY') {
                controller.enqueue("Sorry, I can't provide a response for that as it was flagged by safety filters.");
              } else {
                controller.enqueue(`AI finished with reason: ${finishReason}.`);
              }
            }
            
            if (text) {
              hasResponded = true;
              controller.enqueue(text);
            }
          }
        } catch (e: any) {
          console.error("Gemini stream error:", e.message);
          controller.enqueue(`Error from AI: ${e.message}`);
        } finally {
          if (!hasResponded) {
            controller.enqueue("AI did not return a response. This could be due to a timeout or an empty response.");
          }
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/plain",
      },
    });
  } catch (error: any) {
    console.error("Stream API Error:", error.message);
    return NextResponse.json(
      { error: `Internal Server Error: ${error.message}` },
      { status: 500 }
    );
  }
}