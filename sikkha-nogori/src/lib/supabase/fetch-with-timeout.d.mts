export function createTimeoutFetch(
  fetchImpl: typeof fetch,
  timeoutMs?: number,
): typeof fetch;
