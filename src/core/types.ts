export type Listener<TState> = (state: TState) => void;

export type Unsubscribe = () => void;

export interface MachineInstance<TState> {
  readonly state: TState;
  subscribe(listener: Listener<TState>): Unsubscribe;
}

export interface Machine<TState> {
  create(): MachineInstance<TState>;
}

export type AnyRawState<S extends string = string> = {
  readonly status: S;
};

type ExtractArgs<TFn> = TFn extends (state: never, ...args: infer TArgs) => unknown ? TArgs : never;

// Collect all raw state shapes returned by any transition in TStates, plus TInitial.
export type TransitionReturnStates<TStates> = {
  [K in keyof TStates]: {
    [A in keyof TStates[K]]: TStates[K][A] extends (state: never, ...args: never[]) => infer TReturn
      ? TReturn
      : TStates[K][A] extends (state: never, ...args: infer _A) => infer TReturn
        ? TReturn
        : never;
  }[keyof TStates[K]];
}[keyof TStates];

type RawStateUnion<TInitial extends AnyRawState<TStatus>, TStates, TStatus extends string> =
  | TInitial
  | (TransitionReturnStates<TStates> & AnyRawState<TStatus>);

type BoundMethods<TTransitionMap> = {
  [A in keyof TTransitionMap]: (...args: ExtractArgs<TTransitionMap[A]>) => void;
};

type DistributeBoundState<TRaw, TTransitionMap> = TRaw extends AnyRawState
  ? TRaw & BoundMethods<TTransitionMap>
  : never;

export type BoundStateUnion<TRawUnion extends AnyRawState<keyof TStates & string>, TStates> = {
  [K in keyof TStates & string]: DistributeBoundState<
    Extract<TRawUnion, { readonly status: K }>,
    TStates[K]
  >;
}[keyof TStates & string];

type StateFor<
  TInitial extends AnyRawState<TStatus>,
  TStates,
  TStatus extends string,
  K extends TStatus,
> = [Extract<RawStateUnion<TInitial, TStates, TStatus>, { readonly status: K }>] extends [never]
  ? AnyRawState<K>
  : Extract<RawStateUnion<TInitial, TStates, TStatus>, { readonly status: K }>;

export type ValidatedStates<
  TInitial extends AnyRawState<TStatus>,
  TStates extends Record<TStatus, Record<string, unknown>>,
  TStatus extends string,
> = {
  [K in TStatus]: {
    [A in keyof TStates[K]]: TStates[K][A] extends (
      state: never,
      ...args: infer TArgs
    ) => infer TReturn
      ? (
          state: StateFor<TInitial, TStates, TStatus, K>,
          ...args: TArgs
        ) => TReturn extends AnyRawState<TStatus> ? TReturn : AnyRawState<TStatus>
      : (state: StateFor<TInitial, TStates, TStatus, K>, ...args: never[]) => AnyRawState<TStatus>;
  };
};

export type ExplicitStatesConfig<
  TState extends AnyRawState,
  TStates extends Record<TState["status"], Record<string, unknown>>,
> = {
  [K in TState["status"]]: {
    [A in keyof TStates[K]]: TStates[K][A] extends (state: never, ...args: infer TArgs) => infer _R
      ? (state: Extract<TState, { readonly status: K }>, ...args: TArgs) => TState
      : never;
  };
};

export type ExplicitBoundStateUnion<
  TState extends AnyRawState,
  TStates extends Record<TState["status"], Record<string, unknown>>,
> = {
  [K in TState["status"]]: DistributeBoundState<
    Extract<TState, { readonly status: K }>,
    TStates[K]
  >;
}[TState["status"]];
