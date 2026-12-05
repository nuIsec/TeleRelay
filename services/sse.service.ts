type Listener = (event: { type: string; payload: unknown }) => void;

class UserSseBroker {
  private listeners = new Map<number, Set<Listener>>();

  subscribe(userId: number, listener: Listener): () => void {
    let set = this.listeners.get(userId);
    if (!set) {
      set = new Set<Listener>();
      this.listeners.set(userId, set);
    }
    set.add(listener);

    return () => {
      const existing = this.listeners.get(userId);
      if (!existing) return;
      existing.delete(listener);
      if (existing.size === 0) {
        this.listeners.delete(userId);
      }
    };
  }

  emitToUser(userId: number, type: string, payload: unknown): void {
    const set = this.listeners.get(userId);
    if (!set) return;
    for (const listener of set) {
      try {
        listener({ type, payload });
      } catch {
        // Ignore closed stream listener
      }
    }
  }
}

const globalForSse = globalThis as unknown as { __telerelaySse?: UserSseBroker };
export const sseBroker = globalForSse.__telerelaySse || new UserSseBroker();
if (!globalForSse.__telerelaySse) {
  globalForSse.__telerelaySse = sseBroker;
}
