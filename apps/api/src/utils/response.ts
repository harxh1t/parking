import type { Response } from 'express';
import type { ApiSuccessResponse, PaginationMeta } from '@smart-parking/shared';

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: PaginationMeta,
): void {
  const payload: ApiSuccessResponse<T> = meta ? { success: true, data, meta } : { success: true, data };
  res.status(statusCode).json(payload);
}
