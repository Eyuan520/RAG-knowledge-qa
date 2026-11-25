import { useMemo } from 'react';
import MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';

const markdown = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
  typographer: false,
});

markdown.inline.ruler.before('link', 'citation_ref', (state: any, silent: boolean) => {
  const rest = state.src.slice(state.pos);
  const match = rest.match(/^\[(\d{1,2})\](?!\()/);
  if (!match) return false;
  if (!silent) {
    const token = state.push('citation_ref', '', 0);
    token.content = match[1];
    token.meta = { ref: Number(match[1]) };
  }
  state.pos += match[0].length;
  return true;
});

markdown.renderer.rules.citation_ref = (tokens, index) => {
  const value = markdown.utils.escapeHtml(tokens[index].content);
  return `<button type="button" class="citation-ref" data-citation="${value}" aria-label="查看引用 ${value}">${value}</button>`;
};

const defaultLinkOpen =
  markdown.renderer.rules.link_open ??
  ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options));

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index].attrSet('target', '_blank');
  tokens[index].attrSet('rel', 'noreferrer noopener');
  return defaultLinkOpen(tokens, index, options, env, self);
};

interface MarkdownProps {
  content: string;
  className?: string;
}

export function Markdown({ content, className }: MarkdownProps) {
  const html = useMemo(() => {
    const rendered = markdown.render(content);
    return DOMPurify.sanitize(rendered, {
      ADD_ATTR: ['data-citation', 'target', 'rel'],
      FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea'],
      FORBID_ATTR: ['style', 'onerror', 'onload'],
    });
  }, [content]);

  return (
    <div
      className={`markdown${className ? ` ${className}` : ''}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
