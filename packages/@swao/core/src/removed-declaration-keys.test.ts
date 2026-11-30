// #4568: assessment.egress.declared (#4559) and assessment.vendor_sdk.declared (#4563)
// were removed in favour of source evidence. A file that still carries them stays
// valid; `swao assess` prints one warning per key and ignores it.
import { describe, it, expect } from 'vitest';
import { SwaoYmlSchema, removedAssessmentKeyWarnings } from './swao-yml.js';

const base = { wsp_version: '0.9', app_id: 'demo', app_name: 'Demo' };
const legacy = {
  egress: { declared: [{ host: 'api.anthropic.com', status: 'optional', reason: 'LLM provider chosen by the operator' }] },
  vendor_sdk: { declared: [{ package: '@aws-sdk/client-bedrock-runtime', status: 'optional', reason: 'Bedrock LLM provider, selected by the operator' }] },
};

describe('#4568 removed declaration keys', () => {
  it('a .swao.yml with both removed keys still validates', () => {
    expect(SwaoYmlSchema.safeParse({ ...base, assessment: legacy }).success).toBe(true);
  });

  it('a malformed removed entry no longer fails validation (the key is ignored)', () => {
    const r = SwaoYmlSchema.safeParse({ ...base, assessment: { egress: { declared: [{ host: 'https://x.example:443/p' }] } } });
    expect(r.success).toBe(true);
  });

  it('one warning per removed key, naming the key and #4568', () => {
    const w = removedAssessmentKeyWarnings(legacy);
    expect(w).toHaveLength(2);
    expect(w[0]).toContain('assessment.egress.declared');
    expect(w[1]).toContain('assessment.vendor_sdk.declared');
    for (const line of w) {
      expect(line).toContain('removed in favour of source evidence (#4568)');
      expect(line).toContain('ignored');
    }
  });

  it('no warning without the keys, for an empty block, or for a non-object', () => {
    expect(removedAssessmentKeyWarnings({ test_code: { mode: 'tag' } })).toEqual([]);
    expect(removedAssessmentKeyWarnings({ egress: {} })).toEqual([]);
    expect(removedAssessmentKeyWarnings(undefined)).toEqual([]);
    expect(removedAssessmentKeyWarnings(['egress'])).toEqual([]);
  });
});
