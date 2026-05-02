"use client";

// BUG: this branches on `typeof window` directly inside render, so the SSR HTML
// ("Loading… (server)") differs from the client HTML ("Live (client)") on first paint.
// React logs a hydration mismatch error in the browser console.
export default function LiveStatus() {
  const isClient = typeof window !== "undefined";
  return (
    <p data-uiprobe="live-status" className="live-status">
      Status: {isClient ? "Live (client)" : "Loading… (server)"}
    </p>
  );
}
