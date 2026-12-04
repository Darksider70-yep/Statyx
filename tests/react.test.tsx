import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { asyncState, machine } from "statyx";
import { useMachine } from "statyx/react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);

const counterMachine = machine({
  initial: { status: "active", count: 0 },
  states: {
    active: {
      inc: (s) => ({ status: "active" as const, count: s.count + 1 }),
      lock: (s) => ({ status: "locked" as const, count: s.count }),
    },
    locked: {},
  },
});

function Counter() {
  const s = useMachine(counterMachine);
  switch (s.status) {
    case "active":
      return (
        <div>
          <span data-testid="count">{s.count}</span>
          <button type="button" onClick={s.inc}>
            Increment
          </button>
          <button type="button" onClick={s.lock}>
            Lock
          </button>
        </div>
      );
    case "locked":
      return <span data-testid="locked">Locked at {s.count}</span>;
  }
}

describe("useMachine()", () => {
  it("renders initial state and updates on transitions", () => {
    render(<Counter />);
    expect(screen.getByTestId("count").textContent).toBe("0");

    fireEvent.click(screen.getByText("Increment"));
    expect(screen.getByTestId("count").textContent).toBe("1");

    fireEvent.click(screen.getByText("Lock"));
    expect(screen.getByTestId("locked").textContent).toBe("Locked at 1");
  });

  it("isolates machine instances across multiple mounted components", () => {
    render(
      <div>
        <Counter />
        <Counter />
      </div>,
    );

    const incButtons = screen.getAllByText("Increment");
    const counts = screen.getAllByTestId("count");

    const firstButton = incButtons[0];
    if (!firstButton) throw new Error("expected button");
    fireEvent.click(firstButton);
    expect(counts[0]?.textContent).toBe("1");
    expect(counts[1]?.textContent).toBe("0");
  });

  it("works with asyncState including error and retry", async () => {
    let attempt = 0;
    const profileMachine = asyncState(async (id: string) => {
      attempt += 1;
      if (attempt === 1) throw new Error("Network down");
      return { id, name: "Ada Lovelace" };
    });

    function Profile({ id }: { id: string }) {
      const s = useMachine(profileMachine);
      switch (s.status) {
        case "idle":
          return (
            <button type="button" onClick={() => s.run(id)}>
              Load
            </button>
          );
        case "loading":
          return <span>Loading...</span>;
        case "success":
          return <span>Hello {s.data.name}</span>;
        case "error":
          return (
            <button type="button" onClick={s.retry}>
              Retry
            </button>
          );
      }
    }

    render(<Profile id="u1" />);

    fireEvent.click(screen.getByText("Load"));
    expect(screen.getByText("Loading...")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Retry")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Retry"));
    await waitFor(() => {
      expect(screen.getByText("Hello Ada Lovelace")).toBeTruthy();
    });
  });

  it("supports passing a shared MachineInstance from .create()", () => {
    const shared = counterMachine.create();

    function Viewer() {
      const s = useMachine(shared);
      return <span data-testid="shared">{s.count}</span>;
    }

    render(<Viewer />);
    expect(screen.getByTestId("shared").textContent).toBe("0");

    act(() => {
      if (shared.state.status === "active") shared.state.inc();
    });
    expect(screen.getByTestId("shared").textContent).toBe("1");
  });

  it("switches instances cleanly and unsubscribes on unmount", () => {
    const first = counterMachine.create();
    const second = counterMachine.create();
    act(() => {
      if (second.state.status === "active") second.state.inc();
    });

    function Viewer({ inst }: { inst: typeof first }) {
      const s = useMachine(inst);
      return <span data-testid="val">{s.count}</span>;
    }

    const { rerender, unmount } = render(<Viewer inst={first} />);
    expect(screen.getByTestId("val").textContent).toBe("0");

    rerender(<Viewer inst={second} />);
    expect(screen.getByTestId("val").textContent).toBe("1");

    unmount();
    if (second.state.status === "active") second.state.inc();
    expect(second.state.count).toBe(2);
  });

  it("skips re-renders when useMachine selector returns an unchanged slice", () => {
    const shared = counterMachine.create();
    let renders = 0;

    function StatusOnly() {
      renders += 1;
      const status = useMachine(shared, (s) => s.status);
      return <span data-testid="status">{status}</span>;
    }

    render(<StatusOnly />);
    expect(renders).toBe(1);
    expect(screen.getByTestId("status").textContent).toBe("active");

    act(() => {
      if (shared.state.status === "active") shared.state.inc();
    });
    expect(shared.state.count).toBe(1);
    expect(renders).toBe(1);

    act(() => {
      if (shared.state.status === "active") shared.state.lock();
    });
    expect(screen.getByTestId("status").textContent).toBe("locked");
    expect(renders).toBe(2);
  });
});
