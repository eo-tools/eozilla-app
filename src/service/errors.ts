import { HttpError } from "@/utils/http";
import type { ApiError } from "./models";

export class LoginError extends Error {
  constructor(readonly status: number) {
    super(`Login request failed (${status}).`);
  }
}

export class ServiceError extends Error {
  apiError: ApiError;

  constructor(apiError: ApiError) {
    super(apiError.title || apiError.type);
    this.apiError = apiError;
  }
}

export function isAuthenticationError(error: unknown): boolean {
  // Sen4CAP also uses 405 for rejected login credentials.
  if (error instanceof LoginError)
    return [401, 403, 405].includes(error.status);
  if (error instanceof HttpError)
    return [401, 403].includes(error.response.status);
  if (error instanceof ServiceError)
    return [401, 403].includes(error.apiError.status);
  return false;
}
