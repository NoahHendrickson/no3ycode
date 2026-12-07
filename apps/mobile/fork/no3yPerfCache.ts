/** Small referential-stability helpers for iOS thread list pipelines (`.fork/customizations.yaml#fork-perf-optimizations`). */

/** Caches the last call's result when every positional argument matches by `Object.is`. */
export function cacheLast<Args extends ReadonlyArray<unknown>, R>(
  fn: (...args: Args) => R,
): (...args: Args) => R {
  let cachedArgs: Args | null = null;
  let cachedResult: R;
  return (...args: Args): R => {
    if (
      cachedArgs !== null &&
      cachedArgs.length === args.length &&
      cachedArgs.every((arg, index) => Object.is(arg, args[index]))
    ) {
      return cachedResult;
    }
    const result = fn(...args);
    cachedArgs = args;
    cachedResult = result;
    return result;
  };
}

/** Keeps the previous plain object reference while its own keys and `Object.is` values match. */
export function createShallowStable<T extends Record<string, unknown>>(): (next: T) => T {
  let previous: T | null = null;
  return (next: T): T => {
    if (previous !== null) {
      const keys = Object.keys(next);
      if (
        keys.length === Object.keys(previous).length &&
        keys.every((key) => Object.hasOwn(previous!, key) && Object.is(previous![key], next[key]))
      ) {
        return previous;
      }
    }
    previous = next;
    return next;
  };
}
