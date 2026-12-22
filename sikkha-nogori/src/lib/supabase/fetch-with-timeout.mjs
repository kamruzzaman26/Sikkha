export function createTimeoutFetch(fetchImpl, timeoutMs = 8000) {
  return async (input, init = {}) => {
    const callerSignal = init?.signal;
    const timeoutSignal =
      typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : null;
    let signal;
    let cleanup = () => {};

    if (timeoutSignal && typeof AbortSignal.any === "function") {
      signal = callerSignal
        ? AbortSignal.any([callerSignal, timeoutSignal])
        : timeoutSignal;
    } else {
      const controller = new AbortController();
      const listeners = [];
      let timeoutId;

      const abortFrom = (source) => {
        if (!controller.signal.aborted) {
          controller.abort(source.reason);
        }
      };
      const listen = (source) => {
        const listener = () => abortFrom(source);
        if (source.aborted) {
          abortFrom(source);
        } else {
          source.addEventListener("abort", listener, { once: true });
          listeners.push([source, listener]);
        }
      };

      if (callerSignal) listen(callerSignal);
      if (timeoutSignal) {
        listen(timeoutSignal);
      } else {
        timeoutId = setTimeout(() => {
          if (!controller.signal.aborted) {
            controller.abort(new DOMException("Request timed out", "TimeoutError"));
          }
        }, timeoutMs);
      }

      signal = controller.signal;
      cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        for (const [source, listener] of listeners) {
          source.removeEventListener("abort", listener);
        }
      };
    }

    try {
      return await fetchImpl(input, { ...init, signal });
    } finally {
      cleanup();
    }
  };
}
