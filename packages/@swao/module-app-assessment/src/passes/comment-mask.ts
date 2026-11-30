// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  Application assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

// #4546: a comment is no evidence of a cryptographic primitive or a network call.
// maskComments() blanks comments with spaces and keeps every other character, every
// line break and every column, so line numbers and match positions stay valid and
// string literals (`createHash('sha1')`, a URL in a string) are still matched.
// String state ends at the line end for '...' and "..." (an unterminated quote cannot
// swallow the rest of the file); template literals may span lines.

export type CommentStyle = 'c' | 'hash' | 'none';

const C_EXT = new Set(['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'java', 'kt', 'kts', 'scala', 'groovy', 'go', 'cs', 'c', 'h', 'cpp', 'cc', 'hpp', 'rs', 'swift', 'dart']);
const HASH_EXT = new Set(['py', 'rb', 'sh', 'bash', 'zsh', 'ps1', 'yaml', 'yml', 'toml', 'r', 'pl', 'tf', 'properties', 'conf', 'cfg', 'ini']);

/** Comment style of a file from its extension; `none` when unknown (nothing is masked). */
export function commentStyleOf(path: string): CommentStyle {
  const dot = path.lastIndexOf('.');
  const ext = dot >= 0 ? path.slice(dot + 1).toLowerCase() : '';
  if (C_EXT.has(ext)) return 'c';
  if (HASH_EXT.has(ext)) return 'hash';
  if (ext === 'php') return 'c';
  return 'none';
}

/** Content with comments replaced by spaces (same length, same line breaks). */
export function maskComments(content: string, style: CommentStyle): string {
  if (style === 'none') return content;
  const out = content.split('');
  const n = content.length;
  let i = 0;
  let quote: string | null = null;
  const blank = (from: number, to: number): void => { for (let k = from; k < to; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' '; };
  while (i < n) {
    const ch = content[i] as string;
    if (quote) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === quote || (ch === '\n' && quote !== '`')) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || (ch === '`' && style === 'c')) { quote = ch; i++; continue; }
    if (style === 'c' && ch === '/' && content[i + 1] === '/') {
      const end = content.indexOf('\n', i);
      const stop = end < 0 ? n : end;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (style === 'c' && ch === '/' && content[i + 1] === '*') {
      const end = content.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (style === 'hash' && ch === '#') {
      const end = content.indexOf('\n', i);
      const stop = end < 0 ? n : end;
      blank(i, stop);
      i = stop;
      continue;
    }
    i++;
  }
  return out.join('');
}
