"use client";

import { useState } from "react";

export default function SettingsPage() {
  const [displayName, setDisplayName] = useState("Riley Chen");
  const [email, setEmail] = useState("riley@example.com");
  const [theme, setTheme] = useState("dark");
  const [notifications, setNotifications] = useState(true);

  return (
    <main>
      <h1 data-uiprobe="settings-heading" style={{ marginTop: 0 }}>Settings</h1>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        Update your profile, theme, and notification preferences.
      </p>

      <section data-uiprobe="settings-form" style={{ marginTop: 24 }}>
        <div className="form-row">
          {/* BUG: the visible label is not associated with the input (no htmlFor / id link). */}
          <span className="field-label">Display name</span>
          <div className="field-control">
            <input
              data-uiprobe="settings-display-name"
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row">
          <label className="field-label" htmlFor="settings-email">
            Email
          </label>
          <div className="field-control">
            <input
              id="settings-email"
              data-uiprobe="settings-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row">
          <label className="field-label" htmlFor="settings-theme">
            Theme
          </label>
          <div className="field-control">
            <select
              id="settings-theme"
              data-uiprobe="settings-theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </div>
        </div>

        <div className="form-row">
          <span className="field-label">Notifications</span>
          <div className="field-control">
            <label
              data-uiprobe="settings-notifications"
              style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}
            >
              <input
                type="checkbox"
                checked={notifications}
                onChange={(event) => setNotifications(event.target.checked)}
              />
              Email me when someone replies
            </label>
          </div>
        </div>

        <div className="form-actions">
          <button data-uiprobe="settings-cancel" type="button">
            Cancel
          </button>
          <button data-uiprobe="settings-save" type="button" className="primary">
            Save
          </button>
        </div>
      </section>
    </main>
  );
}
