import type { SaveState } from "./PageEdit";

/** The bar across a page its owner is editing: what is saved, undo, settings and done. */
export function EditBar({
  saveState,
  canUndo,
  onUndo,
  onSettings,
  onDone,
}: {
  saveState: SaveState;
  canUndo: boolean;
  onUndo: () => void;
  onSettings: () => void;
  onDone: () => void;
}) {
  return (
    <div className="edit-bar" role="region" aria-label="Editing your page">
      <span className="edit-bar-title">Editing your page</span>
      <span className="edit-bar-status" role="status">
        {saveState === "saving"
          ? "Saving…"
          : saveState === "dirty"
            ? "Unsaved changes"
            : saveState === "error"
              ? "Couldn’t save. Retrying on your next change."
              : "All changes saved"}
      </span>
      <button type="button" className="btn-quiet" disabled={!canUndo} onClick={onUndo}>
        Undo
      </button>
      <button type="button" className="btn-quiet" onClick={onSettings}>
        Settings
      </button>
      <button type="button" className="btn" onClick={onDone}>
        Done
      </button>
    </div>
  );
}
