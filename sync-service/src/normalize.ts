// Text normalisation shared by the matcher and the CSV importer. Pure functions, no I/O.
//
// Philosophy: two spellings must produce the same key only when they certainly name the same thing. Punctuation is
// folded identically on both sides, so "P!nk" becomes "p nk" for Spotify and the library alike and still matches.

/** Letters NFKD does not decompose. */
const FOLD: Record<string, string> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/**
 * Lower-case, strip accents ("Beyoncé" -> "beyonce", "Mø" -> "mo"), "&" and " + " -> "and", drop apostrophes
 * ("don't" -> "dont"), turn every other non-letter/digit into a space, collapse whitespace. Keeps all scripts (CJK, Cyrillic).
 * Does NOT drop "the": that is artist-only, see normalizeArtist.
 */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[øæœßłđðþı]/g, (c) => FOLD[c] ?? c)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/&|\s\+\s/g, ' and ')
    .replace(/['’‘`´ʼ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** normalizeText plus a leading "the " dropped ("The Beatles" == "Beatles"). Titles keep "The" ("The Scientist" != "Scientist"). */
export function normalizeArtist(s: string): string {
  const n = normalizeText(s);
  return n.startsWith('the ') ? n.slice(4) : n;
}

/** Separators between credited artists. "&", "and" and "+" are deliberately absent: they are usually inside one name. */
const ARTIST_SEPARATORS = /\s*[(\[]\s*(?:feat|ft|featuring|with)\b\.?\s+|\s+(?:feat|ft|featuring|with|x)\b\.?\s+|\s*[,;]\s*|\s+\/\s+/i;

/**
 * Splits a display string ("A feat. B", "A ft. B", "A featuring B", "A with B", "A, B", "A; B", "A x B", "A / B") into
 * normalised artist names. "AC/DC" (no spaces around the slash) is not split. The whole string is not included; callers
 * compare against both the whole and the parts.
 */
export function splitArtists(s: string): string[] {
  return s
    .split(ARTIST_SEPARATORS)
    .map(normalizeArtist)
    .filter((p) => p !== '');
}

/** Segment text (already normalised) that marks a different recording. First match wins per variant name. */
const VARIANTS: [name: string, re: RegExp][] = [
  ['live', /\blive\b/],
  ['acoustic', /\bacoustic\b/],
  ['unplugged', /\bunplugged\b/],
  ['remix', /\b(?:remix|remixed|rmx|rework|reworked|bootleg|mashup)\b/],
  ['instrumental', /\binstrumental\b/],
  ['demo', /\bdemo\b/],
  ['karaoke', /\bkaraoke\b/],
  ['a cappella', /\b(?:a cappella|acappella|acapella)\b/],
  ['reprise', /\breprise\b/],
  ['extended', /\bextended\b/],
  ['club', /\bclub\b/],
  ['dub', /\bdub\b/],
  ['orchestral', /\borchestral\b/],
  ['piano', /\bpiano\b/],
  ['slowed', /\bslowed\b/],
  ['sped up', /\b(?:sped up|speed up|nightcore)\b/],
  ['reverb', /\breverb\b/],
  ['lofi', /\blo ?fi\b/],
  ['cover', /\b(?:cover|tribute)\b/],
  ['session', /\bsession\b/],
];

/** Segments that are packaging, not a different recording. Mono/stereo mixes count as the same song. */
const NOISE =
  /^(?:(?:feat|ft|featuring|with)\b.*|.*\bremaster(?:ed)?\b.*|(?:single|album|radio|lp|original|mono|stereo|clean|explicit|edited|main)(?: (?:version|edit|mix|mono|stereo))*|(?:deluxe|expanded|special|digital|bonus)(?: (?:edition|version|track))*|.*\banniversary(?: (?:edition|version))?)$/;

/**
 * Splits a title into a comparison key and the variant tags that make it a different recording.
 *
 * Each "(...)", "[...]" and " - ..." segment is classified:
 *  - mentions a variant word (live, acoustic, remix, ...): adds the tag and is dropped. The remixer's name and the
 *    venue are dropped with it, so "Song - Bob Remix" and "Song (Alice Remix)" are both variants ['remix'].
 *  - packaging (feat. X, remaster, radio edit, single/album version, deluxe, bonus track, explicit, clean, mono/stereo):
 *    dropped. "feat. X" without brackets at the end of the title is dropped too.
 *  - anything else ("Taylor's Version", "Part 2", "From the Film") stays in the key: unknown means different.
 *
 * `key` is normalised (so "The" is kept); `variants` is sorted and unique so it compares as a set.
 */
export function titleKey(title: string): { key: string; variants: string[] } {
  const segments: string[] = [];
  const rest = title.replace(/[(\[]([^()\[\]]*)[)\]]/g, (_, inner: string) => {
    segments.push(inner);
    return ' ';
  });
  const [base = '', ...dashed] = rest.split(/\s+[-–—]\s+/);
  segments.push(...dashed);

  const variants = new Set<string>();
  const kept = [base.replace(/\s+(?:feat|ft|featuring)\b\.?\s.*$/i, '')];
  for (const raw of segments) {
    const seg = normalizeText(raw);
    if (seg === '') continue;
    const found = VARIANTS.filter(([, re]) => re.test(seg));
    if (found.length > 0) found.forEach(([name]) => variants.add(name));
    else if (!NOISE.test(seg)) kept.push(seg);
  }
  // A title that is nothing but noise ("(Remastered)") keeps its own text rather than an empty key.
  const key = normalizeText(kept.join(' ')) || normalizeText(title);
  return { key, variants: [...variants].sort() };
}
