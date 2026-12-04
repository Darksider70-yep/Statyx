import { machine } from "statyx";
import { describe, expectTypeOf, test } from "vitest";

type Address = { street: string; city: string };
type Card = { last4: string };

type CheckoutState =
  | { status: "cart" }
  | { status: "shipping" }
  | { status: "payment"; address: Address }
  | { status: "done"; address: Address };

describe("machine() type safety", () => {
  test("explicit state union generic: checkout flow", () => {
    const checkout = machine<CheckoutState>()({
      initial: { status: "cart" },
      states: {
        cart: { next: () => ({ status: "shipping" }) },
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

    const inst = checkout.create();
    const s = inst.state;

    if (s.status === "cart") {
      expectTypeOf(s.next).toEqualTypeOf<() => void>();
      // @ts-expect-error pay is not valid in cart state
      s.pay({ last4: "4242" });
      // @ts-expect-error address does not exist on cart state
      void s.address;
    }

    if (s.status === "shipping") {
      expectTypeOf(s.next).toEqualTypeOf<(address: Address) => void>();
      expectTypeOf(s.back).toEqualTypeOf<() => void>();
      // @ts-expect-error pay is not valid in shipping state
      s.pay({ last4: "4242" });
    }

    if (s.status === "payment") {
      expectTypeOf(s.address).toEqualTypeOf<Address>();
      expectTypeOf(s.pay).toEqualTypeOf<(card: Card) => void>();
      expectTypeOf(s.back).toEqualTypeOf<() => void>();
    }

    if (s.status === "done") {
      expectTypeOf(s.address).toEqualTypeOf<Address>();
      // @ts-expect-error back is not valid in done state
      s.back();
    }

    // Exhaustive switch compiles
    const label = (() => {
      switch (s.status) {
        case "cart":
          return "cart";
        case "shipping":
          return "shipping";
        case "payment":
          return s.address.city;
        case "done":
          return s.address.street;
        default: {
          const _exhaustive: never = s;
          return _exhaustive;
        }
      }
    })();
    expectTypeOf(label).toBeString();

    // Missing case fails never check
    (() => {
      switch (s.status) {
        case "cart":
          return "cart";
        case "shipping":
          return "shipping";
        case "payment":
          return "payment";
        default: {
          // @ts-expect-error done branch is missing so s is not never
          const _exhaustive: never = s;
          return _exhaustive;
        }
      }
    })();
  });

  test("inferred machine(): infers state union and bound methods without explicit generic", () => {
    const toggle = machine({
      initial: { status: "off", count: 0 },
      states: {
        off: {
          toggle: (s) => ({ status: "on" as const, count: s.count + 1 }),
          reset: () => ({ status: "off" as const, count: 0 }),
        },
        on: {
          toggle: () => ({ status: "off" as const, count: 0 }),
        },
      },
    });

    const s = toggle.create().state;
    expectTypeOf(s).not.toBeAny();

    if (s.status === "off") {
      expectTypeOf(s.count).toEqualTypeOf<number>();
      expectTypeOf(s.toggle).toEqualTypeOf<() => void>();
      // @ts-expect-error unknown property on off state
      void s.missing;
    }

    if (s.status === "on") {
      expectTypeOf(s.count).toEqualTypeOf<number>();
      expectTypeOf(s.toggle).toEqualTypeOf<() => void>();
    }
  });

  test("returning unknown status from a transition fails to compile", () => {
    machine({
      initial: { status: "idle" },
      states: {
        idle: {
          // @ts-expect-error "bogus" is not a key in states
          go: () => ({ status: "bogus" as const }),
        },
        active: {},
      },
    });

    machine<{ status: "idle" } | { status: "active" }>()({
      initial: { status: "idle" },
      states: {
        idle: {
          // @ts-expect-error "bogus" is not a valid status in TState
          go: () => ({ status: "bogus" }),
        },
        active: {},
      },
    });

    machine<{ status: "idle" } | { status: "active" }>()({
      initial: { status: "idle" },
      // @ts-expect-error "active" state definition is missing
      states: {
        idle: {},
      },
    });
  });

  test("deliberate negative expectTypeOf check cannot pass trivially", () => {
    const counter = machine<
      { status: "idle"; count: number } | { status: "running"; count: number }
    >()({
      initial: { status: "idle", count: 0 },
      states: {
        idle: {
          start: (s) => ({ status: "running", count: s.count }),
        },
        running: {
          inc: (s, by: number) => ({
            status: "running",
            count: s.count + by,
          }),
        },
      },
    });

    const s = counter.create().state;
    expectTypeOf(s).not.toBeAny();

    if (s.status === "idle") {
      expectTypeOf(s.count).toEqualTypeOf<number>();
      // @ts-expect-error deliberate negative assertion proving s.start is not (x: string) => void
      expectTypeOf(s.start).toEqualTypeOf<(x: string) => void>();
    }

    if (s.status === "running") {
      expectTypeOf(s.inc).toEqualTypeOf<(by: number) => void>();
      // @ts-expect-error deliberate negative assertion proving s.inc does not accept string
      s.inc("1");
    }
  });

  test(".create(initialOverride) validates raw state shape", () => {
    const checkout = machine<CheckoutState>()({
      initial: { status: "cart" },
      states: {
        cart: { next: () => ({ status: "shipping" }) },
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

    const seeded = checkout.create({
      status: "payment",
      address: { street: "1st", city: "NYC" },
    });
    expectTypeOf(seeded.state.status).toEqualTypeOf<"cart" | "shipping" | "payment" | "done">();

    // @ts-expect-error address is required when seeding payment status
    checkout.create({ status: "payment" });

    // @ts-expect-error unknown status cannot be passed to create()
    checkout.create({ status: "unknown" });
  });
});
