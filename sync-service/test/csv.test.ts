import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CsvError, parseCsv, parseExportifyCsv } from '../src/csv';

const HEADER =
  'Track URI,Track Name,Artist URI(s),Artist Name(s),Album URI,Album Name,Album Artist URI(s),Album Artist Name(s),Album Release Date,Album Image URL,Disc Number,Track Number,Track Duration (ms),Track Preview URL,Explicit,Popularity,ISRC,Added By,Added At';

/** Builds a row in the real Exportify column order. */
function row(f: { title: string; artists: string; album?: string; ms?: string; isrc?: string }): string {
  const cols = [
    'spotify:track:1', f.title, 'spotify:artist:1', f.artists, 'spotify:album:1', f.album ?? 'Album', 'spotify:artist:1', 'AA',
    '2000-01-01', 'http://img', '1', '1', f.ms ?? '200000', '', 'false', '50', f.isrc ?? 'GBAAA0000001', 'spotify:user:x', '2020-01-01T00:00:00Z',
  ];
  return cols.map((c) => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',');
}

test('parseCsv handles quotes, escapes, embedded commas and newlines', () => {
  assert.deepEqual(parseCsv('a,"b,c","d ""q"" e","line1\nline2"\n'), [['a', 'b,c', 'd "q" e', 'line1\nline2']]);
});

test('parseCsv handles CRLF, LF, BOM, trailing newline and blank lines', () => {
  assert.deepEqual(parseCsv('a,b\r\nc,d\r\n'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(parseCsv('a,b\nc,d'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(parseCsv('﻿a,b\n'), [['a', 'b']]);
  assert.deepEqual(parseCsv('a,b\n\n\r\nc,d\n\n'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(parseCsv(''), []);
});

test('parseCsv keeps empty fields and CRLF inside quotes', () => {
  assert.deepEqual(parseCsv('a,,c\n,,x\n'), [['a', '', 'c'], ['', '', 'x']]);
  assert.deepEqual(parseCsv('"a\r\nb",c'), [['a\r\nb', 'c']]);
  assert.deepEqual(parseCsv('a,"b"'), [['a', 'b']]);
});

test('parseExportifyCsv reads the real Exportify header', () => {
  const csv = [HEADER, row({ title: 'Yellow', artists: 'Coldplay', album: 'Parachutes', ms: '266773', isrc: 'GBAYE0000667' })].join('\n');
  assert.deepEqual(parseExportifyCsv(csv), [
    { title: 'Yellow', artists: ['Coldplay'], album: 'Parachutes', durationMs: 266773, isrc: 'GBAYE0000667' },
  ]);
});

test('parseExportifyCsv splits artists on unescaped commas and unescapes "\\,"', () => {
  const csv = [HEADER, row({ title: 'Song', artists: 'Artist A,Artist B' }), row({ title: 'Two', artists: 'Tyler\\, The Creator,Kali Uchis' })].join('\r\n');
  const [a, b] = parseExportifyCsv(csv);
  assert.deepEqual(a?.artists, ['Artist A', 'Artist B']);
  assert.deepEqual(b?.artists, ['Tyler, The Creator', 'Kali Uchis']);
});

test('parseExportifyCsv handles quoted names with commas, quotes and newlines', () => {
  const csv = [HEADER, row({ title: 'Hello, "World"', artists: 'X', album: 'Two\nLines' })].join('\n');
  const [t] = parseExportifyCsv(csv);
  assert.equal(t?.title, 'Hello, "World"');
  assert.equal(t?.album, 'Two\nLines');
});

test('parseExportifyCsv copes with BOM, CRLF and a trailing newline', () => {
  const csv = '﻿' + [HEADER, row({ title: 'A', artists: 'B' })].join('\r\n') + '\r\n';
  assert.equal(parseExportifyCsv(csv).length, 1);
});

test('parseExportifyCsv leaves ISRC, duration and album undefined when blank or bad', () => {
  const csv = [HEADER, row({ title: 'A', artists: 'B', ms: 'abc', isrc: '', album: '' })].join('\n');
  assert.deepEqual(parseExportifyCsv(csv), [{ title: 'A', artists: ['B'] }]);
});

test('parseExportifyCsv finds columns by name, any order, any case, extra columns ignored', () => {
  const csv = 'Danceability,  ARTIST NAME(S) ,genres,track name,isrc,Track Duration (ms)\n0.5,"A,B",pop,Song,gb1,1000\n';
  assert.deepEqual(parseExportifyCsv(csv), [{ title: 'Song', artists: ['A', 'B'], durationMs: 1000, isrc: 'gb1' }]);
});

test('parseExportifyCsv accepts the older column names', () => {
  const csv = 'Track Name,Artist Name,Album,Duration (ms)\nSong,Someone,Rec,5000\n';
  assert.deepEqual(parseExportifyCsv(csv), [{ title: 'Song', artists: ['Someone'], album: 'Rec', durationMs: 5000 }]);
});

test('parseExportifyCsv skips rows without a track name', () => {
  const csv = [HEADER, row({ title: '', artists: '' }), row({ title: 'Real', artists: 'Me' })].join('\n');
  assert.deepEqual(parseExportifyCsv(csv).map((t) => t.title), ['Real']);
});

test('parseExportifyCsv throws friendly CsvErrors', () => {
  assert.throws(() => parseExportifyCsv(''), (e) => e instanceof CsvError && /empty/.test(e.message));
  assert.throws(() => parseExportifyCsv('﻿\n\n'), CsvError);
  assert.throws(() => parseExportifyCsv('Name,Artist\nA,B\n'), (e) => e instanceof CsvError && /"Track Name" column/.test(e.message));
  assert.throws(() => parseExportifyCsv('Track Name,Album\nA,B\n'), (e) => e instanceof CsvError && /Artist Name/.test(e.message));
  assert.throws(() => parseExportifyCsv(HEADER + '\n'), (e) => e instanceof CsvError && /any songs/.test(e.message));
  assert.throws(() => parseExportifyCsv([HEADER, row({ title: '', artists: '' })].join('\n')), CsvError);
});

test('parseExportifyCsv caps the row count', () => {
  const one = row({ title: 'A', artists: 'B' });
  const ok = [HEADER, ...Array<string>(20_000).fill(one)].join('\n');
  assert.equal(parseExportifyCsv(ok).length, 20_000);
  const tooMany = [HEADER, ...Array<string>(20_001).fill(one)].join('\n');
  assert.throws(() => parseExportifyCsv(tooMany), (e) => e instanceof CsvError && /20,000/.test(e.message));
});
