export type RoleKey = "registration_desk" | "matchmaker" | "accounts" | "admin";

export type MemberPrincipal = {
  kind: "member";
  accountId: string;
  sessionId: string;
  requestId: string;
  ipHash?: Buffer;
};

export type StaffPrincipal = {
  kind: "staff";
  staffId: string;
  displayName: string;
  roles: RoleKey[];
  sessionId: string;
  mfa: boolean;
  accessJwtSub: string;
  requestId: string;
  ipHash?: Buffer;
};

export type SystemPrincipal = {
  kind: "system";
  job: string;
  requestId: string;
};

export type AnonymousPrincipal = {
  kind: "anonymous";
  requestId: string;
  ipHash: Buffer;
  uaSummary: string;
};

export type Principal =
  | MemberPrincipal
  | StaffPrincipal
  | SystemPrincipal
  | AnonymousPrincipal;

export class NotFoundError extends Error {
  readonly statusCode = 404;
  constructor(message = "Resource not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends Error {
  readonly statusCode = 403;
  constructor(message = "Access denied") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class UnauthorizedError extends Error {
  readonly statusCode = 401;
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ValidationError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class ConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class RateLimitError extends Error {
  readonly statusCode = 429;
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number, message = "Too many requests") {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
