import type { ApiErrorResponse, ApiSuccessResponse } from '@smart-parking/shared';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;

  const makeHeaders = (token: string | null): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  });

  let response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: 'include',
    headers: makeHeaders(inMemoryAccessToken),
  });

  if (response.status === 401 && !skipAuthRefresh && path !== '/auth/refresh') {
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      const refreshJson = (await refreshRes.json()) as ApiSuccessResponse<{ accessToken: string }>;
      setAccessToken(refreshJson.data.accessToken);
      response = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: 'include',
        headers: makeHeaders(inMemoryAccessToken),
      });
    } else {
      setAccessToken(null);
    }
  }

  const json = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  if (!response.ok || !json.success) {
    const err = !json.success ? json.error : { code: 'UNKNOWN', message: 'Request failed' };
    throw new ApiClientError(response.status, err.code, err.message, err.details);
  }

  return json.data;
}
