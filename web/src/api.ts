import type { AnnotateTarget, SlideDefinition, UiState } from "./types";

export async function fetchState(): Promise<UiState> {
  const res = await fetch("/api/state");
  if (!res.ok) throw new Error(`/api/state ${res.status}`);
  return (await res.json()) as UiState;
}

export interface SlidePatch {
  speaker_notes?: string[];
  special_checks?: string[];
  expected_outcome?: string;
}

export async function patchSlide(slideId: string, patch: SlidePatch): Promise<{ slides: SlideDefinition[] }> {
  const res = await fetch(`/api/slides/${encodeURIComponent(slideId)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`/api/slides PUT ${res.status}`);
  return (await res.json()) as { slides: SlideDefinition[] };
}

export async function fetchAnnotateTargets(): Promise<AnnotateTarget[]> {
  const res = await fetch("/api/annotate-targets");
  if (!res.ok) throw new Error(`/api/annotate-targets ${res.status}`);
  const body = (await res.json()) as { targets: AnnotateTarget[] };
  return body.targets;
}

export async function putKnownSurfaces(acknowledged: string[]): Promise<void> {
  const res = await fetch("/api/known-surfaces", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ acknowledged }),
  });
  if (!res.ok) throw new Error(`/api/known-surfaces PUT ${res.status}`);
}

export interface RunEvent {
  type: "log" | "done";
  stream?: "stdout" | "stderr";
  line?: string;
  exitCode?: number | null;
  latestRun?: UiState["latestRun"];
  error?: string;
}

export interface RunOptions {
  headed?: boolean;
  interactive?: boolean;
}

export function streamRun(onEvent: (event: RunEvent) => void, options: RunOptions = {}): () => void {
  const params = new URLSearchParams();
  if (options.headed) params.set("headed", "1");
  if (options.interactive) params.set("interactive", "1");
  const url = params.toString() ? `/api/run?${params.toString()}` : "/api/run";
  const source = new EventSource(url);
  source.addEventListener("log", (event) => {
    const message = event as MessageEvent<string>;
    const parsed = JSON.parse(message.data) as { stream: "stdout" | "stderr"; line: string };
    onEvent({ type: "log", ...parsed });
  });
  source.addEventListener("done", (event) => {
    const message = event as MessageEvent<string>;
    const parsed = JSON.parse(message.data) as { exitCode: number | null; latestRun?: UiState["latestRun"]; error?: string };
    onEvent({ type: "done", ...parsed });
    source.close();
  });
  source.onerror = () => {
    onEvent({ type: "done", exitCode: null, error: "stream error" });
    source.close();
  };
  return () => source.close();
}
