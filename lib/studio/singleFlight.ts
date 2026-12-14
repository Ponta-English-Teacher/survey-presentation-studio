/** Runs one task at a time: clicks made while it is running do nothing (no duplicate AI requests). */
export function createSingleFlight() {
  let running = false;
  return async (task: () => Promise<unknown>): Promise<boolean> => {
    if (running) return false;
    running = true;
    try {
      await task();
      return true;
    } finally {
      running = false;
    }
  };
}
