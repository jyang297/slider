"use client";

export default function BrokenModalTrigger() {
  function onClick() {
    // BUG: dispatches a custom event but never opens any modal — the user sees nothing happen.
    window.dispatchEvent(new CustomEvent("uiprobe:broken-trigger-clicked"));
  }

  return (
    <button
      data-uiprobe="broken-modal-trigger"
      className="secondary-action"
      type="button"
      onClick={onClick}
    >
      Open broken modal
    </button>
  );
}
