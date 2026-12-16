/** Unified API error with an HTTP status code and optional details. */
export class ApiError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  static badRequest(message: string, details?: unknown) {
    return new ApiError(400, message, details);
  }
  static unauthorized(message = "Authentication required") {
    return new ApiError(401, message);
  }
  static forbidden(message = "You do not have permission to perform this action") {
    return new ApiError(403, message);
  }
  static notFound(message = "Resource not found") {
    return new ApiError(404, message);
  }
  static conflict(message: string, details?: unknown) {
    return new ApiError(409, message, details);
  }
}

/** Wraps an async route handler so rejected promises reach the error middleware. */
export const asyncHandler = <T extends (req: any, res: any, next?: any) => Promise<any>>(fn: T) => {
  return (req: any, res: any, next: any) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/** Standard success envelope used by every API response. */
export const ok = <T>(res: any, data: T, statusCode = 200) =>
  res.status(statusCode).json({ success: true, data });
