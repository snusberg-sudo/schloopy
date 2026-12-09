import { afterEach, describe, expect, it, vi } from "vitest";
import { createTabSync } from "../tabSync";

class FakeBroadcastChannel {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  readonly name: string;
  private listeners = new Set<(event: MessageEvent) => void>();
  closed = false;

  constructor(name: string) {
    this.name = name;
    let group = FakeBroadcastChannel.channels.get(name);
    if (!group) {
      group = new Set();
      FakeBroadcastChannel.channels.set(name, group);
    }
    group.add(this);
  }

  addEventListener(type: string, cb: (event: MessageEvent) => void): void {
    if (type === "message") this.listeners.add(cb);
  }

  removeEventListener(type: string, cb: (event: MessageEvent) => void): void {
    if (type === "message") this.listeners.delete(cb);
  }

  postMessage(data: unknown): void {
    if (this.closed) throw new Error("Channel closed");
    const group = FakeBroadcastChannel.channels.get(this.name);
    if (!group) return;
    for (const peer of group) {
      if (peer === this || peer.closed) continue;
      for (const cb of peer.listeners) {
        cb({ data } as MessageEvent);
      }
    }
  }

  close(): void {
    this.closed = true;
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

afterEach(() => {
  FakeBroadcastChannel.channels.clear();
  vi.unstubAllGlobals();
});

describe("createTabSync", () => {
  it("notifies remote listeners and stops after unsubscribe", () => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);

    const tabA = createTabSync("schloopy-test");
    const tabB = createTabSync("schloopy-test");

    const receivedA: [string, number][] = [];
    const receivedB: [string, number][] = [];
    const unsubA = tabA.onRemoteSave((id, updatedAt) => receivedA.push([id, updatedAt]));
    tabB.onRemoteSave((id, updatedAt) => receivedB.push([id, updatedAt]));

    tabB.announce("diag-1", 12345);
    expect(receivedA).toEqual([["diag-1", 12345]]);
    expect(receivedB).toEqual([]);

    unsubA();
    tabB.announce("diag-1", 23456);
    expect(receivedA).toEqual([["diag-1", 12345]]);

    tabA.close();
    tabB.close();
  });

  it("degrades safely when BroadcastChannel is unavailable", () => {
    vi.stubGlobal("BroadcastChannel", undefined);

    const sync = createTabSync("schloopy-test");
    const unsub = sync.onRemoteSave(() => {});
    expect(() => sync.announce("diag-1", 100)).not.toThrow();
    expect(() => unsub()).not.toThrow();
    expect(() => sync.close()).not.toThrow();
  });
});
