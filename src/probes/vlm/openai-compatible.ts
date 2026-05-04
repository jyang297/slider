import type { VLMAnalyzeArgs, VLMAnalyzeResult, VLMClient, VLMUsage } from "./client.js";
import { JUDGEMENT_SCHEMA, buildSystemText, buildUserText, collectImages, parseJudgement } from "./shared.js";

export interface OpenAICompatibleClientOptions {
  name: string;
  apiKey: string;
  model: string;
  baseURL?: string;
  extraHeaders?: Record<string, string>;
  // Some models don't support strict json_schema; if false, we ask for plain JSON
  // and parse free-form text. Default true.
  useStrictJsonSchema?: boolean;
}

interface ChatMessageContent {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatMessageContent[];
}

interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  max_tokens?: number;
  max_completion_tokens?: number;
  response_format?:
    | { type: "json_object" }
    | {
        type: "json_schema";
        json_schema: { name: string; strict?: boolean; schema: Record<string, unknown> };
      };
}

function tokenLimitField(modelId: string): "max_tokens" | "max_completion_tokens" {
  const newApi = /^(gpt-5|gpt-4\.1|o[1-9])(-|$)/i.test(modelId) || /\/gpt-5/.test(modelId) || /\/o[1-9]/.test(modelId);
  return newApi ? "max_completion_tokens" : "max_tokens";
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string | null };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
  error?: { message?: string; type?: string };
}

export function createOpenAICompatibleClient(options: OpenAICompatibleClientOptions): VLMClient {
  const baseURL = (options.baseURL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const useStrict = options.useStrictJsonSchema ?? true;

  return {
    name: options.name,
    model: options.model,
    async analyze(args: VLMAnalyzeArgs): Promise<VLMAnalyzeResult> {
      const systemText = buildSystemText(args);
      const userText = buildUserText(args);
      const images = await collectImages(args);

      const userContent: ChatMessageContent[] = [{ type: "text", text: userText }];
      for (const image of images) {
        userContent.push({
          type: "image_url",
          image_url: { url: `data:${image.media_type};base64,${image.data}` },
        });
      }

      const request: ChatCompletionRequest = {
        model: options.model,
        messages: [
          { role: "system", content: systemText },
          { role: "user", content: userContent },
        ],
        response_format: useStrict
          ? {
              type: "json_schema",
              json_schema: {
                name: "vlm_judgement",
                strict: true,
                schema: JUDGEMENT_SCHEMA as unknown as Record<string, unknown>,
              },
            }
          : { type: "json_object" },
      };
      request[tokenLimitField(options.model)] = 4096;

      let response: Response;
      try {
        response = await fetch(`${baseURL}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${options.apiKey}`,
            ...(options.extraHeaders ?? {}),
          },
          body: JSON.stringify(request),
        });
      } catch (error) {
        return {
          judgement: null,
          raw_response: "",
          usage: null,
          error: `${options.name} fetch failed: ${error instanceof Error ? error.message : String(error)}`,
        };
      }

      const rawText = await response.text();
      if (!response.ok) {
        return {
          judgement: null,
          raw_response: rawText,
          usage: null,
          error: `${options.name} ${response.status}: ${rawText.slice(0, 500)}`,
        };
      }

      let parsed: ChatCompletionResponse;
      try {
        parsed = JSON.parse(rawText) as ChatCompletionResponse;
      } catch {
        return {
          judgement: null,
          raw_response: rawText,
          usage: null,
          error: `${options.name}: response was not JSON`,
        };
      }
      if (parsed.error?.message) {
        return {
          judgement: null,
          raw_response: rawText,
          usage: null,
          error: `${options.name} error: ${parsed.error.message}`,
        };
      }

      const messageContent = parsed.choices?.[0]?.message?.content ?? "";
      const judgement = parseJudgement(messageContent);
      const usage: VLMUsage = {
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: parsed.usage?.prompt_tokens_details?.cached_tokens ?? 0,
        input_tokens: parsed.usage?.prompt_tokens ?? 0,
        output_tokens: parsed.usage?.completion_tokens ?? 0,
      };
      return {
        judgement,
        raw_response: messageContent,
        usage,
        error: judgement ? null : "response was not valid JSON matching the schema",
      };
    },
  };
}
