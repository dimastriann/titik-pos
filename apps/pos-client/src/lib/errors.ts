export type ApiError = {
  code: string;
  message: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function toApiError(error: unknown): ApiError {
  if (isRecord(error)) {
    const { code, message } = error;
    if (typeof code === "string" && typeof message === "string") {
      return { code, message };
    }
  }

  if (error instanceof Error) {
    return { code: "CLIENT_ERROR", message: error.message };
  }

  if (typeof error === "string") {
    return { code: "CLIENT_ERROR", message: error };
  }

  return { code: "CLIENT_ERROR", message: "Terjadi kesalahan tak terduga." };
}
