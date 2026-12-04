import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Song } from '../../src/library/subsonic';
import { MIN_CONFIDENCE, buildIndex, matchAll } from '../src/match';
import type { SourceTrack } from '../src/types';

const song = (id: string, title: string, artist: string, extra: Partial<Song> = {}): Song => ({ id, title, artist, duration: 200, ...extra });
const track = (title: string, artists: string[], extra: Partial<SourceTrack> = {}): SourceTrack => ({ title, artists, durationMs: 200_000, ...extra });
const idOf = (lib: Song[], t: SourceTrack): string | undefined => buildIndex(lib).match(t)?.song.id;

test('MIN_CONFIDENCE is 0.8 and size reports the library size', () => {
  assert.equal(MIN_CONFIDENCE, 0.8);
  assert.equal(buildIndex([song('1', 'A', 'B'), song('2', 'C', 'D')]).size, 2);
});

test('empty library matches nothing', () => {
  assert.equal(buildIndex([]).match(track('Yellow', ['Coldplay'])), null);
});

test('exact artist and title match', () => {
  const m = buildIndex([song('1', 'Yellow', 'Coldplay')]).match(track('Yellow', ['Coldplay']));
  assert.equal(m?.song.id, '1');
  assert.equal(m?.method, 'artist-title');
  assert.equal(m?.confidence, 0.95);
});

test('accents, case and punctuation do not matter', () => {
  assert.equal(idOf([song('1', 'Crazy in Love', 'Beyoncé')], track('Crazy In Love', ['Beyonce'])), '1');
  assert.equal(idOf([song('1', 'Hoppípolla', 'Sigur Rós')], track('Hoppipolla', ['Sigur Ros'])), '1');
  assert.equal(idOf([song('1', 'Ace of Spades', 'Motörhead')], track('Ace Of Spades', ['Motorhead'])), '1');
  assert.equal(idOf([song('1', 'Lean On', 'MØ')], track('Lean On', ['Mø'])), '1');
  assert.equal(idOf([song('1', "Don't Stop Me Now", 'Queen')], track('Dont Stop Me Now', ['Queen'])), '1');
  assert.equal(idOf([song('1', 'Back In Black', 'AC/DC')], track('Back in Black', ['AC/DC'])), '1');
  assert.equal(idOf([song('1', 'Get the Party Started', 'P!nk')], track('Get The Party Started', ['P!nk'])), '1');
});

test('leading "The" on artists is ignored, but not on titles', () => {
  assert.equal(idOf([song('1', 'Help!', 'The Beatles')], track('Help!', ['Beatles'])), '1');
  assert.equal(idOf([song('1', 'Help!', 'Beatles')], track('Help!', ['The Beatles'])), '1');
  assert.equal(idOf([song('1', 'The Scientist', 'Coldplay')], track('Scientist', ['Coldplay'])), undefined);
});

test('featured artists in the title are ignored', () => {
  assert.equal(idOf([song('1', 'Song', 'A')], track('Song (feat. B)', ['A', 'B'])), '1');
  assert.equal(idOf([song('1', 'Song (feat. B)', 'A')], track('Song', ['A'])), '1');
  assert.equal(idOf([song('1', 'Song - feat. B', 'A')], track('Song (with B)', ['A'])), '1');
});

test('featured artists in the library artist string match any Spotify artist', () => {
  for (const artist of ['A feat. B', 'A ft. B', 'A featuring B', 'A with B', 'A, B', 'A; B', 'A x B', 'A / B']) {
    assert.equal(idOf([song('1', 'Song', artist)], track('Song', ['A', 'B'])), '1', artist);
    assert.equal(idOf([song('1', 'Song', artist)], track('Song', ['B'])), '1', artist);
  }
});

test('structured song.artists also count', () => {
  const lib = [song('1', 'Song', 'Various Artists', { artists: [{ name: 'Real Artist' }, { name: 'Guest' }] })];
  assert.equal(idOf(lib, track('Song', ['Guest'])), '1');
  assert.equal(idOf(lib, track('Song', ['Nobody'])), undefined);
});

