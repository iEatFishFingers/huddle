import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeArtist, normalizeText, splitArtists, titleKey } from '../src/normalize';

test('normalizeText strips accents and folds special letters', () => {
  assert.equal(normalizeText('Beyoncé'), 'beyonce');
  assert.equal(normalizeText('Sigur Rós'), 'sigur ros');
  assert.equal(normalizeText('Motörhead'), 'motorhead');
  assert.equal(normalizeText('Mø'), 'mo');
  assert.equal(normalizeText('Æon Straße'), 'aeon strasse');
  assert.equal(normalizeText('Łódź'), 'lodz');
  assert.equal(normalizeText('Björk'), 'bjork');
});

test('normalizeText handles case, punctuation and apostrophes', () => {
  assert.equal(normalizeText("Don't Stop Me Now"), normalizeText('Dont Stop Me Now'));
  assert.equal(normalizeText('Don’t Stop'), 'dont stop');
  assert.equal(normalizeText('  Hip-Hop   Hooray  '), 'hip hop hooray');
  assert.equal(normalizeText('Mr. Brightside'), 'mr brightside');
  assert.equal(normalizeText('AC/DC'), 'ac dc');
  // Punctuation becomes a space on both sides, so Spotify's "P!nk" and a library "Pink" do not match, but "P!nk" and "P!NK" do.
  assert.equal(normalizeText('P!nk'), 'p nk');
  assert.equal(normalizeText('P!nk'), normalizeText('P!NK'));
});

test('normalizeText turns & and " + " into "and"', () => {
  assert.equal(normalizeText('Simon & Garfunkel'), 'simon and garfunkel');
  assert.equal(normalizeText('Simon&Garfunkel'), 'simon and garfunkel');
  assert.equal(normalizeText('Florence + the Machine'), 'florence and the machine');
});

test('normalizeText keeps non-latin scripts and handles empties', () => {
  assert.equal(normalizeText('東京事変'), '東京事変');
  assert.equal(normalizeText('Кино'), 'кино');
  assert.equal(normalizeText(''), '');
  assert.equal(normalizeText('!!!'), '');
});

test('normalizeArtist drops a leading "The" only', () => {
  assert.equal(normalizeArtist('The Beatles'), normalizeArtist('Beatles'));
  assert.equal(normalizeArtist('The Beatles'), 'beatles');
  assert.equal(normalizeArtist('Florence and the Machine'), 'florence and the machine');
  assert.equal(normalizeArtist('Theory of a Deadman'), 'theory of a deadman');
});

test('splitArtists splits on feat/ft/featuring/with/comma/semicolon/x/slash', () => {
  assert.deepEqual(splitArtists('A feat. B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A ft. B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A Ft B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A featuring B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A with B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A, B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A; B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A x B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A / B'), ['a', 'b']);
  assert.deepEqual(splitArtists('A (feat. B)'), ['a', 'b']);
  assert.deepEqual(splitArtists('A, B & C'), ['a', 'b and c']);
});

test('splitArtists does not split names containing &, and, +, or an unspaced slash', () => {
  assert.deepEqual(splitArtists('Simon & Garfunkel'), ['simon and garfunkel']);
  assert.deepEqual(splitArtists('Florence + the Machine'), ['florence and the machine']);
  assert.deepEqual(splitArtists('Hall and Oates'), ['hall and oates']);
  assert.deepEqual(splitArtists('AC/DC'), ['ac dc']);
  assert.deepEqual(splitArtists('Xavier Rudd'), ['xavier rudd']);
  assert.deepEqual(splitArtists('Without Me'), ['without me']);
});

test('titleKey leaves plain titles alone and keeps "The" in titles', () => {
  assert.deepEqual(titleKey('Yellow'), { key: 'yellow', variants: [] });
  assert.notEqual(titleKey('The Scientist').key, titleKey('Scientist').key);
  assert.equal(titleKey("Don't Stop Me Now").key, titleKey('Dont Stop Me Now').key);
  assert.equal(titleKey('Hey Jude - Live and Let Die').key.startsWith('hey jude'), true);
});

test('titleKey drops featured artists', () => {
  for (const t of ['Song (feat. X)', 'Song [feat. X]', 'Song - feat. X', 'Song (with X)', 'Song (ft. X)', 'Song feat. X', 'Song (Featuring X & Y)']) {
    assert.deepEqual(titleKey(t), { key: 'song', variants: [] }, t);
  }
});

