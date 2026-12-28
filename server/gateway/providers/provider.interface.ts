export type ProviderName = "openai" | "gemini";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
}

export interface ChatResponse {
  provider: ProviderName;
  content: string;
}

export interface AIProvider {
  generate(request: ChatRequest): Promise<ChatResponse>;
}
