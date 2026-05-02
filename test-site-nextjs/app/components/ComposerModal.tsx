"use client";

import { useState, type ChangeEvent } from "react";

export default function ComposerModal() {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (!event.target.files?.length) return;
    setUploading(true);
    setPreviewReady(false);
    setTimeout(() => {
      setUploading(false);
      setPreviewReady(true);
    }, 1600);
  }

  return (
    <>
      <button
        data-uiprobe="composer-trigger"
        className="primary-action"
        type="button"
        onClick={() => setOpen(true)}
      >
        Open working modal
      </button>

      {open && (
        <div
          data-uiprobe="composer-modal"
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-panel">
            <div className="modal-body">
              <h2>Working modal</h2>
              <textarea placeholder="Write something to the community" />
              <label className="field">
                <span>Upload a file</span>
                <input data-uiprobe="file-input" type="file" onChange={onFileChange} />
              </label>
              <div className="upload-status">
                {uploading && (
                  <span className="loading-pill" data-uiprobe="upload-loading">
                    Uploading asset...
                  </span>
                )}
                {previewReady && <strong>Preview ready.</strong>}
              </div>
            </div>
            <div className="modal-footer">
              <button data-uiprobe="cancel-button" type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button data-uiprobe="submit-button" type="button" disabled={uploading}>
                Post
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
