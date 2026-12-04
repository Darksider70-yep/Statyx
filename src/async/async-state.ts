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

export function asyncState<TArgs extends unknown[], TData>(
  fn: (...args: TArgs) => Promise<TData>,
): Machine<AsyncState<TArgs, TData>> {
  type State = AsyncState<TArgs, TData>;

  return {
    create(): MachineInstance<State> {
      const listeners = new Set<Listener<State>>();
      let requestId = 0;
      let lastArgs: TArgs | undefined;

      const set = (next: State) => {
        current = next;
        notify(listeners, current);
      };

      const reset = () => {
        requestId++;
        lastArgs = undefined;
        set({ status: "idle", run });
      };

      const run = (...args: TArgs) => {
        const id = ++requestId;
        lastArgs = args;
        set({ status: "loading" });

        try {
          Promise.resolve(fn(...args)).then(
            (data) => {
              if (id === requestId) {
                set({ status: "success", data, run, reset });
              }
            },
            (error: unknown) => {
              if (id === requestId) {
                set({ status: "error", error, retry, reset });
              }
            },
          );
        } catch (error: unknown) {
          if (id === requestId) {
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
