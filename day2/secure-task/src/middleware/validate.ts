import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { metrics } from '../metrics.js';

type Source = 'body' | 'params' | 'query';

// Parsed (and therefore trusted) data is exposed on res.locals.validated;
// handlers must never read the raw req[source] directly.
export const validate = (schema: ZodTypeAny, source: Source = 'body') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      metrics.recordValidation(result.error.issues);
      res.status(400).json({
        error: 'Validation failed',
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: issue.code,
          message: issue.message,
        })),
      });
      return;
    }
    metrics.recordValidation([]);
    res.locals.validated = result.data;
    next();
  };
};
