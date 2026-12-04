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

/**
 * Define a typed state machine with an explicit discriminated state union.
 * Recommended when later transitions read payload fields introduced by earlier transitions.
 *
 * @example
 * ```ts
 * type State = { status: "idle" } | { status: "ready"; value: number };
 * const m = machine<State>()({
 *   initial: { status: "idle" },
 *   states: {
 *     idle: { load: (_, value: number) => ({ status: "ready", value }) },
 *     ready: { inc: (s) => ({ status: "ready", value: s.value + 1 }) },
 *   },
 * });
 * ```
 */
export function machine<TState extends AnyRawState>(): <
  TStates extends Record<
    TState["status"],
    Record<string, (state: never, ...args: never[]) => TState>
  >,
>(config: {
  readonly initial: TState;
  readonly states: TStates & ExplicitStatesConfig<TState, TStates>;
}) => Machine<ExplicitBoundStateUnion<TState, TStates>, TState>;

/**
 * Define a typed state machine, inferring state shapes and bound transition methods from `config`.
 * For multi-step payload flows across callbacks, use `machine<StateUnion>()(config)` instead.
 *
 * @example
 * ```ts
 * const toggle = machine({
 *   initial: { status: "off", count: 0 },
 *   states: {
 *     off: { toggle: (s) => ({ status: "on" as const, count: s.count + 1 }) },
 *     on: { toggle: () => ({ status: "off" as const, count: 0 }) },
 *   },
 * });
 * ```
 */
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
  >,
  TInitial | (TransitionReturnStates<TStates> & AnyRawState<keyof TStates & string>)
>;

export function machine(config?: RuntimeConfig): unknown {
  if (!config) {
    return (c: RuntimeConfig) => machine(c as never);
  }

  const { initial, states } = config;
  const compiled = new Map<string, CompiledState>();

  for (const status of Object.keys(states)) {
    const transitions = states[status];
    if (transitions) {
      const keys = Object.keys(transitions);
      compiled.set(status, {
        keys,
        fns: keys.map((key) => transitions[key]),
      });
    }
  }

  return {
    create(override: AnyRawState = initial): MachineInstance<AnyRawState> {
      const listeners = new Set<Listener<AnyRawState>>();
      const boundCache = new Map<string, readonly ((...args: never[]) => void)[]>();
      let rawState = override;

      function getBound(status: string, entry: CompiledState) {
        const bound = boundCache.get(status);
        if (bound) return bound;

        const { fns } = entry;
        const next: ((...args: never[]) => void)[] = new Array(fns.length);
        for (let i = 0; i < fns.length; i++) {
          const fn = fns[i];
          if (fn) {
            next[i] = (...args: never[]) => {
              if (rawState.status !== status) return;
              rawState = fn(rawState as never, ...args);
              current = buildState(rawState);
              notify(listeners, current);
            };
          }
        }

        boundCache.set(status, next);
        return next;
      }

      function buildState(raw: AnyRawState): AnyRawState {
        const entry = compiled.get(raw.status);
        if (!entry) {
          throw new Error(`Unknown state: ${raw.status}`);
        }
        const snapshot: Record<string, unknown> = { ...raw };
        const { keys } = entry;
        const bound = getBound(raw.status, entry);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          const method = bound[i];
          if (key && method) {
            snapshot[key] = method;
          }
        }

        return snapshot as AnyRawState;
      }

      let current = buildState(override);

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
