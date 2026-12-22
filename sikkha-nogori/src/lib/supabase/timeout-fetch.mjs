/**
 * Wraps fetch so a stalled request is aborted after `timeoutMs` instead of
 * holding a streamed page open. A caller-supplied signal is combined with the
 * timeout; if AbortSignal.any is unavailable the caller's signal is kept as is.
 *
 * @param {number} [timeoutMs]
 * @param {typeof fetch} [baseFetch]
 * @returns {typeof fetch}
 */
export function createTimeoutFetch(timeoutMs = 8000, baseFetch = (...args) => fetch(...args)) {
  return (input, init) => {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const callerSignal = init?.signal;
    let signal = timeoutSignal;
    if (callerSignal) {
      signal = typeof AbortSignal.any === "function" ? AbortSignal.any([callerSignal, timeoutSignal]) : callerSignal;
    }
    return baseFetch(input, { ...init, signal });
  };
}
