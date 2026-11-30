import { describe, it, expect } from 'vitest';
import { commentStyleOf, maskComments } from './comment-mask.js';

describe('maskComments (#4546)', () => {
  it('blanks line and block comments and keeps columns, lines and strings', () => {
    const src = [
      "// createCipheriv('rc4') is detected elsewhere",
      "const h = createHash('sha1'); /* DESede */ const u = 'http://x//y';",
      '/* multi',
      '   line DES */ ok();',
    ].join('\n');
    const m = maskComments(src, 'c');
    expect(m.length).toBe(src.length);
    expect(m.split('\n').length).toBe(4);
    expect(m).not.toContain('rc4');
    expect(m).not.toContain('DESede');
    expect(m).not.toContain('line DES');
    expect(m).toContain("createHash('sha1')");
    expect(m).toContain("'http://x//y'");
    expect(m.split('\n')[3]!.indexOf('ok();')).toBe(src.split('\n')[3]!.indexOf('ok();'));
  });

  it('masks hash comments in YAML and Python but not a # inside a string', () => {
    const y = "key: 'a#b' # md5 here\nother: x";
    expect(maskComments(y, 'hash')).toBe("key: 'a#b'           \nother: x");
  });

  it('an unterminated quote ends at the line end', () => {
    const s = "const q = \"oops\n// rc4\nx";
    expect(maskComments(s, 'c')).not.toContain('rc4');
  });

  it('picks the style from the extension and leaves unknown files alone', () => {
    expect(commentStyleOf('a/b.ts')).toBe('c');
    expect(commentStyleOf('values.yaml')).toBe('hash');
    expect(commentStyleOf('README')).toBe('none');
    expect(maskComments('# x', 'none')).toBe('# x');
  });
});
