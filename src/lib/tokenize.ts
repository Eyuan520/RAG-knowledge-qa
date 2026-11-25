const TOKEN_REGEX = /[\p{Script=Han}]+|[a-z0-9]+(?:[._-][a-z0-9]+)*/giu;

export function tokenize(text: string): string[] {
  const normalized = text.toLowerCase().normalize('NFKC');
  const blocks = normalized.match(TOKEN_REGEX) ?? [];
  const tokens: string[] = [];

  for (const block of blocks) {
    if (/[\p{Script=Han}]/u.test(block)) {
      if (block.length === 1) {
        tokens.push(block);
      } else {
        for (let index = 0; index < block.length - 1; index += 1) {
          tokens.push(block.slice(index, index + 2));
        }
      }
    } else {
      tokens.push(block);
    }
  }

  return tokens;
}

export function queryTerms(query: string): string[] {
  return Array.from(new Set(tokenize(query))).filter((term) => term.length > 0);
}
