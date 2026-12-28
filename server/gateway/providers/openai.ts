import OpenAI from "openai";
import type {
  AIProvider,
  ChatRequest,
  ChatResponse,
} from "./provider.interface.ts";
import { normalizeResponse } from "../utils/response.normalizer.ts";
import { GatewayError } from "../errors/gateway.error.ts";

let client: OpenAI | null = null;
let cachedKey: string | undefined;

function getClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new GatewayError(
      502,
      "PROVIDER_ERROR",
      "OpenAI API key is not configured on the server",
    );
  }
  if (!client || cachedKey !== apiKey) {
    client = new OpenAI({ apiKey });
    cachedKey = apiKey;
  }
  return client;
}

export function isOpenAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export class OpenAIProvider implements AIProvider {
  async generate(request: ChatRequest): Promise<ChatResponse> {
    try {
      const ai = getClient();
      const response = await ai.chat.completions.create({
        model: request.model,
        messages: request.messages,
      });

      return normalizeResponse("openai", response.choices[0]?.message?.content);
    } catch (error) {
      if (error instanceof GatewayError) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : "Unknown OpenAI error";
      throw new GatewayError(
        502,
        "PROVIDER_ERROR",
        `OpenAI provider failed: ${detail.slice(0, 180)}`,
      );
    }
  }
}
