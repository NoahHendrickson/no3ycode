/**
 * When the no3y launch mark ends — see `.fork/customizations.yaml#no3y-launch-mark`.
 * It plays once per process (a cold launch) and never holds the app: it fades out as soon as the
 * first screen is ready.
 */
/** The closing scale-up and fade. */
export const NO3Y_LAUNCH_OUTRO_MS = 260;

/** A store for "the first screen is ready", and a once-per-process claim on playing. */
export function createNo3yLaunchGate() {
  let ready = false;
  let claimed = false;
  const listeners = new Set<() => void>();
  return {
    /** True the first time only: the process's cold launch. */
    claim(): boolean {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    ready: () => ready,
    markReady() {
      if (ready) return;
      ready = true;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
