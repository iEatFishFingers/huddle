// Calls to huddle-add (contract in api.ts). Pure TypeScript.
import type { ServerConfig } from '../library/subsonic';
import { authHeaders, defaultSyncServerUrl } from '../sync/client';
import { ADD_DEFAULT_PORT, type AddRequest, type Job, type LookupResponse } from './api';

/** Where huddle-add usually is: the Navidrome host on its own port. */
export const defaultAddServerUrl = (navidromeUrl: string): string | null =>
  defaultSyncServerUrl(navidromeUrl)?.replace(/:\d+$/, `:${ADD_DEFAULT_PORT}`) ?? null;

export class AddApi {
  constructor(
    private baseUrl: string,
    private who: Pick<ServerConfig, 'username' | 'token' | 'salt'>,
  ) {}

  private async request<T>(path: string, body?: unknown): Promise<T> {
    // Looking a link up can take a while on a small NAS.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      let res: Response;
      try {
        res = await fetch(this.baseUrl + path, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { ...authHeaders(this.who), 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
      } catch {
        throw new Error("Can't reach the server. Check the address and that huddle-add is running.");
      }
      const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!res.ok || !json) throw new Error(json?.error || 'The server gave an unexpected answer.');
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  lookup = (url: string) => this.request<LookupResponse>('/api/lookup', { url });
  add = (request: AddRequest) => this.request<Job>('/api/add', request);
  job = (id: string) => this.request<Job>(`/api/jobs/${encodeURIComponent(id)}`);
}
