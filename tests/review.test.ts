import { describe, expect, it } from 'vitest';
import { extractReviewUrl, parseReview, wantsReview } from '../src/lib/review';

describe('parseReview', () => {
  it('parses a clean verdict object', () => {
    const v = parseReview('{"score_total": 82, "blockers": ["contrast"], "fixes": ["bump to 4.5:1"], "verdict": "fix"}');
    expect(v.score_total).toBe(82);
    expect(v.verdict).toBe('fix');
    expect(v.fixes).toEqual(['bump to 4.5:1']);
  });

  it('unwraps a fenced JSON block', () => {
    const v = parseReview('Here you go:\n```json\n{"score_total":95,"blockers":[],"fixes":[],"verdict":"pass"}\n```');
    expect(v.verdict).toBe('pass');
  });

  it('rejects non-JSON', () => {
    expect(() => parseReview('Looks good to me!')).toThrow(/not JSON/);
  });

  it('rejects JSON that is not an object', () => {
    expect(() => parseReview('[1,2,3]')).toThrow(/not a JSON object/);
  });

  it('rejects an unknown verdict', () => {
    expect(() => parseReview('{"score_total":10,"verdict":"maybe"}')).toThrow(/verdict/);
  });

  it('rejects a non-numeric score', () => {
    expect(() => parseReview('{"score_total":"high","verdict":"pass"}')).toThrow(/score_total/);
  });
});

describe('wantsReview', () => {
  it('opts in only on the explicit marker', () => {
    expect(wantsReview('review:url')).toBe(true);
    expect(wantsReview('Return REVIEW:URL when done')).toBe(true);
    expect(wantsReview('plain text')).toBe(false);
    expect(wantsReview(null)).toBe(false);
    expect(wantsReview(undefined)).toBe(false);
  });
});

describe('extractReviewUrl', () => {
  it('pulls the first http(s) URL out of model prose', () => {
    expect(extractReviewUrl('Built it: https://example.com/page')).toBe('https://example.com/page');
  });

  it('strips trailing sentence punctuation', () => {
    expect(extractReviewUrl('See https://example.com/a.')).toBe('https://example.com/a');
  });

  it('ignores a bare domain with no scheme', () => {
    expect(extractReviewUrl('example.com')).toBeNull();
  });

  it('returns null when there is no URL', () => {
    expect(extractReviewUrl('OK')).toBeNull();
  });
});
