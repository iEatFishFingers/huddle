// The contract between the Huddle app and huddle-add (the "Add from link" service in link-service/).
// Pure TypeScript: the app and the service both import this file.
// Sign-in headers are the same as huddle-sync's (AUTH_HEADERS in ../sync/api). Errors are `{ error }`, safe to show.

export const ADD_DEFAULT_PORT = 4535;

export type LinkTags = { title: string; artist: string; album: string };

/** POST /api/lookup {url} */
export type LookupResponse = LinkTags & {
  durationSec: number;
  site: string;
  /** What the site says about the licence, or null when it says nothing. */
  license: string | null;
};

/** POST /api/add */
export type AddRequest = LinkTags & { url: string };

/** The reply to POST /api/add, and GET /api/jobs/:id */
export type Job = {
  id: string;
  title: string;
  state: 'queued' | 'downloading' | 'done' | 'error';
  error?: string;
};
