"use client";

import { useState, type ChangeEvent } from "react";

interface Props {
  onClose: () => void;
}

export default function ComposerModal({ onClose }: Props) {
  const [body, setBody] = useState("");
  const [uploading, setUploading] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (!event.target.files?.length) return;
    setUploading(true);
    setPreviewReady(false);
    setTimeout(() => {
      setUploading(false);
      setPreviewReady(true);
    }, 1500);
  }

  return (
    <div className="modal-backdrop" data-uiprobe="composer-modal" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-body">
          <h2>New post</h2>
          <textarea
            data-uiprobe="composer-textarea"
            placeholder="What's on your mind?"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
          />
          <label style={{ display: "block", marginTop: 12, color: "var(--muted)", fontSize: 12 }}>
            <span style={{ display: "block", marginBottom: 4 }}>Attach an image</span>
            <input data-uiprobe="file-input" type="file" onChange={onFileChange} />
          </label>
          <div className="upload-status">
            {uploading && (
              <span data-uiprobe="upload-loading" className="loading-pill">
                Uploading…
              </span>
            )}
            {previewReady && <strong>Preview ready.</strong>}
          </div>
        </div>
        <div className="modal-footer">
          <button data-uiprobe="composer-cancel" type="button" onClick={onClose}>
            Cancel
          </button>
          {/* BUG: submit is never disabled while uploading */}
          <button data-uiprobe="composer-submit" type="button" className="primary">
            Post
          </button>
        </div>
      </div>
    </div>
  );
}
