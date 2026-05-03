import { createOpenAICompatibleClient } from "./openai-compatible.js";
import type { VLMClient } from "./client.js";

export interface OpenRouterVLMClientOptions {
  apiKey: string;
  model: string;
  // Models that support strict JSON schema (e.g. anthropic/claude-3.5-sonnet via OR)
  // can opt in. DeepSeek-VL2 and most open-weight models should leave this off.
  useStrictJsonSchema?: boolean;
  // OpenRouter recommends these for attribution and rate-limiting tier
  referer?: string;
  appTitle?: string;
}

export function createOpenRouterVLMClient(options: OpenRouterVLMClientOptions): VLMClient {
  const headers: Record<string, string> = {};
  headers["HTTP-Referer"] = options.referer ?? "https://github.com/anthropics/uiprobe";
  headers["X-Title"] = options.appTitle ?? "uiprobe";
  return createOpenAICompatibleClient({
    name: "openrouter",
    apiKey: options.apiKey,
    model: options.model,
    baseURL: "https://openrouter.ai/api/v1",
    extraHeaders: headers,
    useStrictJsonSchema: options.useStrictJsonSchema ?? false,
  });
}
