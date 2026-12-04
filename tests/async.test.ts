import { asyncState } from "statyx";
import { describe, expect, it, vi } from "vitest";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("asyncState() runtime", () => {
  it("transitions idle -> loading -> success and supports run & reset", async () => {
    const fn = vi.fn(async (id: string) => ({ id, name: `User ${id}` }));
    const user = asyncState(fn);
    const inst = user.create();

    expect(inst.state.status).toBe("idle");
    if (inst.state.status === "idle") {
      inst.state.run("1");
    }

    expect(inst.state.status).toBe("loading");
    await vi.waitFor(() => {
      expect(inst.state.status).toBe("success");
    });

    if (inst.state.status === "success") {
      expect(inst.state.data).toEqual({ id: "1", name: "User 1" });
      inst.state.run("2");
    }

    expect(inst.state.status).toBe("loading");
    await vi.waitFor(() => {
      expect(inst.state.status).toBe("success");
    });

    if (inst.state.status === "success") {
      expect(inst.state.data).toEqual({ id: "2", name: "User 2" });
      inst.state.reset();
    }

    expect(inst.state.status).toBe("idle");
  });

  it("transitions to error on rejection without unhandled rejection and supports retry & reset", async () => {
    let shouldFail = true;
    const fn = vi.fn(async (id: string) => {
      if (shouldFail) throw new Error(`Failed for ${id}`);
      return { id };
    });

    const user = asyncState(fn);
    const inst = user.create();

    if (inst.state.status === "idle") inst.state.run("42");

    await vi.waitFor(() => {
      expect(inst.state.status).toBe("error");
    });

    if (inst.state.status === "error") {
      expect((inst.state.error as Error).message).toBe("Failed for 42");
      shouldFail = false;
      inst.state.retry();
    }

    expect(inst.state.status).toBe("loading");
    await vi.waitFor(() => {
      expect(inst.state.status).toBe("success");
    });

    if (inst.state.status === "success") {
      expect(inst.state.data).toEqual({ id: "42" });
    }
    expect(fn).toHaveBeenNthCalledWith(1, "42");
    expect(fn).toHaveBeenNthCalledWith(2, "42");
  });

  it("catches synchronous throws into error state", () => {
    const syncThrow = asyncState(() => {
      throw new Error("sync boom");
    });
    const inst = syncThrow.create();

    if (inst.state.status === "idle") inst.state.run();

    expect(inst.state.status).toBe("error");
    if (inst.state.status === "error") {
      expect((inst.state.error as Error).message).toBe("sync boom");
      inst.state.reset();
    }
    expect(inst.state.status).toBe("idle");
  });

  it("ignores stale responses when run is called again while loading", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const calls = [first.promise, second.promise];
    let idx = 0;

    const fetcher = asyncState((_key: string) => {
      const p = calls[idx++];
      if (!p) throw new Error("unexpected call");
      return p;
    });
    const inst = fetcher.create();
    const statuses: string[] = [];
    const unsub = inst.subscribe((s) => statuses.push(s.status));

    if (inst.state.status === "idle") {
      const { run } = inst.state;

      run("first");
      expect(inst.state.status).toBe("loading");

      // Second run supersedes the first while still loading
      run("second");
      expect(inst.state.status).toBe("loading");
    }

    // Resolve stale first request -> must be ignored
    first.resolve("stale-data");
    await Promise.resolve();
    await Promise.resolve();
    expect(inst.state.status).toBe("loading");

    // Resolve latest request -> applied
    second.resolve("fresh-data");
    await vi.waitFor(() => {
      expect(inst.state.status).toBe("success");
    });

    const finalState = inst.state;
    if (finalState.status === "success") {
      expect(finalState.data).toBe("fresh-data");
    }
    expect(statuses).toEqual(["loading", "loading", "success"]);
    unsub();
  });

  it("ignores in-flight settlement if reset was called", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    let n = 0;
    const m = asyncState(() => (n++ === 0 ? first.promise : second.promise));
    const inst = m.create();

    if (inst.state.status === "idle") {
      inst.state.run();
    }
    first.resolve("ok");
    await vi.waitFor(() => expect(inst.state.status).toBe("success"));

    const afterSuccess = inst.state;
    if (afterSuccess.status === "success") {
      const { run, reset } = afterSuccess;

      // Start a second request, then reset before it resolves
      run();
      expect(inst.state.status).toBe("loading");
      reset();
      expect(inst.state.status).toBe("idle");
    }

    second.resolve("late");
    await Promise.resolve();
    await Promise.resolve();
    expect(inst.state.status).toBe("idle");
  });

  it("supports reset from async error state", async () => {
    const m = asyncState(async () => {
      throw new Error("boom");
    });
    const inst = m.create();

    if (inst.state.status === "idle") inst.state.run();
    await vi.waitFor(() => expect(inst.state.status).toBe("error"));

    if (inst.state.status === "error") {
      inst.state.reset();
    }
    expect(inst.state.status).toBe("idle");
  });

  it("aborts superseded requests and reset() when { signal: true } is enabled", async () => {
    const signals: AbortSignal[] = [];
    const defs = [deferred<string>(), deferred<string>()];
    let idx = 0;

    const search = asyncState(
      (_query: string, signal: AbortSignal) => {
        signals.push(signal);
        const d = defs[idx++];
        if (!d) throw new Error("unexpected call");
        return d.promise;
      },
      { signal: true },
    );

    const inst = search.create();
    if (inst.state.status === "idle") {
      const { run } = inst.state;
      run("first");
      expect(signals[0]?.aborted).toBe(false);

      run("second");
      expect(signals[0]?.aborted).toBe(true);
      expect(signals[1]?.aborted).toBe(false);
    }

    defs[1]?.resolve("result");
    await vi.waitFor(() => expect(inst.state.status).toBe("success"));

    const afterSuccess = inst.state;
    if (afterSuccess.status === "success") {
      expect(afterSuccess.data).toBe("result");
      const { run, reset } = afterSuccess;
      const third = deferred<string>();
      defs.push(third);
      run("third");
      expect(signals[2]?.aborted).toBe(false);
      reset();
      expect(signals[2]?.aborted).toBe(true);
      expect(inst.state.status).toBe("idle");
    }
  });
});
