import { GoogleGenAI } from "@google/genai";
import { normalizeResponse } from "../utils/response.normalizer.ts";
import type {
  AIProvider,
  ChatRequest,
  ChatResponse,
} from "./provider.interface.ts";
import { GatewayError } from "../errors/gateway.error.ts";

let client: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GatewayError(
      502,
      "PROVIDER_ERROR",
      "Gemini API key is not configured on the server",
    );
  }
  if (!client || cachedKey !== apiKey) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedKey = apiKey;
  }
  return client;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export class GeminiProvider implements AIProvider {
  async generate(request: ChatRequest): Promise<ChatResponse> {
    try {
      const ai = getClient();
      const prompt = request.messages
        .map((message) => `${message.role}: ${message.content}`)
        .join("\n");

      const response = await ai.interactions.create({
        model: request.model,
        input: prompt,
        store: false,
      });

      return normalizeResponse("gemini", response.output_text);
    } catch (error) {
      if (error instanceof GatewayError) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : "Unknown Gemini error";
      throw new GatewayError(
        502,
        "PROVIDER_ERROR",
        `Gemini provider failed: ${detail.slice(0, 180)}`,
      );
    }
  }
}
