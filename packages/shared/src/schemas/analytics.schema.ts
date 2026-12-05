import { z } from 'zod';
import { paginationQuerySchema } from './common.schema.js';

export const analyticsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const activityLogsQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().optional(),
});

export const reportExportQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']).default('csv'),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type ActivityLogsQuery = z.infer<typeof activityLogsQuerySchema>;
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;
