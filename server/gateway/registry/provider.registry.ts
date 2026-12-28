import type { AIProvider, ProviderName } from "../providers/provider.interface.ts";
import { GeminiProvider, isGeminiConfigured } from "../providers/gemini.ts";
import { OpenAIProvider, isOpenAIConfigured } from "../providers/openai.ts";

const providers: Record<ProviderName, AIProvider> = {
  gemini: new GeminiProvider(),
  openai: new OpenAIProvider(),
};

export function getProvider(name: ProviderName): AIProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unsupported provider: ${name}`);
  }
  return provider;
}

export function isProviderConfigured(name: ProviderName): boolean {
  if (name === "gemini") return isGeminiConfigured();
  if (name === "openai") return isOpenAIConfigured();
  return false;
}
