import { NextFunction, Request, Response } from 'express';
import { metrics } from '../metrics';
import { AppError } from '../utils/AppError';

type HttpError = Error & {
  statusCode?: number;
  isOperational?: boolean;
  type?: string;
  status?: number;
};

function classify(err: HttpError): { statusCode: number; message: string; operational: boolean } {
  if (err.type === 'entity.too.large') {
    return { statusCode: 413, message: 'Payload too large', operational: true };
  }
  if (err.type === 'entity.parse.failed') {
    return { statusCode: 400, message: 'Malformed JSON', operational: true };
  }
  if (err instanceof AppError || err.isOperational === true) {
    return {
      statusCode: err.statusCode || err.status || 400,
      message: err.message,
      operational: true,
    };
  }
  return { statusCode: 500, message: 'Internal Server Error', operational: false };
}

export const errorHandler = (
  err: HttpError,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  const { statusCode, message, operational } = classify(err);
  const leaked =
    !operational &&
    (message !== 'Internal Server Error' || Boolean(err.stack && message.includes(err.stack)));

  metrics.recordError({
    operational,
    masked: !operational,
    statusCode,
    leaked,
  });

  if (process.env.NODE_ENV !== 'test') {
    console.error(`[Error] ${req.method} ${req.path}:`, operational ? message : err);
  }

  res.status(statusCode).json({
    status: 'error',
    message,
  });
};
