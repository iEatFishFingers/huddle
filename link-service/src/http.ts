// The HTTP API (contract: src/add/api.ts). Downloads run one at a time; jobs are kept in memory only.
import { randomUUID } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddRequest, Job } from '../../src/add/api';
import { buildQuery, SubsonicClient, SubsonicError } from '../../src/library/subsonic';
import { AUTH_HEADERS } from '../../src/sync/api';
import type { Config } from './config';
import type { Downloader } from './download';
import { checkUrl, cleanTag, describe, Refused } from './links';

const BODY_LIMIT = 16 * 1024;
const MAX_WAITING = 3;
const MAX_KEPT_JOBS = 200;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Creds = { username: string; token: string; salt: string };
type Stored = Job & { owner: string };

export type HttpDeps = {
  config: Config;
  downloader: Downloader;
  fetchFn?: typeof fetch;
};

export function createServer({ config, downloader, fetchFn = fetch }: HttpDeps): Server {
  const jobs = new Map<string, Stored>();
  let queue: Promise<void> = Promise.resolve();

  async function authenticate(req: IncomingMessage): Promise<Creds> {
    const read = (name: string) => {
      const raw = req.headers[name.toLowerCase()];
      try {
        return typeof raw === 'string' ? decodeURIComponent(raw) : '';
      } catch {
        return '';
      }
    };
    const creds = { username: read(AUTH_HEADERS.user), token: read(AUTH_HEADERS.token), salt: read(AUTH_HEADERS.salt) };
    const refused = new HttpError(401, "Your music server sign-in didn't work. Sign out of Huddle and sign in again.");
    if (!creds.username || !creds.token || !creds.salt) throw refused;
    try {
      await new SubsonicClient({ url: config.navidromeUrl, ...creds }, fetchFn).ping();
    } catch (e) {
      if (e instanceof SubsonicError && e.code === 40) throw refused;
      throw new HttpError(502, "The server can't reach Navidrome.");
    }
    if (config.allowedUsers.length && !config.allowedUsers.includes(creds.username.toLowerCase())) {
      throw new HttpError(403, "Your account isn't allowed to add songs. Ask whoever runs the server.");
    }
    return creds;
  }

  /** Asks Navidrome to look for new files. Only admins may; otherwise its own folder watcher finds them. */
  async function startScan({ username, token, salt }: Creds): Promise<void> {
    const query = buildQuery({ u: username, t: token, s: salt, v: '1.16.1', c: 'huddle', f: 'json' });
    await fetchFn(`${config.navidromeUrl}/rest/startScan.view?${query}`).catch(() => {});
  }

  function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      let text = '';
      req.setEncoding('utf8');
      req.on('data', (chunk: string) => {
        if (text.length <= BODY_LIMIT) text += chunk;
      });
      req.on('error', reject);
      req.on('end', () => {
        try {
          if (text.length > BODY_LIMIT) throw new Error('too big');
          const parsed: unknown = JSON.parse(text);
          if (typeof parsed !== 'object' || parsed === null) throw new Error('not an object');
          resolve(parsed as Record<string, unknown>);
        } catch {
          reject(new HttpError(400, "That request wasn't valid."));
        }
      });
    });
  }

  const lookup = async (url: string) => describe(await downloader.info(url), config.maxMinutes);

  async function add(body: Record<string, unknown>, creds: Creds): Promise<Job> {
    const request: AddRequest = {
      url: checkUrl(body.url, config.allowedSites),
      title: cleanTag(body.title),
      artist: cleanTag(body.artist),
      album: cleanTag(body.album),
    };
    if (!request.title || !request.artist) throw new HttpError(400, 'Give the song a title and an artist.');
    await lookup(request.url); // the same rules as the preview, so they can't be skipped

    const waiting = [...jobs.values()].filter((j) => j.owner === creds.username && (j.state === 'queued' || j.state === 'downloading'));
    if (waiting.length >= MAX_WAITING) throw new HttpError(429, 'Wait for your other songs to finish first.');

    const job: Stored = { id: randomUUID(), owner: creds.username, title: request.title, state: 'queued' };
    jobs.set(job.id, job);
    if (jobs.size > MAX_KEPT_JOBS) jobs.delete(jobs.keys().next().value!);
    queue = queue.then(async () => {
      job.state = 'downloading';
      try {
        await downloader.save(request, config.musicDir);
        await startScan(creds);
        job.state = 'done';
      } catch (e) {
        job.state = 'error';
        job.error = e instanceof Refused ? e.message : "Couldn't save the song on the server.";
        if (!(e instanceof Refused)) console.error(e);
      }
    });
    return publicJob(job);
  }

  const publicJob = ({ owner, ...job }: Stored): Job => job;

  function send(res: ServerResponse, status: number, json?: unknown): void {
    res.statusCode = status;
    if (json === undefined) return void res.end();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(json));
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', ['Content-Type', ...Object.values(AUTH_HEADERS)].join(', '));
    if (req.method === 'OPTIONS') return send(res, 204);

    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const route = `${req.method} ${path}`;
    if (route === 'GET /api/health') return send(res, 200, { ok: true });

    if (route === 'POST /api/lookup') {
      await authenticate(req);
      const { url } = await readBody(req);
      return send(res, 200, await lookup(checkUrl(url, config.allowedSites)));
    }
    if (route === 'POST /api/add') {
      const creds = await authenticate(req);
      return send(res, 202, await add(await readBody(req), creds));
    }
    if (req.method === 'GET' && path.startsWith('/api/jobs/')) {
      const creds = await authenticate(req);
      const job = jobs.get(path.slice('/api/jobs/'.length));
      if (!job || job.owner !== creds.username) throw new HttpError(404, 'The server has forgotten that download. Check your library.');
      return send(res, 200, publicJob(job));
    }
    send(res, 404, { error: "That address doesn't exist on this server." });
  }

  return createHttpServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      if (e instanceof Refused) return send(res, 400, { error: e.message });
      console.error(e);
      send(res, 500, { error: 'Something went wrong on the server. Try again in a moment.' });
    });
  });
}