test('"&" and "and" are interchangeable and not split', () => {
  assert.equal(idOf([song('1', 'The Boxer', 'Simon and Garfunkel')], track('The Boxer', ['Simon & Garfunkel'])), '1');
  assert.equal(idOf([song('1', 'The Boxer', 'Simon & Garfunkel')], track('The Boxer', ['Simon & Garfunkel'])), '1');
  assert.equal(idOf([song('1', 'Dog Days', 'Florence + the Machine')], track('Dog Days', ['Florence and the Machine'])), '1');
  // Half of a joint name is not the artist.
  assert.equal(idOf([song('1', 'The Boxer', 'Simon & Garfunkel')], track('The Boxer', ['Simon'])), undefined);
});

test('several Spotify artists: any one compatible is enough; joined string matches a library display string', () => {
  assert.equal(idOf([song('1', 'Song', 'B')], track('Song', ['A', 'B', 'C'])), '1');
  assert.equal(idOf([song('1', 'Song', 'A, B')], track('Song', ['A', 'B'])), '1');
  assert.equal(idOf([song('1', 'Song', 'A')], track('Song', ['A, B'])), '1');
});

test('same title by a different artist is rejected', () => {
  const lib = [song('1', 'Hello', 'Adele'), song('2', 'Hello', 'Lionel Richie')];
  assert.equal(idOf(lib, track('Hello', ['Lionel Richie'])), '2');
  assert.equal(idOf(lib, track('Hello', ['Adele'])), '1');
  assert.equal(idOf(lib, track('Hello', ['Metallica'])), undefined);
  assert.equal(idOf([song('1', 'Hello', 'Adele')], track('Hello', ['Lionel Richie'])), undefined);
});

test('remaster / edit / version suffixes on either side are ignored', () => {
  const suffixes = [
    ' - Remastered', ' - Remastered 2011', ' - 2011 Remaster', ' (Remastered 2009)', ' (2015 Remaster)', ' - Single Version',
    ' (Radio Edit)', ' - Radio Edit', ' (Album Version)', ' - Mono', ' (Deluxe Edition)', ' (Bonus Track)', ' (Explicit)', ' (Clean)',
  ];
  for (const s of suffixes) {
    assert.equal(idOf([song('1', 'Song', 'A')], track('Song' + s, ['A'])), '1', s);
    assert.equal(idOf([song('1', 'Song' + s, 'A')], track('Song', ['A'])), '1', s);
    assert.equal(idOf([song('1', 'Song' + s, 'A')], track('Song - Remastered', ['A'])), '1', s);
  }
});

test('variants are kept apart', () => {
  const studio = [song('1', 'Song', 'A')];
  for (const v of [' - Live at Wembley', ' (Live)', ' (Acoustic Version)', ' - Bob Remix', ' (Instrumental)', ' - Demo', ' (Karaoke Version)', ' (Unplugged)']) {
    assert.equal(idOf(studio, track('Song' + v, ['A'])), undefined, `studio lib vs ${v}`);
    assert.equal(idOf([song('2', 'Song' + v, 'A')], track('Song', ['A'])), undefined, `${v} lib vs studio`);
  }
});

test('the same variant matches itself, even worded differently', () => {
  assert.equal(idOf([song('1', 'Song - Live at Wembley', 'A')], track('Song (Live)', ['A'])), '1');
  assert.equal(idOf([song('1', 'Song - Bob Remix', 'A')], track('Song (Alice Remix)', ['A'])), '1');
  assert.equal(idOf([song('1', 'Song (Live) (Acoustic)', 'A')], track('Song - Acoustic - Live', ['A'])), '1');
  assert.equal(idOf([song('1', 'Song - Live - Remastered 2011', 'A')], track('Song - Live', ['A'])), '1');
});

test('different variants of the same song do not match each other', () => {
  assert.equal(idOf([song('1', 'Song (Live)', 'A')], track('Song (Acoustic)', ['A'])), undefined);
  assert.equal(idOf([song('1', 'Song (Live)', 'A')], track('Song (Live) (Acoustic)', ['A'])), undefined);
});

test('picks the variant that matches among several library copies', () => {
  const lib = [song('live', 'Song (Live)', 'A'), song('studio', 'Song', 'A'), song('rmx', 'Song - Remix', 'A')];
  assert.equal(idOf(lib, track('Song', ['A'])), 'studio');
  assert.equal(idOf(lib, track('Song - Live', ['A'])), 'live');
  assert.equal(idOf(lib, track('Song (Remix)', ['A'])), 'rmx');
});

