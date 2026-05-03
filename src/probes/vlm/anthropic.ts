import type { VLMAnalyzeArgs, VLMAnalyzeResult, VLMClient, VLMUsage } from "./client.js";
import { JUDGEMENT_SCHEMA, buildSystemText, buildUserText, collectImages, parseJudgement } from "./shared.js";

export interface AnthropicVLMClientOptions {
  apiKey: string;
  model: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
}

export function createAnthropicVLMClient(options: AnthropicVLMClientOptions): VLMClient {
  const effort = options.effort ?? "high";
  return {
    name: "anthropic",
    model: options.model,
    async analyze(args: VLMAnalyzeArgs): Promise<VLMAnalyzeResult> {
      let Anthropic: typeof import("@anthropic-ai/sdk").default;
      try {
        ({ default: Anthropic } = await import("@anthropic-ai/sdk"));
      } catch (error) {
        return {
          judgement: null,
          raw_response: "",
          usage: null,
          error: `failed to load @anthropic-ai/sdk: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      const client = new Anthropic({ apiKey: options.apiKey });

      const systemText = buildSystemText(args);
      const userText = buildUserText(args);
      const images = await collectImages(args);

      const userContent: Array<
        | { type: "text"; text: string }
        | { type: "image"; source: { type: "base64"; media_type: "image/png"; data: string } }
      > = [{ type: "text", text: userText }];
      for (const image of images) {
        userContent.push({ type: "image", source: { type: "base64", media_type: image.media_type, data: image.data } });
      }

      try {
        const response = await client.messages.create({
          model: options.model,
          max_tokens: 4096,
          system: systemText,
          messages: [{ role: "user", content: userContent }],
          output_config: {
            effort,
            format: { type: "json_schema", schema: JUDGEMENT_SCHEMA as unknown as Record<string, unknown> },
          },
        });

        const textBlock = response.content.find((block) => block.type === "text");
        const rawText = textBlock && textBlock.type === "text" ? textBlock.text : "";
        const judgement = parseJudgement(rawText);
        const usage: VLMUsage = {
          cache_creation_input_tokens: response.usage.cache_creation_input_tokens ?? 0,
          cache_read_input_tokens: response.usage.cache_read_input_tokens ?? 0,
          input_tokens: response.usage.input_tokens,
          output_tokens: response.usage.output_tokens,
        };
        return {
          judgement,
          raw_response: rawText,
          usage,
          error: judgement ? null : "response was not valid JSON matching the schema",
        };
      } catch (error) {
        if (error instanceof Anthropic.APIError) {
          return {
            judgement: null,
            raw_response: "",
            usage: null,
            error: `anthropic ${error.status ?? ""} ${error.message}`.trim(),
          };
        }
        return {
          judgement: null,
          raw_response: "",
          usage: null,
          error: `unexpected error: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    },
  };
}
