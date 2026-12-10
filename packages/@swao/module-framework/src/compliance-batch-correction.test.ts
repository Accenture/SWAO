// #4660: a batch answer with a first JSON object, a line of prose and a second,
// corrected object (live run 2026-12-07, GDPR batch Art. 20 to 35) was rejected
// whole, so all 20 controls of the batch fell to llm_unavailable. The parser now
// takes the last top-level object that parses.
import { describe, it, expect } from 'vitest';
import { lastParsableTopLevelObject, parseBatchAnswer } from './compliance-evaluator.js';

const entry = (id: string, outcome: string, rationale = 'r'): Record<string, unknown> => ({
  id, outcome, rationale, signal_refs: [], remediation: '',
});
const obj = (ids: string[]): string => JSON.stringify({ controls: ids.map((id) => entry(id, 'UNKNOWN')) });

describe('Pass 11 batch answer with a self-correction (#4660)', () => {
  it('takes the corrected second object, not the partial first one', () => {
    const raw = `${obj(['A1', 'A2'])}\n\nWait, I must output the full set. Corrected complete output below.\n\n${obj(['A1', 'A2', 'A3', 'A4'])}`;
    const parsed = parseBatchAnswer(raw);
    expect(parsed).not.toBeNull();
    expect([...parsed!.keys()]).toEqual(['A1', 'A2', 'A3', 'A4']);
  });

  it('ignores braces and escaped quotes inside strings', () => {
    const tricky = JSON.stringify({ controls: [entry('B1', 'GAP', 'rule "{ open }" on port 22 \\ escaped }')] });
    const raw = `${obj(['B0'])} note: {not json} ${tricky}`;
    const parsed = parseBatchAnswer(raw);
    expect(parsed?.get('B1')?.outcome).toBe('GAP');
  });

  it('falls back to an earlier object when the last one is broken', () => {
    const raw = `${obj(['C1'])}\nsecond try: {"controls": [ {"id": "C2", }`;
    expect([...parseBatchAnswer(raw)!.keys()]).toEqual(['C1']);
  });

  it('a single valid object and plain prose behave as before', () => {
    expect([...parseBatchAnswer(`Here you go:\n${obj(['D1'])}`)!.keys()]).toEqual(['D1']);
    expect(parseBatchAnswer('I cannot answer that.')).toBeNull();
    expect(lastParsableTopLevelObject('no braces at all')).toBeNull();
  });
});
