import { notify } from "./store.js";
import type {
  AnyRawState,
  BoundStateUnion,
  ExplicitBoundStateUnion,
  ExplicitStatesConfig,
  Listener,
  Machine,
  MachineInstance,
  TransitionReturnStates,
  Unsubscribe,
  ValidatedStates,
} from "./types.js";

type AnyTransition = (state: never, ...args: never[]) => AnyRawState;
type RuntimeConfig = {
  readonly initial: AnyRawState;
  readonly states: Record<string, Record<string, AnyTransition>>;
};
type CompiledState = {
  readonly keys: readonly string[];
  readonly fns: readonly (AnyTransition | undefined)[];
};

export function machine<TState extends AnyRawState>(): <
  TStates extends Record<
    TState["status"],
    Record<string, (state: never, ...args: never[]) => TState>
  >,
>(config: {
  readonly initial: TState;
  readonly states: TStates & ExplicitStatesConfig<TState, TStates>;
}) => Machine<ExplicitBoundStateUnion<TState, TStates>>;

export function machine<
  TStatus extends string,
  const TStates extends Record<TStatus, Record<string, unknown>>,
  TInitial extends AnyRawState<TStatus>,
>(config: {
  readonly initial: TInitial;
  readonly states: TStates & ValidatedStates<TInitial, TStates, TStatus>;
}): Machine<
  BoundStateUnion<
    TInitial | (TransitionReturnStates<TStates> & AnyRawState<keyof TStates & string>),
    TStates
  >
>;

export function machine(config?: RuntimeConfig): unknown {
  if (!config) {
    return (c: RuntimeConfig) => machine(c as never);
  }

  const { initial, states } = config;
  const compiled: Record<string, CompiledState> = Object.create(null);

  for (const status of Object.keys(states)) {
    const transitions = states[status];
    if (transitions) {
      const keys = Object.keys(transitions);
      compiled[status] = {
        keys,
        fns: keys.map((key) => transitions[key]),
      };
    }
  }

  return {
    create(): MachineInstance<AnyRawState> {
      const listeners = new Set<Listener<AnyRawState>>();
      let current = buildState(initial);

      function buildState(raw: AnyRawState): AnyRawState {
        const entry = compiled[raw.status];
        const snapshot: Record<string, unknown> = { ...raw };

        if (entry) {
          const { keys, fns } = entry;
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const fn = fns[i];
            if (key && fn) {
              snapshot[key] = (...args: never[]) => {
                if (current !== snapshot) return;
                current = buildState(fn(raw as never, ...args));
                notify(listeners, current);
              };
            }
          }
        }

        return snapshot as AnyRawState;
      }

      return {
        get state() {
          return current;
        },
        subscribe(listener: Listener<AnyRawState>): Unsubscribe {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      };
    },
  };
}
