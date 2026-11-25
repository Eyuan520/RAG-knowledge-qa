import { describe, expect, it } from 'vitest';
import { queryTerms, tokenize } from '@/lib/tokenize';

describe('tokenize', () => {
  it('creates Chinese bigrams without a dictionary', () => {
    expect(tokenize('安装环境')).toEqual(['安装', '装环', '环境']);
  });

  it('keeps model numbers and English terms', () => {
    expect(tokenize('A1-2025 的功耗')).toContain('a1-2025');
    expect(tokenize('A1-2025 的功耗')).toContain('功耗');
  });

  it('deduplicates query terms', () => {
    const terms = queryTerms('环境 环境 温度');
    expect(terms.filter((term) => term === '环境')).toHaveLength(1);
  });
});