test('duration: within 3 s is 0.95, 3-10 s is 0.8 when alone, further is rejected', () => {
  const lib = [song('1', 'Song', 'A', { duration: 200 })];
  const at = (sec: number) => buildIndex(lib).match(track('Song', ['A'], { durationMs: sec * 1000 }));
  assert.equal(at(203)?.confidence, 0.95);
  assert.equal(at(197)?.confidence, 0.95);
  assert.equal(at(203.5)?.confidence, 0.8);
  assert.equal(at(210)?.confidence, 0.8);
  assert.equal(at(190)?.confidence, 0.8);
  assert.equal(at(210.5), null);
  assert.equal(at(100), null);
});

test('duration: a 3-10 s gap is rejected when another candidate is also within 10 s', () => {
  const lib = [song('1', 'Song', 'A', { duration: 205 }), song('2', 'Song', 'A', { duration: 195 })];
  assert.equal(idOf(lib, track('Song', ['A'], { durationMs: 200_000 })), undefined);
  // ...but a close one still wins over a looser one.
  const lib2 = [song('1', 'Song', 'A', { duration: 205 }), song('2', 'Song', 'A', { duration: 201 })];
  assert.equal(idOf(lib2, track('Song', ['A'], { durationMs: 200_000 })), '2');
});

test('duration: a far candidate does not block a single near one', () => {
  const lib = [song('far', 'Song', 'A', { duration: 400 }), song('near', 'Song', 'A', { duration: 205 })];
  assert.equal(buildIndex(lib).match(track('Song', ['A'], { durationMs: 200_000 }))?.song.id, 'near');
});

test('duration: unknown on either side gives 0.85', () => {
  const noTrackDuration = buildIndex([song('1', 'Song', 'A')]).match(track('Song', ['A'], { durationMs: undefined }));
  assert.equal(noTrackDuration?.confidence, 0.85);
  const noSongDuration = buildIndex([song('1', 'Song', 'A', { duration: undefined })]).match(track('Song', ['A']));
  assert.equal(noSongDuration?.confidence, 0.85);
});

test('duration tie-break: closest wins (album vs compilation copy)', () => {
  const lib = [song('compilation', 'Song', 'A', { duration: 202 }), song('album', 'Song', 'A', { duration: 200 })];
  assert.equal(idOf(lib, track('Song', ['A'], { durationMs: 200_000 })), 'album');
  assert.equal(idOf(lib, track('Song', ['A'], { durationMs: 202_500 })), 'compilation');
});

test('exact tie goes to the first song in library order', () => {
  const lib = [song('first', 'Song', 'A', { duration: 200 }), song('second', 'Song', 'A', { duration: 200 })];
  assert.equal(idOf(lib, track('Song', ['A'])), 'first');
  assert.equal(idOf(lib, track('Song', ['A'], { durationMs: undefined })), 'first');
  assert.equal(idOf([...lib].reverse(), track('Song', ['A'])), 'second');
});

test('a known close duration beats an unknown one', () => {
  const lib = [song('unknown', 'Song', 'A', { duration: undefined }), song('known', 'Song', 'A', { duration: 200 })];
  assert.equal(idOf(lib, track('Song', ['A'])), 'known');
});

test('ISRC match is confidence 1 and beats a different title', () => {
  const lib = [song('1', 'Totally Different Title', 'Someone Else', { isrc: ['GBAYE0000667'] }), song('2', 'Yellow', 'Coldplay')];
  const m = buildIndex(lib).match(track('Yellow', ['Coldplay'], { isrc: 'GBAYE0000667' }));
  assert.equal(m?.song.id, '1');
  assert.equal(m?.method, 'isrc');
  assert.equal(m?.confidence, 1);
});

test('ISRC is case-insensitive and trimmed, and a song can carry several', () => {
  const lib = [song('1', 'X', 'Y', { isrc: ['usabc0000001', ' GBAYE0000667 '] })];
  assert.equal(idOf(lib, track('Other', ['Z'], { isrc: 'gbaye0000667' })), '1');
  assert.equal(idOf(lib, track('Other', ['Z'], { isrc: ' USABC0000001' })), '1');
  assert.equal(idOf(lib, track('Other', ['Z'], { isrc: 'XXXXX0000000' })), undefined);
});

