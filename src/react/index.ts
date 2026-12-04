import { useCallback, useState, useSyncExternalStore } from "react";
import type { Machine, MachineInstance } from "../core/types.js";

export function useMachine<TState>(
  machineOrInstance: Machine<TState> | MachineInstance<TState>,
): TState {
  const [entry, setEntry] = useState(() => ({
    source: machineOrInstance,
    instance: "create" in machineOrInstance ? machineOrInstance.create() : machineOrInstance,
  }));

  let { instance } = entry;
  if (entry.source !== machineOrInstance) {
    instance = "create" in machineOrInstance ? machineOrInstance.create() : machineOrInstance;
    setEntry({ source: machineOrInstance, instance });
  }

  const getSnapshot = useCallback(() => instance.state, [instance]);

  return useSyncExternalStore(instance.subscribe, getSnapshot, getSnapshot);
}
