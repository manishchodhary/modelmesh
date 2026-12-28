export type ProviderPlanId = "free" | "starter" | "pro" | "local";

export interface CatalogModelRecommendation {
  modelName: string;
  friendlyName: string;
  plainSummary: string;
  bestFor: string;
  speedLabel: "Very Fast" | "Fast" | "Balanced" | "Deep Think";
  costLabel: "Free / Local" | "Low cost" | "Mid cost" | "Premium";
  recommendedBackup: string;
  plans: ProviderPlanId[];
  beginnerPick?: boolean;
  liveOnServer?: boolean;
}

export interface ProviderCatalogEntry {
  id: string;
  displayName: string;
  tagline: string;
  envKeyName: string;
  hasServerAdapter: boolean;
  availablePlans: Array<{
    id: ProviderPlanId;
    label: string;
    hint: string;
  }>;
  models: CatalogModelRecommendation[];
}

export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: "gemini",
    displayName: "Google Gemini",
    tagline: "Super fast responses with a generous free tier (default starter)",
    envKeyName: "GEMINI_API_KEY",
    hasServerAdapter: true,
    availablePlans: [
      { id: "free", label: "Free tier", hint: "Google AI Studio free API quota" },
      { id: "starter", label: "Pay-as-you-go", hint: "Higher speed & production limits" },
      { id: "pro", label: "Pro / Enterprise", hint: "Large context & peak throughput" },
    ],
    models: [
      {
        modelName: "gemini-3.5-flash-lite",
        friendlyName: "Fast & Light",
        plainSummary: "Built-in free starter model — responds almost instantly with low token cost.",
        bestFor: "Fast chat, JSON extraction & everyday help",
        speedLabel: "Very Fast",
        costLabel: "Free / Local",
        recommendedBackup: "",
        plans: ["free", "starter", "pro"],
        beginnerPick: true,
        liveOnServer: true,
      },
      {
        modelName: "gemini-2.5-flash",
        friendlyName: "Balanced Daily",
        plainSummary: "Great blend of speed and quality for summaries, writing, and light coding.",
        bestFor: "Everyday chat, research & code help",
        speedLabel: "Fast",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter", "pro"],
      },
      {
        modelName: "gemini-2.5-pro",
        friendlyName: "Big Context Brain",
        plainSummary: "Handles huge files, long codebases, and multi-step planning reliably.",
        bestFor: "Architecture, long PDFs & complex reasoning",
        speedLabel: "Deep Think",
        costLabel: "Mid cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["starter", "pro"],
      },
    ],
  },
  {
    id: "openai",
    displayName: "OpenAI (GPT)",
    tagline: "Best all-round writing, coding, and structured answers (add your key)",
    envKeyName: "OPENAI_API_KEY",
    hasServerAdapter: true,
    availablePlans: [
      { id: "free", label: "Free / Trial", hint: "Limited daily usage or free credits" },
      { id: "starter", label: "Pay-as-you-go", hint: "Standard API billing, best value" },
      { id: "pro", label: "Pro / Scale", hint: "Higher rate limits & flagship models" },
    ],
    models: [
      {
        modelName: "gpt-4.1-mini",
        friendlyName: "Everyday Smart",
        plainSummary: "Best starting pick for coding, Q&A, and daily tasks without burning credits.",
        bestFor: "Coding, APIs, everyday chat & summaries",
        speedLabel: "Fast",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter", "pro"],
        beginnerPick: true,
      },
      {
        modelName: "gpt-4.1-nano",
        friendlyName: "Quick & Cheap",
        plainSummary: "Super light model for sorting text, simple replies, and high-volume tasks.",
        bestFor: "Fast chat, classification & simple formatting",
        speedLabel: "Very Fast",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter", "pro"],
      },
      {
        modelName: "gpt-4.1",
        friendlyName: "Heavy Duty",
        plainSummary: "Stronger accuracy for complex codebases, long documents, and strict instructions.",
        bestFor: "Architecture, large code reviews & deep writing",
        speedLabel: "Balanced",
        costLabel: "Mid cost",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["starter", "pro"],
      },
      {
        modelName: "o4-mini",
        friendlyName: "Deep Reasoner",
        plainSummary: "Takes extra thinking time to solve tricky math, bugs, and security edge cases.",
        bestFor: "Debugging, security checks & planning",
        speedLabel: "Deep Think",
        costLabel: "Premium",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["pro"],
      },
    ],
  },
  {
    id: "anthropic",
    displayName: "Anthropic (Claude)",
    tagline: "Popular for careful coding, natural writing, and safety",
    envKeyName: "ANTHROPIC_API_KEY",
    hasServerAdapter: false,
    availablePlans: [
      { id: "starter", label: "Pay-as-you-go", hint: "Standard API credits" },
      { id: "pro", label: "Pro / Team API", hint: "High limits for production coding" },
    ],
    models: [
      {
        modelName: "claude-3-5-haiku-latest",
        friendlyName: "Fast Helper",
        plainSummary: "Quick, polite, and affordable for chat and short code edits.",
        bestFor: "Fast chat, rewriting & quick summaries",
        speedLabel: "Very Fast",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["starter", "pro"],
      },
      {
        modelName: "claude-sonnet-4-20250514",
        friendlyName: "Coder Favorite",
        plainSummary: "Top choice for clean code refactors, UI building, and clear explanations.",
        bestFor: "Coding, API design & security reviews",
        speedLabel: "Balanced",
        costLabel: "Mid cost",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["starter", "pro"],
        beginnerPick: true,
      },
      {
        modelName: "claude-opus-4-20250514",
        friendlyName: "Deep Analyst",
        plainSummary: "Slowest and costliest, reserved for hard architecture or tricky audits.",
        bestFor: "Architecture, deep analysis & tough bugs",
        speedLabel: "Deep Think",
        costLabel: "Premium",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["pro"],
      },
    ],
  },
  {
    id: "groq",
    displayName: "Groq",
    tagline: "Ultra-fast open-source models (Llama, Mixtral)",
    envKeyName: "GROQ_API_KEY",
    hasServerAdapter: false,
    availablePlans: [
      { id: "free", label: "Free tier", hint: "Great for fast testing & demos" },
      { id: "starter", label: "Pay-as-you-go", hint: "Production speed limits" },
    ],
    models: [
      {
        modelName: "llama-3.1-8b-instant",
        friendlyName: "Instant Reply",
        plainSummary: "Replies in a blink for simple chat, tags, and quick helpers.",
        bestFor: "Fast chat & simple sorting",
        speedLabel: "Very Fast",
        costLabel: "Free / Local",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter"],
      },
      {
        modelName: "llama-3.3-70b-versatile",
        friendlyName: "Smart Open Model",
        plainSummary: "Strong quality for coding and Q&A while staying super snappy.",
        bestFor: "Coding, writing & general Q&A",
        speedLabel: "Fast",
        costLabel: "Low cost",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["free", "starter"],
        beginnerPick: true,
      },
    ],
  },
  {
    id: "mistral",
    displayName: "Mistral",
    tagline: "Clean European provider with strong budget & code options",
    envKeyName: "MISTRAL_API_KEY",
    hasServerAdapter: false,
    availablePlans: [
      { id: "free", label: "Free / Experiment", hint: "Light rate-limited testing" },
      { id: "starter", label: "Pay-as-you-go", hint: "Affordable API billing" },
      { id: "pro", label: "Scale / Enterprise", hint: "High volume & privacy options" },
    ],
    models: [
      {
        modelName: "mistral-small-latest",
        friendlyName: "Budget All-Rounder",
        plainSummary: "Easy everyday model for data formatting, emails, and chat.",
        bestFor: "JSON, summaries & fast chat",
        speedLabel: "Fast",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter", "pro"],
        beginnerPick: true,
      },
      {
        modelName: "codestral-latest",
        friendlyName: "Code Specialist",
        plainSummary: "Tuned specifically for writing, explaining, and fixing source code.",
        bestFor: "Coding & API generation",
        speedLabel: "Fast",
        costLabel: "Mid cost",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["starter", "pro"],
      },
    ],
  },
  {
    id: "deepseek",
    displayName: "DeepSeek",
    tagline: "Very low-cost models strong at math and coding",
    envKeyName: "DEEPSEEK_API_KEY",
    hasServerAdapter: false,
    availablePlans: [
      { id: "free", label: "Starter Credits", hint: "Try out with small credits" },
      { id: "starter", label: "Pay-as-you-go", hint: "Extremely low per-token pricing" },
    ],
    models: [
      {
        modelName: "deepseek-chat",
        friendlyName: "Value Smart",
        plainSummary: "Solid everyday coding and Q&A at a fraction of typical pricing.",
        bestFor: "Coding, JSON & budget chat",
        speedLabel: "Balanced",
        costLabel: "Low cost",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["free", "starter"],
        beginnerPick: true,
      },
      {
        modelName: "deepseek-reasoner",
        friendlyName: "Step-by-Step Thinker",
        plainSummary: "Shows careful reasoning for tough debugging, logic, and security planning.",
        bestFor: "Architecture, debugging & security",
        speedLabel: "Deep Think",
        costLabel: "Low cost",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["starter"],
      },
    ],
  },
  {
    id: "ollama",
    displayName: "Ollama (Local)",
    tagline: "Run models free on your own computer for full privacy",
    envKeyName: "OLLAMA_BASE_URL",
    hasServerAdapter: false,
    availablePlans: [
      { id: "local", label: "On your machine", hint: "No API bill — needs local RAM/GPU" },
    ],
    models: [
      {
        modelName: "llama3.2:3b",
        friendlyName: "Laptop Friendly",
        plainSummary: "Runs smoothly on most normal laptops for private drafts and quick chat.",
        bestFor: "Private offline chat & notes",
        speedLabel: "Fast",
        costLabel: "Free / Local",
        recommendedBackup: "gemini-3.5-flash-lite",
        plans: ["local"],
        beginnerPick: true,
      },
      {
        modelName: "qwen2.5-coder:7b",
        friendlyName: "Local Coder",
        plainSummary: "Strong private coding helper if your machine has 16GB+ RAM.",
        bestFor: "Offline coding & privacy-sensitive repos",
        speedLabel: "Balanced",
        costLabel: "Free / Local",
        recommendedBackup: "gpt-4.1-mini",
        plans: ["local"],
      },
    ],
  },
];
