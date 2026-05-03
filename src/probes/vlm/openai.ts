import { createOpenAICompatibleClient } from "./openai-compatible.js";
import type { VLMClient } from "./client.js";

export interface OpenAIVLMClientOptions {
  apiKey: string;
  model: string;
  baseURL?: string;
}

export function createOpenAIVLMClient(options: OpenAIVLMClientOptions): VLMClient {
  return createOpenAICompatibleClient({
    name: "openai",
    apiKey: options.apiKey,
    model: options.model,
    baseURL: options.baseURL ?? "https://api.openai.com/v1",
    useStrictJsonSchema: true,
  });
}
