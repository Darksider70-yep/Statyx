import { createStore } from "../core/store.js";
import type { Machine, MachineInstance } from "../core/types.js";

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
      let requestId = 0;
      let lastArgs: TArgs | undefined;

      const reset = () => {
        requestId++;
        lastArgs = undefined;
        store.set({ status: "idle", run });
      };

      const run = (...args: TArgs) => {
        const id = ++requestId;
        lastArgs = args;
        store.set({ status: "loading" });

        try {
          Promise.resolve(fn(...args)).then(
            (data) => {
              if (id === requestId) {
                store.set({ status: "success", data, run, reset });
              }
            },
            (error: unknown) => {
              if (id === requestId) {
                store.set({ status: "error", error, retry, reset });
              }
            },
          );
        } catch (error: unknown) {
          if (id === requestId) {
            store.set({ status: "error", error, retry, reset });
          }
        }
      };

      const retry = () => {
        if (lastArgs) {
          run(...lastArgs);
        }
      };

      const store = createStore<State>({ status: "idle", run });
      return store.instance;
    },
  };
}
