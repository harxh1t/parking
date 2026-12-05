export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Parking Management System API',
    version: '1.0.0',
    description: 'REST API for drivers, attendants, and lot admins.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/health': { get: { summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/auth/register': { post: { summary: 'Driver self-registration', responses: { '201': { description: 'Created' } } } },
    '/auth/login': { post: { summary: 'Login', responses: { '200': { description: 'OK' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh cookie', responses: { '200': { description: 'OK' } } } },
    '/auth/logout': { post: { summary: 'Logout', responses: { '200': { description: 'OK' } } } },
    '/auth/me': { get: { summary: 'Current user', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/vehicles': {
      get: { summary: 'List driver vehicles', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Add vehicle', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/lots': {
      get: { summary: 'Search parking lots', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create lot (Admin)', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/lots/{lotId}/slots/live': {
      get: { summary: 'Live slot map by floor', responses: { '200': { description: 'OK' } } },
    },
    '/bookings/quote': { post: { summary: 'Get booking price quote', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/bookings': {
      get: { summary: 'List bookings', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create booking with hold', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/bookings/{id}/extend': { post: { summary: 'Quote extension', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/bookings/{id}/cancel': { post: { summary: 'Cancel booking with refund', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/payments/orders': { post: { summary: 'Create payment order', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } } },
    '/payments/verify': { post: { summary: 'Verify payment', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/payments/webhooks/razorpay': { post: { summary: 'Razorpay webhook', responses: { '200': { description: 'OK' } } } },
    '/gate/scan-entry': { post: { summary: 'QR check-in', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/gate/scan-exit': { post: { summary: 'QR check-out', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/gate/walk-in': { post: { summary: 'Create walk-in booking', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } } },
    '/gate/cash-payment': { post: { summary: 'Record cash payment', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } } },
    '/gate/override': { post: { summary: 'Manual override with reason', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/waitlist': {
      get: { summary: 'My waitlist entries', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { summary: 'Join waitlist', security: [{ bearerAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/notifications': { get: { summary: 'My notifications', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/analytics/lots/{lotId}/dashboard': { get: { summary: 'Lot dashboard KPIs', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/analytics/lots/{lotId}/activity-logs': { get: { summary: 'Lot activity logs', security: [{ bearerAuth: [] }], responses: { '200': { description: 'OK' } } } },
    '/analytics/lots/{lotId}/reports/export': { get: { summary: 'Export CSV or PDF report', security: [{ bearerAuth: [] }], responses: { '200': { description: 'File' } } } },
  },
};
