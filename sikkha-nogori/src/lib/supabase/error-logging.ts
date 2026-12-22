type ErrorRecord = {
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  message?: unknown;
};

export function logSupabaseError(context: string, error: unknown): void {
  const record =
    error && typeof error === "object" ? (error as ErrorRecord) : {};
  const message =
    typeof record.message === "string"
      ? record.message
      : error instanceof Error
        ? error.message
        : "Unknown error";
  const code = typeof record.code === "string" ? record.code : undefined;
  const status =
    typeof record.status === "number"
      ? record.status
      : typeof record.statusCode === "number"
        ? record.statusCode
        : undefined;

  console.error(context, {
    ...(code ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
    message,
  });
}
