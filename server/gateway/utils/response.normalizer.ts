import type { ChatResponse, ProviderName } from "../providers/provider.interface.ts";

export function normalizeResponse(
  provider: ProviderName,
  content: string | null | undefined,
): ChatResponse {
  if (!content) {
    throw new Error("Provider returned an empty response");
  }
  return {
    provider,
    content,
  };
}
