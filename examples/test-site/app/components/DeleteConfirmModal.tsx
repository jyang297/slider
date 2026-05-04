"use client";

interface Props {
  postId: string;
  onClose: () => void;
}

export default function DeleteConfirmModal({ postId, onClose }: Props) {
  function onConfirm() {
    // BUG: this should actually delete (or call an API). It does nothing.
    // The user clicks Delete and the modal stays open, but nothing happens.
    // No-op handler.
  }

  return (
    <div className="modal-backdrop" data-uiprobe="delete-confirm-modal" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-body">
          <h2>Delete this post?</h2>
          <p style={{ color: "var(--muted)" }}>
            Post <code>{postId}</code> will be permanently removed. This cannot be undone.
          </p>
        </div>
        <div className="modal-footer">
          <button data-uiprobe="delete-cancel" type="button" onClick={onClose}>
            Cancel
          </button>
          <button data-uiprobe="delete-confirm" type="button" className="danger" onClick={onConfirm}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
