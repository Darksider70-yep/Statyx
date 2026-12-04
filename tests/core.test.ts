import { machine } from "statyx";
import { describe, expect, it, vi } from "vitest";

type Address = { street: string };
type Card = { last4: string };
type CheckoutState =
  | { status: "cart" }
  | { status: "shipping" }
  | { status: "payment"; address: Address }
  | { status: "done"; address: Address };

function createCheckout() {
  return machine<CheckoutState>()({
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
}

describe("machine() runtime", () => {
  it("runs transitions and forwards current state + arguments", () => {
    const checkout = createCheckout();
    const inst = checkout.create();

    expect(inst.state.status).toBe("cart");

    if (inst.state.status === "cart") {
      inst.state.next();
    }
    expect(inst.state.status).toBe("shipping");

    if (inst.state.status === "shipping") {
      inst.state.next({ street: "123 Main St" });
    }
    expect(inst.state.status).toBe("payment");
    if (inst.state.status === "payment") {
      expect(inst.state.address).toEqual({ street: "123 Main St" });
      inst.state.pay({ last4: "4242" });
    }

    expect(inst.state.status).toBe("done");
    if (inst.state.status === "done") {
      expect(inst.state.address).toEqual({ street: "123 Main St" });
    }
  });

  it("maintains referential stability when no transition occurs", () => {
    const m = machine({
      initial: { status: "idle", count: 0 },
      states: {
        idle: {
          inc: (s) => ({ status: "idle" as const, count: s.count + 1 }),
        },
      },
    });
    const inst = m.create();
    const first = inst.state;
    expect(inst.state).toBe(first);

    inst.state.inc();
    expect(inst.state).not.toBe(first);
    expect(inst.state.count).toBe(1);
  });

  it("notifies subscribers on transition and stops after unsubscribe", () => {
    const m = machine({
      initial: { status: "a" },
      states: {
        a: { go: () => ({ status: "b" as const }) },
        b: { back: () => ({ status: "a" as const }) },
      },
    });
    const inst = m.create();
    const listener = vi.fn();
    const unsub = inst.subscribe(listener);

    if (inst.state.status === "a") inst.state.go();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ status: "b" }));

    unsub();
    if (inst.state.status === "b") inst.state.back();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("isolates multiple instances from .create()", () => {
    const checkout = createCheckout();
    const a = checkout.create();
    const b = checkout.create();

    if (a.state.status === "cart") a.state.next();

    expect(a.state.status).toBe("shipping");
    expect(b.state.status).toBe("cart");
  });

  it("ignores stale transition method references from superseded snapshots", () => {
    const checkout = createCheckout();
    const inst = checkout.create();

    const oldCart = inst.state;
    if (oldCart.status === "cart") {
      oldCart.next();
      expect(inst.state.status).toBe("shipping");

      // Invoking oldCart.next() again after leaving "cart" is a safe no-op
      oldCart.next();
      expect(inst.state.status).toBe("shipping");
    }
  });

  it("does not leak old bound methods when spreading state inside a transition", () => {
    const m = machine({
      initial: { status: "one", value: 42 },
      states: {
        one: {
          finish: (s) => ({ ...s, status: "two" as const }),
        },
        two: {},
      },
    });
    const inst = m.create();
    if (inst.state.status === "one") inst.state.finish();

    expect(inst.state.status).toBe("two");
    expect("finish" in inst.state).toBe(false);
  });

  it("keeps transition method identities stable across same-status transitions", () => {
    const m = machine({
      initial: { status: "active", count: 0 },
      states: {
        active: {
          inc: (s) => ({ status: "active" as const, count: s.count + 1 }),
        },
      },
    });
    const inst = m.create();
    const firstInc = inst.state.inc;
    firstInc();
    expect(inst.state.count).toBe(1);
    expect(inst.state.inc).toBe(firstInc);
  });

  it("supports initial state override in .create(initial) and rejects unknown statuses", () => {
    const checkout = createCheckout();
    const inst = checkout.create({
      status: "payment",
      address: { street: "742 Evergreen Terrace" },
    });

    expect(inst.state.status).toBe("payment");
    if (inst.state.status === "payment") {
      expect(inst.state.address).toEqual({ street: "742 Evergreen Terrace" });
      inst.state.pay({ last4: "1111" });
    }
    expect(inst.state.status).toBe("done");

    expect(() => checkout.create({ status: "bogus" } as never)).toThrow("Unknown state: bogus");
  });
});
