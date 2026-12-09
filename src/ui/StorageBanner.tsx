import { usePersistence } from "../persistence/persistenceStore";
import "./StorageBanner.css";

export const STORAGE_UNAVAILABLE_MESSAGE =
  "This browser isn't saving your diagrams. Use Save to keep a file.";
export const TAB_CONFLICT_MESSAGE = "This diagram was changed in another tab";

/** Persistent banners for storage availability errors and cross-tab save conflicts. */
export function StorageBanner() {
  const storageError = usePersistence((s) => s.storageError);
  const conflict = usePersistence((s) => s.conflict);
  const reloadConflictedDiagram = usePersistence((s) => s.reloadConflictedDiagram);

  if (!storageError && !conflict) return null;

  return (
    <div className="storage-banners" data-testid="storage-banners">
      {storageError ? (
        <div className="storage-banner" role="alert" data-testid="storage-error-banner">
          <p className="storage-banner__text">{STORAGE_UNAVAILABLE_MESSAGE}</p>
        </div>
      ) : null}

      {conflict ? (
        <div className="storage-banner" role="alert" data-testid="tab-conflict-banner">
          <p className="storage-banner__text">{TAB_CONFLICT_MESSAGE}</p>
          <button
            type="button"
            className="storage-banner__action"
            onClick={() => {
              void reloadConflictedDiagram();
            }}
          >
            Reload
          </button>
        </div>
      ) : null}
    </div>
  );
}
