import { startUiServer } from "../web/server.js";

function parsePortFlag(args: string[]): number {
  const flagIndex = args.indexOf("--port");
  if (flagIndex !== -1 && flagIndex < args.length - 1) {
    const value = Number(args[flagIndex + 1]);
    if (!Number.isFinite(value) || value <= 0 || value > 65535) {
      throw new Error(`invalid --port value: ${args[flagIndex + 1]}`);
    }
    return value;
  }
  const envValue = process.env.UIPROBE_UI_PORT;
  if (envValue) {
    const parsed = Number(envValue);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) return parsed;
  }
  return 4321;
}

export async function uiCommand(args: string[]): Promise<void> {
  const port = parsePortFlag(args);
  const server = await startUiServer({ port });
  const url = `http://localhost:${server.port}`;
  console.log(`[uiprobe ui] serving on ${url}`);
  console.log(`[uiprobe ui] Ctrl+C to stop.`);
  process.on("SIGINT", () => {
    server.close().finally(() => process.exit(0));
  });
}
