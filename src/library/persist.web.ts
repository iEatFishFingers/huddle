// Web twin of persist.ts: the same documents, kept in localStorage.
const PREFIX = 'huddle:';

export function readJson<T>(name: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function writeJson(name: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch (e) {
    console.warn(`[library] couldn't save ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function removeJson(name: string): void {
  try {
    localStorage.removeItem(PREFIX + name);
  } catch {}
}
