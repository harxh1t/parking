# Deployment Guide

## Environment Variables
Ensure all variables from `.env.example` are configured in production with strong random secrets (`>= 32` chars for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_SIGNING_SECRET`) and `NODE_ENV=production`.

## Build & Start
```bash
pnpm install --frozen-lockfile
pnpm --filter @smart-parking/shared build
pnpm --filter @smart-parking/api db:generate
pnpm db:migrate
pnpm build
pnpm --filter @smart-parking/api start
```
Serve `apps/web/dist` behind Nginx, Caddy, or a CDN pointing `/api` and `/socket.io` to the Node API server.
