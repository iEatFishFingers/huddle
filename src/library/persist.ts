// Small JSON documents kept in the app's documents folder (native). The web twin is persist.web.ts.
import { Directory, File, Paths } from 'expo-file-system';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const root = () => new Directory(Paths.document, 'huddle-library');

export function readJson<T>(name: string): T | null {
  try {
    const f = new File(root(), name);
    return f.exists ? (JSON.parse(f.textSync()) as T) : null;
  } catch (e) {
    console.warn(`[library] couldn't read ${name}: ${errText(e)}`);
    return null;
  }
}

export function writeJson(name: string, value: unknown): void {
  try {
    const dir = root();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const f = new File(dir, name);
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify(value));
  } catch (e) {
    console.warn(`[library] couldn't save ${name}: ${errText(e)}`);
  }
}

export function removeJson(name: string): void {
  try {
    const f = new File(root(), name);
    if (f.exists) f.delete();
  } catch {}
}