test('ISRC with several songs prefers the closest duration', () => {
  const lib = [song('a', 'Song', 'A', { duration: 230, isrc: ['I1'] }), song('b', 'Song', 'A', { duration: 201, isrc: ['I1'] })];
  assert.equal(idOf(lib, track('Song', ['A'], { isrc: 'I1' })), 'b');
});

test('ISRC with wildly different duration falls back to artist/title, and fails if that fails too', () => {
  const lib = [song('1', 'Other Song', 'Other', { duration: 400, isrc: ['I1'] }), song('2', 'Song', 'A', { duration: 200 })];
  const m = buildIndex(lib).match(track('Song', ['A'], { isrc: 'I1', durationMs: 200_000 }));
  assert.equal(m?.song.id, '2');
  assert.equal(m?.method, 'artist-title');
  assert.equal(idOf([lib[0]!], track('Song', ['A'], { isrc: 'I1', durationMs: 200_000 })), undefined);
  // Exactly 30 s apart is still trusted.
  assert.equal(idOf([song('1', 'X', 'Y', { duration: 230, isrc: ['I1'] })], track('Z', ['W'], { isrc: 'I1', durationMs: 200_000 })), '1');
});

test('ISRC with unknown durations is trusted; a blank ISRC is ignored', () => {
  assert.equal(idOf([song('1', 'X', 'Y', { duration: undefined, isrc: ['I1'] })], track('Z', ['W'], { isrc: 'I1' })), '1');
  assert.equal(idOf([song('1', 'X', 'Y', { isrc: [''] })], track('Z', ['W'], { isrc: '' })), undefined);
  assert.equal(idOf([song('1', 'X', 'Y', { isrc: [''] })], track('Z', ['W'], { isrc: '   ' })), undefined);
});

test('never a weak guess: partial titles and unrelated songs do not match', () => {
  const lib = [song('1', 'Yellow Submarine', 'The Beatles'), song('2', 'Yellow', 'Coldplay')];
  assert.equal(idOf(lib, track('Yellow Sub', ['The Beatles'])), undefined);
  assert.equal(idOf(lib, track('Yellow', ['The Beatles'])), undefined);
  assert.equal(idOf(lib, track('', [])), undefined);
  assert.equal(idOf([song('1', 'Song', '')], track('Song', [])), undefined);
});

test('matchAll keeps Spotify order, skips missing and keeps duplicates', () => {
  const lib = [song('1', 'One', 'A'), song('2', 'Two', 'A'), song('3', 'Three', 'A')];
  const tracks = [track('Three', ['A']), track('Nope', ['A']), track('One', ['A']), track('Three', ['A']), track('Two', ['A'])];
  const r = matchAll(buildIndex(lib), tracks);
  assert.deepEqual(r.songIds, ['3', '1', '3', '2']);
  assert.deepEqual(r.missing, [tracks[1]]);
  assert.equal(r.matched.length, 4);
  assert.equal(r.matched[0]?.track, tracks[0]);
  assert.equal(r.matched[0]?.match.song.id, '3');
});

test('matchAll with nothing to do', () => {
  assert.deepEqual(matchAll(buildIndex([]), []), { matched: [], missing: [], songIds: [] });
  const r = matchAll(buildIndex([]), [track('A', ['B'])]);
  assert.deepEqual(r.songIds, []);
  assert.equal(r.missing.length, 1);
});

test('a 20,000-song library indexes and matches quickly', () => {
  const lib: Song[] = [];
  for (let i = 0; i < 20_000; i++) {
    lib.push(song(String(i), `Song number ${i} (Remastered 2011)`, `Artist ${i % 500} feat. Guest ${i % 7}`, { duration: 180 + (i % 60), isrc: [`ISRC${i}`] }));
  }
  const t0 = performance.now();
  const index = buildIndex(lib);
  for (let i = 0; i < 1_000; i++) {
    assert.equal(index.match(track(`Song number ${i * 17}`, [`Artist ${(i * 17) % 500}`], { durationMs: (180 + ((i * 17) % 60)) * 1000 }))?.song.id, String(i * 17));
  }
  assert.equal(index.match(track('Song number 5', ['Artist 5'], { isrc: 'isrc5', durationMs: 185_000 }))?.method, 'isrc');
  assert.ok(performance.now() - t0 < 5_000, 'index + 1000 lookups should take well under 5 s');
});
