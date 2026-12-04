import { createStore } from "./store.js";
import type {
  AnyRawState,
  BoundStateUnion,
  ExplicitBoundStateUnion,
  ExplicitStatesConfig,
  Machine,
  MachineInstance,
  TransitionReturnStates,
  ValidatedStates,
} from "./types.js";

type AnyTransition = (state: never, ...args: never[]) => AnyRawState;
type RuntimeConfig = {
  readonly initial: AnyRawState;
  readonly states: Record<string, Record<string, AnyTransition>>;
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

  return {
    create(): MachineInstance<AnyRawState> {
      const store = createStore(buildState(initial));

      function buildState(raw: AnyRawState): AnyRawState {
        const transitions = states[raw.status];
        const snapshot: Record<string, unknown> = { ...raw };

        if (transitions) {
          for (const key of Object.keys(transitions)) {
            const fn = transitions[key];
            if (fn) {
              snapshot[key] = (...args: never[]) => {
                if (store.instance.state !== snapshot) return;
                store.set(buildState(fn(raw as never, ...args)));
              };
            }
          }
        }

        return snapshot as AnyRawState;
      }

      return store.instance;
    },
  };
}
