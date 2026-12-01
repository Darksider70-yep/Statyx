import { useState, useSyncExternalStore } from "react";
import type { Machine, MachineInstance } from "../core/types.js";

export function useMachine<TState>(
  machineOrInstance: Machine<TState> | MachineInstance<TState>,
): TState {
  const [local] = useState(() =>
    "create" in machineOrInstance ? machineOrInstance.create() : undefined,
  );
  const instance =
    "create" in machineOrInstance ? (local as MachineInstance<TState>) : machineOrInstance;
  const getSnapshot = () => instance.state;
  return useSyncExternalStore(instance.subscribe, getSnapshot, getSnapshot);
}
