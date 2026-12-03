// Known-vector checks for the pure-TS MD5. Run with `npm test`.
import { md5 } from './md5';

let failures = 0;
function eq(actual: string, expected: string, label: string) {
  if (actual !== expected) {
    failures++;
    console.log(`  FAIL: ${label} (expected ${expected}, got ${actual})`);
  }
}

eq(md5(''), 'd41d8cd98f00b204e9800998ecf8427e', 'empty');
eq(md5('abc'), '900150983cd24fb0d6963f7d28e17f72', 'abc');
eq(md5('The quick brown fox jumps over the lazy dog'), '9e107d9d372bb6826bd81d3542a419d6', 'fox');
eq(md5('pässwörd'), '12841e4ba5e37d2fbfc78458c6714ade', 'non-ASCII (2-byte UTF-8)');
eq(md5('日本語🎵x'), '7b3f17e8b2651fef096cd42e109fdef6', 'CJK and emoji (3- and 4-byte UTF-8)');
eq(md5('a'.repeat(200)), '887f30b43b2867f4a9accceee7d16e6c', 'multi-block message');
eq(md5('a'.repeat(55)), 'ef1772b6dff9a122358552954ad0df65', '55 bytes (padding edge)');
eq(md5('a'.repeat(56)), '3b0c8ac703f828b04c6c197006d17218', '56 bytes (padding edge)');
eq(md5('a'.repeat(64)), '014842d480b571495a4a0363793f7367', '64 bytes (padding edge)');

console.log(failures ? `md5: ${failures} failed` : 'md5: all passed');
if (failures) throw new Error('md5 checks failed');
