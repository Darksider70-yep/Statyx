import { useState } from "react";
import { asyncState, machine } from "statyx";
import { useMachine } from "statyx/react";

type Address = { street: string; city: string };
type Card = { last4: string };

type CheckoutState =
  | { status: "cart" }
  | { status: "shipping" }
  | { status: "payment"; address: Address }
  | { status: "done"; address: Address };

const checkoutMachine = machine<CheckoutState>()({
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

type User = { id: string; name: string; role: string };

async function fetchUser(id: string): Promise<User> {
  await new Promise((r) => setTimeout(r, 350));
  if (id === "error") {
    throw new Error("User not found");
  }
  return { id, name: `User #${id}`, role: "Engineer" };
}

const userProfileMachine = asyncState(fetchUser);

function CheckoutFlow() {
  const s = useMachine(checkoutMachine);
  const [street, setStreet] = useState("221B Baker St");
  const [city, setCity] = useState("London");
  const [last4, setLast4] = useState("4242");

  switch (s.status) {
    case "cart":
      return (
        <section>
          <h2>Checkout: Cart</h2>
          <p>2 items ready.</p>
          <button type="button" onClick={s.next}>
            Continue to Shipping
          </button>
        </section>
      );
    case "shipping":
      return (
        <section>
          <h2>Checkout: Shipping</h2>
          <input value={street} onChange={(e) => setStreet(e.target.value)} placeholder="Street" />
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" />
          <div>
            <button type="button" onClick={s.back}>
              Back
            </button>
            <button type="button" onClick={() => s.next({ street, city })}>
              Continue to Payment
            </button>
          </div>
        </section>
      );
    case "payment":
      return (
        <section>
          <h2>Checkout: Payment</h2>
          <p>
            Shipping to: {s.address.street}, {s.address.city}
          </p>
          <input value={last4} onChange={(e) => setLast4(e.target.value)} maxLength={4} />
          <div>
            <button type="button" onClick={s.back}>
              Back
            </button>
            <button type="button" onClick={() => s.pay({ last4 })}>
              Pay Now
            </button>
          </div>
        </section>
      );
    case "done":
      return (
        <section>
          <h2>Order Confirmed</h2>
          <p>
            Delivering to {s.address.street}, {s.address.city}
          </p>
        </section>
      );
  }
}

function Profile({ id }: { id: string }) {
  const s = useMachine(userProfileMachine);

  switch (s.status) {
    case "idle":
      return (
        <button type="button" onClick={() => s.run(id)}>
          Load Profile ({id})
        </button>
      );
    case "loading":
      return <p>Loading profile...</p>;
    case "success":
      return (
        <div>
          <p>
            {s.data.name} — {s.data.role}
          </p>
          <button type="button" onClick={() => s.run(id)}>
            Reload
          </button>
          <button type="button" onClick={s.reset}>
            Reset
          </button>
        </div>
      );
    case "error":
      return (
        <div>
          <p>Error: {s.error instanceof Error ? s.error.message : String(s.error)}</p>
          <button type="button" onClick={s.retry}>
            Retry
          </button>
          <button type="button" onClick={s.reset}>
            Reset
          </button>
        </div>
      );
  }
}

export function App() {
  const [userId, setUserId] = useState("42");

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "2rem auto" }}>
      <h1>Statyx Examples</h1>
      <CheckoutFlow />
      <hr />
      <section>
        <h2>Async User Profile</h2>
        <label>
          User ID (try &quot;error&quot;):{" "}
          <input value={userId} onChange={(e) => setUserId(e.target.value)} />
        </label>
        <div style={{ marginTop: "0.5rem" }}>
          <Profile key={userId} id={userId} />
        </div>
      </section>
    </main>
  );
}
