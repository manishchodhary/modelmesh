import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type {
  ChatMessage,
  SupportedProviderId,
} from "../../../shared/types/gateway.ts";
import { GatewayError } from "../errors/gateway.error.ts";

const OPENAI_COMPATIBLE_BASE_URLS: Partial<Record<SupportedProviderId, string>> =
  {
    groq: "https://api.groq.com/openai/v1",
    mistral: "https://api.mistral.ai/v1",
    deepseek: "https://api.deepseek.com/v1",
  };

export async function generateWithUserKey(params: {
  provider: SupportedProviderId;
  model: string;
  messages: ChatMessage[];
  apiKey: string;
}): Promise<{ provider: string; content: string }> {
  const { provider, model, messages, apiKey } = params;

  if (provider === "ollama") {
    throw new GatewayError(
      400,
      "LOCAL_PROVIDER_UNSUPPORTED",
      "Ollama runs locally on your own computer and cannot be called from the hosted server. Pick a cloud provider (OpenAI, Gemini, Anthropic, Groq, Mistral, or DeepSeek).",
    );
  }

  try {
    if (provider === "openai") {
      const client = new OpenAI({ apiKey });
      const res = await client.chat.completions.create({
        model,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });
      const content = res.choices[0]?.message?.content?.trim();
      if (!content) {
        throw new GatewayError(
          502,
          "PROVIDER_ERROR",
          "OpenAI returned an empty response.",
        );
      }
      return { provider: "openai", content };
    }

    if (provider === "gemini") {
      const ai = new GoogleGenAI({ apiKey });
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
      const res = await ai.models.generateContent({
        model,
        contents,
      });
      const content = res.text?.trim();
      if (!content) {
        throw new GatewayError(
          502,
          "PROVIDER_ERROR",
          "Gemini returned an empty response.",
        );
      }
      return { provider: "gemini", content };
    }

    if (provider === "anthropic") {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new GatewayError(
            401,
            "INVALID_PROVIDER_KEY",
            "Anthropic rejected your API key. Check it and try again.",
          );
        }
        let detail = `Anthropic returned HTTP ${response.status}.`;
        try {
          const errJson = (await response.json()) as {
            error?: { message?: string };
          };
          if (errJson?.error?.message) {
            detail = errJson.error.message;
          }
        } catch {
        }
        throw new GatewayError(
          response.status === 400 ? 400 : 502,
          "PROVIDER_ERROR",
          detail,
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (data.content ?? [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("\n")
        .trim();

      if (!text) {
        throw new GatewayError(
          502,
          "PROVIDER_ERROR",
          "Anthropic returned an empty response.",
        );
      }
      return { provider: "anthropic", content: text };
    }

    const baseURL = OPENAI_COMPATIBLE_BASE_URLS[provider];
    if (baseURL) {
      const client = new OpenAI({ apiKey, baseURL });
      const res = await client.chat.completions.create({
        model,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });
      const content = res.choices[0]?.message?.content?.trim();
      if (!content) {
        throw new GatewayError(
          502,
          "PROVIDER_ERROR",
          `${provider} returned an empty response.`,
        );
      }
      return { provider, content };
    }

    throw new GatewayError(
      400,
      "UNSUPPORTED_PROVIDER",
      `Provider ${provider} is not supported yet.`,
    );
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    const rawMsg =
      error instanceof Error ? error.message : "Upstream provider call failed";

    let safeMsg = rawMsg;
    if (apiKey.length >= 6) {
      safeMsg = safeMsg.split(apiKey).join("[redacted-key]");
    }
    safeMsg = safeMsg
      .replace(/sk-[a-zA-Z0-9_-]{6,}/g, "[redacted-key]")
      .replace(/AIza[a-zA-Z0-9_-]{6,}/g, "[redacted-key]")
      .replace(/gsk_[a-zA-Z0-9_-]{6,}/g, "[redacted-key]");
    const status =
      typeof (error as { status?: number })?.status === "number"
        ? (error as { status: number }).status
        : 502;
    if (status === 401 || status === 403) {
      throw new GatewayError(
        401,
        "INVALID_PROVIDER_KEY",
        `${provider} rejected your API key. Update your key and try again.`,
      );
    }
    throw new GatewayError(502, "PROVIDER_ERROR", safeMsg);
  }
}
