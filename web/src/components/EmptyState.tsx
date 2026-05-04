interface Props {
  target: string;
}

export default function EmptyState({ target }: Props): JSX.Element {
  return (
    <div className="empty-state">
      <h2>No probe runs yet</h2>
      <p>
        Click <strong>Run probe</strong> at the top right to launch a journey
        against <code style={{ color: "var(--text)" }}>{target}</code>.
      </p>
      <p style={{ fontSize: 12 }}>
        Findings will appear here as cards. Each card shows the captured screenshot,
        the model's prose, suggested fixes, and a place to add guidance for next
        time.
      </p>
    </div>
  );
}
