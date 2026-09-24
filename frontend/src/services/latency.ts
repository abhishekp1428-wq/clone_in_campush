/** Resolves after `ms`; mock services use it to behave like a network call. */
export function simulateLatency(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
