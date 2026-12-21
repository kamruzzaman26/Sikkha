function safeResponseMessage(responseText, signedUrl) {
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    return "";
  }
  if (!payload || typeof payload !== "object") return "";

  const candidate = [payload.error, payload.message].find(
    (value) => typeof value === "string" && value.trim(),
  );
  if (typeof candidate !== "string") return "";

  let message = candidate;
  try {
    const url = new URL(signedUrl);
    for (const value of url.searchParams.values()) {
      if (value) message = message.replaceAll(value, "[redacted]");
    }
  } catch {
    return "";
  }

  message = message
    .replaceAll(signedUrl, "[redacted URL]")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted URL]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "[redacted]")
    .replace(/\bsb_(?:publishable|secret)_[A-Za-z0-9_-]+/gi, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted]")
    .replace(
      /\b(?:token|key|secret|authorization|signature|credential)\s*[:=]\s*["']?[^,\s}"']+/gi,
      "[redacted]",
    )
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .trim();

  if (
    /https?:\/\/|[?&][^=\s]+=[^&\s]+|\b(?:token|key|secret|authorization|signature|credential|bearer)\b/i.test(
      message,
    )
  ) {
    return "";
  }
  return message.slice(0, 160);
}

export class UploadRequestError extends Error {
  /** @param {string} message @param {number} status */
  constructor(message, status) {
    super(message);
    this.name = "UploadRequestError";
    this.status = status;
  }
}

/**
 * @param {string} signedUrl
 * @param {Blob} blob
 * @param {string} contentType
 * @param {(progress: number) => void} onProgress
 * @returns {Promise<void>}
 */
export function uploadWithProgress(signedUrl, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", signedUrl);
    request.setRequestHeader("Content-Type", contentType);
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    request.onerror = () =>
      reject(new UploadRequestError("Network error while uploading.", 0));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
        return;
      }

      const detail = safeResponseMessage(request.responseText, signedUrl);
      const message = detail
        ? `Upload failed (HTTP ${request.status}): ${detail}`
        : `Upload failed (HTTP ${request.status}).`;
      reject(new UploadRequestError(message, request.status));
    };
    request.send(blob);
  });
}
