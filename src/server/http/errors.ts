import "server-only";

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "MFA_REQUIRED"
  | "STEP_UP_REQUIRED"
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "INVALID_SIGNATURE"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA"
  | "RATE_LIMITED"
  | "INTERNAL";

const HTTP_STATUS = new Map<ErrorCode, number>([
  ["VALIDATION_FAILED", 400],
  ["UNAUTHENTICATED", 401],
  ["FORBIDDEN", 403],
  ["MFA_REQUIRED", 403],
  ["STEP_UP_REQUIRED", 403],
  ["NOT_FOUND", 404],
  ["INVALID_TRANSITION", 409],
  ["INVALID_SIGNATURE", 400],
  ["CONFLICT", 409],
  ["PAYLOAD_TOO_LARGE", 413],
  ["UNSUPPORTED_MEDIA", 415],
  ["RATE_LIMITED", 429],
  ["INTERNAL", 500],
]);

export type ValidationFieldIssue = { path: string; issue: string };

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly fields?: ValidationFieldIssue[];
  readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    message: string,
    options?: { fields?: ValidationFieldIssue[]; retryAfterSeconds?: number },
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = HTTP_STATUS.get(code) ?? 500;
    this.fields = options?.fields;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export class ValidationFailedError extends AppError {
  constructor(fields: ValidationFieldIssue[], message = "Validation failed") {
    super("VALIDATION_FAILED", message, { fields });
    this.name = "ValidationFailedError";
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = "Authentication required") {
    super("UNAUTHENTICATED", message);
    this.name = "UnauthenticatedError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super("FORBIDDEN", message);
    this.name = "ForbiddenError";
  }
}

export class MfaRequiredError extends AppError {
  constructor(message = "Multi-factor authentication required") {
    super("MFA_REQUIRED", message);
    this.name = "MfaRequiredError";
  }
}

export class StepUpRequiredError extends AppError {
  constructor(message = "Step-up authentication required") {
    super("STEP_UP_REQUIRED", message);
    this.name = "StepUpRequiredError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super("NOT_FOUND", message);
    this.name = "NotFoundError";
  }
}

export class InvalidTransitionError extends AppError {
  constructor(message = "Invalid status transition") {
    super("INVALID_TRANSITION", message);
    this.name = "InvalidTransitionError";
  }
}

/** Webhook signature/mode rejected (W1/W2/W15). Generic message: never says why in detail. */
export class InvalidSignatureError extends AppError {
  constructor(message = "Invalid webhook request") {
    super("INVALID_SIGNATURE", message);
    this.name = "InvalidSignatureError";
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict") {
    super("CONFLICT", message);
    this.name = "ConflictError";
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = "Payload too large") {
    super("PAYLOAD_TOO_LARGE", message);
    this.name = "PayloadTooLargeError";
  }
}

export class UnsupportedMediaError extends AppError {
  constructor(message = "Unsupported media type") {
    super("UNSUPPORTED_MEDIA", message);
    this.name = "UnsupportedMediaError";
  }
}

export class RateLimitedError extends AppError {
  constructor(retryAfterSeconds: number, message = "Rate limit exceeded") {
    super("RATE_LIMITED", message, { retryAfterSeconds });
    this.name = "RateLimitedError";
  }
}

export function toErrorResponse(
  error: unknown,
  requestId: string,
): { status: number; body: Record<string, unknown>; headers?: Record<string, string> } {
  if (error instanceof AppError) {
    const err: Record<string, unknown> = {
      code: error.code,
      message: error.message,
      requestId,
    };
    if (error.code === "VALIDATION_FAILED" && error.fields) {
      err.fields = error.fields;
    }
    const headers: Record<string, string> = {};
    if (error.code === "RATE_LIMITED" && error.retryAfterSeconds != null) {
      headers["Retry-After"] = String(error.retryAfterSeconds);
    }
    return { status: error.httpStatus, body: { error: err }, headers };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL",
        message: "An unexpected error occurred",
        requestId,
      },
    },
  };
}
