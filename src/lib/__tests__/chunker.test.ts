import { describe, expect, it } from 'vitest';
import { chunkDocument } from '@/lib/chunker';
import type { ParsedBlock } from '@/types';

function block(
  text: string,
  headingPath: string[] = [],
  kind: ParsedBlock['kind'] = 'text',
  page: number | null = null,
): ParsedBlock {
  return {
    text,
    headingPath,
    kind,
    page,
    charStart: 0,
    charEnd: text.length,
  };
}

describe('chunkDocument', () => {
  it('keeps long prose near the target size while preserving heading metadata', () => {
    const sentence = '系统会在首次启动时检查运行环境，并记录当前版本与配置摘要。';
    const text = sentence.repeat(56);
    const chunks = chunkDocument([block(text, ['产品手册', '安装'])]);

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => chunk.headingPath.join('/') === '产品手册/安装')).toBe(
      true,
    );
    expect(chunks.every((chunk) => chunk.text.length <= 600)).toBe(true);
    expect(chunks.some((chunk) => chunk.text.length >= 300)).toBe(true);
  });

  it('keeps tables as their own searchable chunks', () => {
    const chunks = chunkDocument([
      block('这是表格前的一段说明文字。', ['价格表']),
      block('| 型号 | 价格 |\n| --- | --- |\n| A1 | 399 |', ['价格表'], 'table'),
      block('表格后的补充说明。', ['价格表']),
    ]);

    expect(chunks).toHaveLength(3);
    const table = chunks.find((chunk) => chunk.kind === 'table');
    expect(table?.text).toContain('下表为「价格表」中的数据');
    expect(table?.text).toContain('| A1 | 399 |');
  });

  it('does not merge content across page boundaries', () => {
    const chunks = chunkDocument([
      block('第一页的内容。', [], 'text', 1),
      block('第二页的内容。', [], 'text', 2),
    ]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].page).toBe(1);
    expect(chunks[1].page).toBe(2);
  });

  it('merges very short prose with the previous adjacent chunk', () => {
    const chunks = chunkDocument([
      block('这是一段足够长的说明，'.repeat(8), ['说明']),
      block('短句。', ['说明']),
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toContain('短句');
  });
});
