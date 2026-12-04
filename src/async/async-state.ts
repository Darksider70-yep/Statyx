import { notify } from "../core/store.js";
import type { Listener, Machine, MachineInstance, Unsubscribe } from "../core/types.js";

export type AsyncState<TArgs extends unknown[], TData> =
  | {
      readonly status: "idle";
      readonly run: (...args: TArgs) => void;
    }
  | {
      readonly status: "loading";
    }
  | {
      readonly status: "success";
      readonly data: TData;
      readonly run: (...args: TArgs) => void;
      readonly reset: () => void;
    }
  | {
      readonly status: "error";
      readonly error: unknown;
      readonly retry: () => void;
      readonly reset: () => void;
    };

/**
 * Create an async state machine (`idle` -> `loading` -> `success` | `error`) with automatic
 * `AbortSignal` cancellation when superseded by a new `run()` or `reset()`.
 *
 * @example
 * ```ts
 * const search = asyncState(
 *   (q: string, signal: AbortSignal) => fetch(`/api?q=${q}`, { signal }).then((r) => r.json()),
 *   { signal: true },
 * );
 * ```
 */
export function asyncState<TArgs extends unknown[], TData>(
  fn: (...args: [...TArgs, signal: AbortSignal]) => Promise<TData>,
  options: { readonly signal: true },
): Machine<AsyncState<TArgs, TData>>;

/**
 * Create an async state machine (`idle` -> `loading` -> `success` | `error`).
 * Ignores stale responses when `run()` is called again while loading and captures rejections safely.
 *
 * @example
 * ```ts
 * const user = asyncState((id: string) => fetchUser(id));
 * ```
 */
export function asyncState<TArgs extends unknown[], TData>(
  fn: (...args: TArgs) => Promise<TData>,
  options?: { readonly signal?: false },
): Machine<AsyncState<TArgs, TData>>;

export function asyncState<TArgs extends unknown[], TData>(
  fn:
    | ((...args: [...TArgs, signal: AbortSignal]) => Promise<TData>)
    | ((...args: TArgs) => Promise<TData>),
  options?: { readonly signal?: boolean },
): Machine<AsyncState<TArgs, TData>> {
  type State = AsyncState<TArgs, TData>;
  const withSignal = options?.signal === true;
  const invoke = fn as (...args: unknown[]) => Promise<TData>;

  return {
    create(): MachineInstance<State> {
      const listeners = new Set<Listener<State>>();
      let requestId = 0;
      let lastArgs: TArgs | undefined;
      let controller: AbortController | undefined;

      const set = (next: State) => {
        current = next;
        notify(listeners, current);
      };

      const abort = () => {
        controller?.abort();
        controller = undefined;
      };

      const reset = () => {
        requestId++;
        lastArgs = undefined;
        abort();
        set({ status: "idle", run });
      };

      const run = (...args: TArgs) => {
        const id = ++requestId;
        lastArgs = args;
        abort();
        set({ status: "loading" });

        let callArgs: unknown[] = args;
        if (withSignal) {
          controller = new AbortController();
          callArgs = [...args, controller.signal];
        }

        try {
          Promise.resolve(invoke(...callArgs)).then(
            (data) => {
              if (id === requestId) {
                controller = undefined;
                set({ status: "success", data, run, reset });
              }
            },
            (error: unknown) => {
              if (id === requestId) {
                controller = undefined;
                set({ status: "error", error, retry, reset });
              }
            },
          );
        } catch (error: unknown) {
          if (id === requestId) {
            controller = undefined;
            set({ status: "error", error, retry, reset });
          }
        }
      };

      const retry = () => {
        if (lastArgs) {
          run(...lastArgs);
        }
      };

      let current: State = { status: "idle", run };

      return {
        get state() {
          return current;
        },
        subscribe(listener: Listener<State>): Unsubscribe {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      };
    },
  };
}
