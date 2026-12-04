import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { Machine, MachineInstance } from "../core/types.js";

export function useMachine<TState>(
  machineOrInstance: Machine<TState> | MachineInstance<TState>,
): TState;
export function useMachine<TState, TSlice>(
  machineOrInstance: Machine<TState> | MachineInstance<TState>,
  selector: (state: TState) => TSlice,
  isEqual?: (a: TSlice, b: TSlice) => boolean,
): TSlice;
export function useMachine<TState, TSlice = TState>(
  machineOrInstance: Machine<TState> | MachineInstance<TState>,
  selector?: (state: TState) => TSlice,
  isEqual: (a: TSlice, b: TSlice) => boolean = Object.is,
): TState | TSlice {
  const [entry, setEntry] = useState(() => ({
    source: machineOrInstance,
    instance: "create" in machineOrInstance ? machineOrInstance.create() : machineOrInstance,
  }));

  let { instance } = entry;
  if (entry.source !== machineOrInstance) {
    instance = "create" in machineOrInstance ? machineOrInstance.create() : machineOrInstance;
    setEntry({ source: machineOrInstance, instance });
  }

  const cacheRef = useRef<{
    state: TState;
    selector: typeof selector;
    slice: TSlice;
  } | null>(null);

  const getSnapshot = useCallback(() => {
    const state = instance.state;
    if (!selector) return state;

    const prev = cacheRef.current;
    if (prev && prev.selector === selector && Object.is(prev.state, state)) {
      return prev.slice;
    }

    const nextSlice = selector(state);
    if (prev && isEqual(prev.slice, nextSlice)) {
      cacheRef.current = { state, selector, slice: prev.slice };
      return prev.slice;
    }

    cacheRef.current = { state, selector, slice: nextSlice };
    return nextSlice;
  }, [instance, selector, isEqual]);

  return useSyncExternalStore(instance.subscribe, getSnapshot, getSnapshot);
}
