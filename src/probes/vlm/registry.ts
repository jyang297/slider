import { createAnthropicVLMClient } from "./anthropic.js";
import type { VLMClient } from "./client.js";
import { createOpenAIVLMClient } from "./openai.js";
import { createOpenRouterVLMClient } from "./openrouter.js";

export interface VLMFactoryOptions {
  apiKey: string;
  model: string;
}

type Factory = (opts: VLMFactoryOptions) => VLMClient;

const FACTORIES: Record<string, Factory> = {
  anthropic: (opts) => createAnthropicVLMClient(opts),
  openai: (opts) => createOpenAIVLMClient(opts),
  openrouter: (opts) => createOpenRouterVLMClient(opts),
};

export function vlmClientFor(provider: string, opts: VLMFactoryOptions): VLMClient | null {
  const factory = FACTORIES[provider];
  return factory ? factory(opts) : null;
}

export function supportedVlmProviders(): string[] {
  return Object.keys(FACTORIES);
}