test('titleKey drops remaster, edit, version and packaging suffixes', () => {
  const noise = [
    'Song - Remastered',
    'Song - Remastered 2011',
    'Song - 2011 Remaster',
    'Song (Remastered 2009)',
    'Song (2015 Remaster)',
    'Song - Digitally Remastered',
    'Song - Single Version',
    'Song (Radio Edit)',
    'Song - Radio Edit',
    'Song (Album Version)',
    'Song - Mono',
    'Song (Stereo Mix)',
    'Song (Deluxe Edition)',
    'Song (Bonus Track)',
    'Song (Explicit)',
    'Song (Clean)',
    'Song - 2011 Remaster (Explicit)',
    'Song (feat. X) - Remastered 2011',
    'Song (20th Anniversary Edition)',
  ];
  for (const t of noise) assert.deepEqual(titleKey(t), { key: 'song', variants: [] }, t);
});

test('titleKey keeps variants apart as sorted unique tags', () => {
  assert.deepEqual(titleKey('Song - Live at Wembley'), { key: 'song', variants: ['live'] });
  assert.deepEqual(titleKey('Song (Live)').variants, ['live']);
  assert.deepEqual(titleKey('Song (Acoustic Version)').variants, ['acoustic']);
  assert.deepEqual(titleKey('Song - Bob Remix').variants, ['remix']);
  assert.deepEqual(titleKey('Song (Alice Remix)').variants, ['remix']);
  assert.deepEqual(titleKey('Song (Remix)').variants, ['remix']);
  assert.deepEqual(titleKey('Song (Instrumental)').variants, ['instrumental']);
  assert.deepEqual(titleKey('Song - Demo').variants, ['demo']);
  assert.deepEqual(titleKey('Song (Karaoke Version)').variants, ['karaoke']);
  assert.deepEqual(titleKey('Song (A Cappella)').variants, ['a cappella']);
  assert.deepEqual(titleKey('Song (Acapella)').variants, ['a cappella']);
  assert.deepEqual(titleKey('Song (Unplugged)').variants, ['unplugged']);
  assert.deepEqual(titleKey('Song (Reprise)').variants, ['reprise']);
  assert.deepEqual(titleKey('Song (Extended Mix)').variants, ['extended']);
  assert.deepEqual(titleKey('Song - Extended Version').variants, ['extended']);
  assert.deepEqual(titleKey('Song (Club Mix)').variants, ['club']);
  assert.deepEqual(titleKey('Song (Orchestral Version)').variants, ['orchestral']);
  assert.deepEqual(titleKey('Song (Piano Version)').variants, ['piano']);
  assert.deepEqual(titleKey('Song (Slowed)').variants, ['slowed']);
  assert.deepEqual(titleKey('Song (Sped Up)').variants, ['sped up']);
  assert.deepEqual(titleKey('Song (Cover)').variants, ['cover']);
});

test('titleKey combines noise and variants, and sorts them', () => {
  assert.deepEqual(titleKey('Song - Live (Remastered 2011)'), { key: 'song', variants: ['live'] });
  assert.deepEqual(titleKey('Song (Live) (Acoustic)').variants, ['acoustic', 'live']);
  assert.deepEqual(titleKey('Song (Acoustic) (Live)').variants, ['acoustic', 'live']);
  assert.deepEqual(titleKey('Song (Live) - Live').variants, ['live']);
  assert.deepEqual(titleKey('Song - Live (feat. X)'), { key: 'song', variants: ['live'] });
});

test('titleKey keeps unknown parentheticals in the key', () => {
  assert.equal(titleKey("Love Story (Taylor's Version)").key, 'love story taylors version');
  assert.notEqual(titleKey("Love Story (Taylor's Version)").key, titleKey('Love Story').key);
  assert.equal(titleKey('Song (Part 2)').key, 'song part 2');
});

test('titleKey does not treat variant words inside the base title as variants', () => {
  assert.deepEqual(titleKey('Live Forever'), { key: 'live forever', variants: [] });
  assert.deepEqual(titleKey('Demolition Man').variants, []);
  assert.deepEqual(titleKey('Dance with Somebody').key, 'dance with somebody');
});

test('titleKey never returns an empty key for a title made only of noise', () => {
  assert.equal(titleKey('(Remastered)').key, 'remastered');
  assert.equal(titleKey('').key, '');
});
