import { useState } from "react";

interface Props {
  target: string;
}

export default function LiveFrame({ target }: Props): JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const isHttp = /^https?:\/\//.test(target);
  return (
    <div className="frame-pane">
      <div className="frame-toolbar">
        <span>{target}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => window.open(target, "_blank")}>Open ↗</button>
      </div>
      {isHttp ? (
        <iframe
          title="target"
          src={target}
          onError={() => setError("iframe failed (X-Frame-Options?)")}
        />
      ) : (
        <div style={{ padding: 24, color: "var(--muted)", fontSize: 13 }}>
          The recipe target <code>{target}</code> is a file URL. iframe sandbox prevents loading
          local files reliably; open it in a separate tab and resize this window beside it.
        </div>
      )}
      {error && <div className="error-banner">{error}</div>}
    </div>
  );
}
