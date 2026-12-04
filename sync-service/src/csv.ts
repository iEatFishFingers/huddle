// Exportify (https://exportify.net) playlist CSV import.
import type { SourceTrack } from './types';

/** Thrown with a message meant to be shown to a non-technical person. */
export class CsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvError';
  }
}

/** Playlists above this are almost certainly the wrong file (Spotify's own limit is 10,000 per playlist). */
const MAX_ROWS = 20_000;

/** RFC 4180: quoted fields, "" escapes, commas/newlines inside quotes, CRLF or LF, optional BOM. Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endRow = (): void => {
    row.push(field);
    field = '';
    if (row.some((f) => f !== '')) rows.push(row);
    row = [];
  };

  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += c;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** Exportify joins artists with "," and escapes a comma inside a name as "\,". */
function splitExportifyArtists(s: string): string[] {
  const names: string[] = [];
  let current = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === ',') {
      current += ',';
      i++;
    } else if (s[i] === ',') {
      names.push(current);
      current = '';
    } else current += s[i];
  }
  names.push(current);
  return names.map((n) => n.trim()).filter((n) => n !== '');
}

const COLUMNS = {
  title: ['track name'],
  artists: ['artist name(s)', 'artist name', 'artists'],
  album: ['album name', 'album'],
  duration: ['track duration (ms)', 'duration (ms)'],
  isrc: ['isrc'],
};

/** Reads an Exportify export into tracks. Columns are found by header name (case-insensitive), not position. */
export function parseExportifyCsv(text: string): SourceTrack[] {
  const rows = parseCsv(text);
  const [header, ...body] = rows;
  if (!header) throw new CsvError('This file is empty. Export your playlist from Exportify again and upload the .csv file.');

  const names = header.map((h) => h.trim().toLowerCase());
  const find = (options: string[]): number => names.findIndex((n) => options.includes(n));
  const [title, artists, album, duration, isrc] = [
    find(COLUMNS.title),
    find(COLUMNS.artists),
    find(COLUMNS.album),
    find(COLUMNS.duration),
    find(COLUMNS.isrc),
  ];
  if (title < 0) throw new CsvError('This file doesn\'t look like an Exportify playlist export. It needs a "Track Name" column.');
  if (artists < 0) throw new CsvError('This file doesn\'t look like an Exportify playlist export. It needs an "Artist Name(s)" column.');
  if (body.length > MAX_ROWS) {
    throw new CsvError(`This playlist has ${body.length.toLocaleString('en')} rows, which is more than the ${MAX_ROWS.toLocaleString('en')} we can import.`);
  }

  const tracks: SourceTrack[] = [];
  for (const r of body) {
    const name = r[title]?.trim();
    if (!name) continue; // local files and episodes come through with blank data
    const track: SourceTrack = { title: name, artists: splitExportifyArtists(r[artists] ?? '') };
    const albumName = album >= 0 ? r[album]?.trim() : undefined;
    if (albumName) track.album = albumName;
    const ms = duration >= 0 ? r[duration]?.trim() : undefined;
    if (ms && /^\d+$/.test(ms)) track.durationMs = Number(ms);
    const code = isrc >= 0 ? r[isrc]?.trim() : undefined;
    if (code) track.isrc = code;
    tracks.push(track);
  }
  if (tracks.length === 0) throw new CsvError('We couldn\'t find any songs in this file. Is the playlist empty?');
  return tracks;
}
