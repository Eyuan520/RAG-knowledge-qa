import { Fragment, type ReactNode } from 'react';
import { queryTerms } from '@/lib/tokenize';

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightText(text: string, query: string): ReactNode {
  const terms = Array.from(new Set(queryTerms(query)))
    .filter((term) => term.length > 0)
    .sort((a, b) => b.length - a.length)
    .slice(0, 64);
  if (!terms.length) return text;

  const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'giu');
  const parts = text.split(pattern);
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark key={`${part}-${index}`}>{part}</mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
