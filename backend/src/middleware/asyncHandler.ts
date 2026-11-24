import { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * Wraps an async Express 4 route handler to ensure any rejected promises
 * or thrown errors are safely forwarded to the Express error middleware.
 */
export const asyncHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
): RequestHandler => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
