import type { Listener, MachineInstance, Unsubscribe } from "./types.js";

export function createStore<TState>(initial: TState): {
  readonly instance: MachineInstance<TState>;
  set(next: TState): void;
} {
  const listeners = new Set<Listener<TState>>();
  let current = initial;

  return {
    instance: {
      get state() {
        return current;
      },
      subscribe(listener: Listener<TState>): Unsubscribe {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    set(next: TState) {
      current = next;
      if (listeners.size > 0) {
        for (const listener of [...listeners]) {
          listener(current);
        }
      }
    },
  };
}
