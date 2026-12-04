# statyx

A tiny, zero-dependency, type-safe state machine library for component and async UI state — impossible states and invalid actions fail at compile time.

> **Spelling note:** `statyx` is spelled with a **`y`** (not `statix`, which is an unrelated package).

## Install

```bash
pnpm add statyx
# or
npm install statyx
```

`react` (`>=18`) is an optional peer dependency required only when importing `statyx/react`.

## Async Quick-Start

```tsx
import { asyncState } from "statyx";
import { useMachine } from "statyx/react";

const user = asyncState((id: string) =>
  fetch(`/api/users/${id}`).then((r) => {
    if (!r.ok) throw new Error("Request failed");
    return r.json() as Promise<{ id: string; name: string }>;
  }),
);

function Profile({ id }: { id: string }) {
  const s = useMachine(user);

  switch (s.status) {
    case "idle":
      return <button onClick={() => s.run(id)}>Load</button>;
    case "loading":
      return <p>Loading...</p>;
    case "success":
      return <p>Welcome, {s.data.name}</p>;
    case "error":
      return <button onClick={s.retry}>Retry</button>;
  }
}
```

`asyncState` ignores stale responses automatically if `run` or `reset` is called again while loading, and catches rejections and synchronous throws into the `error` state so nothing throws unhandled. Pass `{ signal: true }` as the second argument to receive a trailing `AbortSignal` that aborts superseded requests automatically:

```ts
const search = asyncState(
  (q: string, signal: AbortSignal) => fetch(`/api/search?q=${q}`, { signal }).then((r) => r.json()),
  { signal: true },
);
```

> **Tip:** In React, key components by changing entity IDs (`<Profile key={id} id={id} />`) to reset local machine state cleanly when props change, and use `useMachine(sharedInstance, (s) => s.status)` when you only want re-renders for a specific slice.

## Custom State Machine

Every state is a discriminated union keyed on `status`, and each state snapshot exposes **only** the transition methods valid for that status:

```ts
import { machine } from "statyx";

type Address = { street: string; city: string };
type Card = { last4: string };

type CheckoutState =
  | { status: "cart" }
  | { status: "shipping" }
  | { status: "payment"; address: Address }
  | { status: "done"; address: Address };

const checkout = machine<CheckoutState>()({
  initial: { status: "cart" },
  states: {
    cart: {
      next: () => ({ status: "shipping" }),
    },
    shipping: {
      back: () => ({ status: "cart" }),
      next: (_, address: Address) => ({ status: "payment", address }),
    },
    payment: {
      back: () => ({ status: "shipping" }),
      pay: (s, _card: Card) => ({ status: "done", address: s.address }),
    },
    done: {},
  },
});
```

### Type Inference vs. Explicit State Generic

- **Direct inference (`machine(config)`)** works out of the box when state shapes come from `initial` or don't pass new payloads across multiple unannotated callbacks (use `as const` on `status` in zero-argument transitions like `() => ({ status: "shipping" as const })`).
- **Explicit state union (`machine<StateUnion>()(config)`)** is an optional curried overload that eliminates inline `as const` and callback parameter annotations when later transitions read payload fields produced by earlier transitions (such as `s.address` in `payment.pay`). Transition names and argument types are still inferred from `config`.

## Vanilla Usage (No React)

```ts
import { machine } from "statyx";

const light = machine({
  initial: { status: "red" },
  states: {
    red: { next: () => ({ status: "green" as const }) },
    green: { next: () => ({ status: "yellow" as const }) },
    yellow: { next: () => ({ status: "red" as const }) },
  },
});

const instance = light.create();
const unsubscribe = instance.subscribe((s) => {
  console.log("Light is now:", s.status);
});

if (instance.state.status === "red") {
  instance.state.next();
}

unsubscribe();
```

## Why not Zustand or XState?

- **Why not Zustand?** Zustand is a global reactive store, not a state machine. It won't stop you from calling `pay()` while still in `"cart"`, or accessing `data` while `isLoading` is true. `statyx` models component and async flows as discriminated unions so invalid states and actions fail at compile time.
- **Why not XState?** XState is a full actor-model and statechart engine (nested/parallel states, actors, inspectors, visualizers). If you need hierarchical statecharts or actor orchestration, use XState. If you only need flat, local, rock-solid UI state machines under 1 KB, `statyx` stays intentionally tiny with 4 exports and zero runtime dependencies.

## Bundle Size

| Entry point | Exports | Min + Gzip | Budget |
| --- | --- | --- | --- |
| `statyx` | `machine`, `asyncState` | 711 B | < 1 KB |
| `statyx/react` | `useMachine` | 415 B | < 0.5 KB |

## License

MIT
