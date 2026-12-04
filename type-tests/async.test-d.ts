import { asyncState } from "statyx";
import { describe, expectTypeOf, test } from "vitest";

type User = { id: string; name: string };

describe("asyncState() type safety", () => {
  test("discriminated union narrowing and negative checks", () => {
    const user = asyncState(async (id: string): Promise<User> => ({ id, name: "Ada" }));
    const s = user.create().state;

    expectTypeOf(s).not.toBeAny();

    if (s.status === "idle") {
      expectTypeOf(s.run).toEqualTypeOf<(id: string) => void>();
      // @ts-expect-error data is not available in idle state
      void s.data;
      // @ts-expect-error retry is not available in idle state
      s.retry();
      // @ts-expect-error run requires a string argument
      s.run(123);
    }

    if (s.status === "loading") {
      // @ts-expect-error data is not available in loading state
      void s.data;
      // @ts-expect-error run is not exposed in loading state
      s.run("1");
      // @ts-expect-error error is not available in loading state
      void s.error;
    }

    if (s.status === "success") {
      expectTypeOf(s.data).toEqualTypeOf<User>();
      expectTypeOf(s.run).toEqualTypeOf<(id: string) => void>();
      expectTypeOf(s.reset).toEqualTypeOf<() => void>();
      // @ts-expect-error error is not available in success state
      void s.error;
      // @ts-expect-error deliberate negative assertion proving data is User, not string
      expectTypeOf(s.data).toEqualTypeOf<string>();
    }

    if (s.status === "error") {
      expectTypeOf(s.error).toEqualTypeOf<unknown>();
      expectTypeOf(s.retry).toEqualTypeOf<() => void>();
      expectTypeOf(s.reset).toEqualTypeOf<() => void>();
      // @ts-expect-error data is not available in error state
      void s.data;
    }

    // Exhaustive switch with never check
    const summary = (() => {
      switch (s.status) {
        case "idle":
          return "idle";
        case "loading":
          return "loading";
        case "success":
          return s.data.name;
        case "error":
          return String(s.error);
        default: {
          const _exhaustive: never = s;
          return _exhaustive;
        }
      }
    })();
    expectTypeOf(summary).toBeString();
  });

  test("{ signal: true } injects AbortSignal without exposing it on s.run", () => {
    const search = asyncState(
      async (query: string, limit: number, _signal: AbortSignal): Promise<string[]> => [
        query,
        String(limit),
      ],
      { signal: true },
    );

    const s = search.create().state;
    if (s.status === "idle") {
      expectTypeOf(s.run).toEqualTypeOf<(query: string, limit: number) => void>();
      // @ts-expect-error signal is injected internally and must not be passed to run()
      s.run("q", 10, new AbortController().signal);
    }

    // @ts-expect-error asyncState does not accept arbitrary initial state overrides
    search.create({ status: "loading" });
  });
});
