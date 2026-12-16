import type { Request, Response, NextFunction } from "express";
import type { ZodType } from "zod";

/** Validates req.body against a zod schema; parsing failures reach the error middleware. */
export const validateBody =
  (schema: ZodType) =>
  (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body ?? {});
    next();
  };
