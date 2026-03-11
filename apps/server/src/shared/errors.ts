/**
 * Structured application error with a machine-readable code and HTTP status.
 * Thrown throughout services and caught by transport layers to build error responses.
 */
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}
