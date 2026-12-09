import { newId } from "../core/model";

export type TabSync = {
  announce(id: string, updatedAt: number): void;
  onRemoteSave(cb: (id: string, updatedAt: number) => void): () => void;
  close(): void;
};

type SaveMessage = {
  type: "saved";
  id: string;
  updatedAt: number;
  senderId: string;
};

function isSaveMessage(data: unknown): data is SaveMessage {
  if (typeof data !== "object" || data === null) return false;
  const candidate = data as Record<string, unknown>;
  return (
    candidate.type === "saved" &&
    typeof candidate.id === "string" &&
    typeof candidate.updatedAt === "number" &&
    typeof candidate.senderId === "string"
  );
}

/** Coordinates diagram save notifications across same-origin browser tabs via BroadcastChannel. */
export function createTabSync(channel = "schloopy"): TabSync {
  const selfId = newId();
  const listeners = new Set<(id: string, updatedAt: number) => void>();

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(channel);
    } catch {
      bc = null;
    }
  }

  const handleMessage = (event: MessageEvent) => {
    if (!isSaveMessage(event.data) || event.data.senderId === selfId) return;
    for (const cb of listeners) {
      cb(event.data.id, event.data.updatedAt);
    }
  };

  bc?.addEventListener("message", handleMessage);

  return {
    announce(id, updatedAt) {
      if (!bc) return;
      try {
        const msg: SaveMessage = { type: "saved", id, updatedAt, senderId: selfId };
        bc.postMessage(msg);
      } catch {
        // Ignore postMessage failures when the channel is closed or restricted.
      }
    },

    onRemoteSave(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },

    close() {
      listeners.clear();
      if (!bc) return;
      bc.removeEventListener("message", handleMessage);
      try {
        bc.close();
      } catch {
        // Ignore close errors.
      }
      bc = null;
    },
  };
}
