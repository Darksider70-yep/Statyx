import type { Listener } from "./types.js";

export function notify<TState>(listeners: Set<Listener<TState>>, state: TState): void {
  const size = listeners.size;
  if (size === 0) return;
  if (size === 1) {
    const only = listeners.values().next().value;
    if (only) only(state);
    return;
  }
  for (const listener of [...listeners]) {
    listener(state);
  }
}
