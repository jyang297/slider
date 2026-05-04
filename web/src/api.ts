import type {
  AnnotateTarget,
  CostSummary,
  JudgeApiResponse,
  ScenarioListItem,
  ScenarioRunResponse,
  SlideDefinition,
  UiState,
} from "./types";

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

export async function generateScenario(query: string, model?: string): Promise<{ id?: string; logs: string[]; error?: string }> {
  const res = await fetch("/api/scenarios/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, model }),
  });
  return (await res.json()) as { id?: string; logs: string[]; error?: string };
}

export async function createBlankScenario(query: string, id?: string): Promise<{ id?: string; error?: string }> {
  const res = await fetch("/api/scenarios", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, id }),
  });
  return (await res.json()) as { id?: string; error?: string };
}

export async function fetchCost(): Promise<CostSummary> {
  const res = await fetch("/api/cost");
  if (!res.ok) throw new Error(`/api/cost ${res.status}`);
  return (await res.json()) as CostSummary;
}

export async function fetchScenarios(): Promise<ScenarioListItem[]> {
  const res = await fetch("/api/scenarios");
  if (!res.ok) throw new Error(`/api/scenarios ${res.status}`);
  const body = (await res.json()) as { scenarios: ScenarioListItem[] };
  return body.scenarios;
}

export async function fetchScenarioContent(id: string): Promise<string> {
  const res = await fetch(`/api/scenarios/${encodeURIComponent(id)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `${res.status}`);
  }
  const body = (await res.json()) as { id: string; content: string };
  return body.content;
}

export async function saveScenarioContent(id: string, content: string): Promise<void> {
  const res = await fetch(`/api/scenarios/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `save failed: ${res.status}`);
  }
}

export async function deleteScenario(id: string): Promise<void> {
  const res = await fetch(`/api/scenarios/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `delete failed: ${res.status}`);
  }
}

export async function runScenario(id: string): Promise<ScenarioRunResponse> {
  const res = await fetch(`/api/scenarios/${encodeURIComponent(id)}/run`, { method: "POST" });
  return (await res.json()) as ScenarioRunResponse;
}

export async function postJudge(query: string, model?: string): Promise<JudgeApiResponse> {
  const res = await fetch("/api/judge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, model }),
  });
  return (await res.json()) as JudgeApiResponse;
}

export async function fetchAnnotateTargets(): Promise<AnnotateTarget[]> {
  const res = await fetch("/api/annotate-targets");
  if (!res.ok) throw new Error(`/api/annotate-targets ${res.status}`);
  const body = (await res.json()) as { targets: AnnotateTarget[] };
  return body.targets;
}

export async function addSlide(args: {
  slide_id: string;
  route_pattern: string;
  title?: string;
  surface_type?: string;
}): Promise<{ slides: SlideDefinition[] }> {
  const res = await fetch("/api/slides", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `add slide failed: ${res.status}`);
  }
  return (await res.json()) as { slides: SlideDefinition[] };
}

export async function deleteSlide(slideId: string): Promise<void> {
  const res = await fetch(`/api/slides/${encodeURIComponent(slideId)}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `delete slide failed: ${res.status}`);
  }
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
  mobile?: boolean;
}

export function streamRun(onEvent: (event: RunEvent) => void, options: RunOptions = {}): () => void {
  const params = new URLSearchParams();
  if (options.headed) params.set("headed", "1");
  if (options.interactive) params.set("interactive", "1");
  if (options.mobile) params.set("mobile", "1");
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
