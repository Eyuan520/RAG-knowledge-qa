const UNITS: Record<string, { family: string; factor: number }> = {
  mm: { family: 'length', factor: 0.001 },
  cm: { family: 'length', factor: 0.01 },
  m: { family: 'length', factor: 1 },
  km: { family: 'length', factor: 1000 },
  in: { family: 'length', factor: 0.0254 },
  ft: { family: 'length', factor: 0.3048 },
  mi: { family: 'length', factor: 1609.344 },
  g: { family: 'mass', factor: 0.001 },
  kg: { family: 'mass', factor: 1 },
  t: { family: 'mass', factor: 1000 },
  oz: { family: 'mass', factor: 0.028349523125 },
  lb: { family: 'mass', factor: 0.45359237 },
  b: { family: 'data', factor: 1 },
  kb: { family: 'data', factor: 1024 },
  mb: { family: 'data', factor: 1024 ** 2 },
  gb: { family: 'data', factor: 1024 ** 3 },
  tb: { family: 'data', factor: 1024 ** 4 },
  j: { family: 'energy', factor: 1 },
  kj: { family: 'energy', factor: 1000 },
  mj: { family: 'energy', factor: 1_000_000 },
  wh: { family: 'energy', factor: 3600 },
  kwh: { family: 'energy', factor: 3_600_000 },
  w: { family: 'power', factor: 1 },
  kw: { family: 'power', factor: 1000 },
  mw: { family: 'power', factor: 1_000_000 },
  s: { family: 'time', factor: 1 },
  min: { family: 'time', factor: 60 },
  h: { family: 'time', factor: 3600 },
  day: { family: 'time', factor: 86400 },
  c: { family: 'temperature', factor: 1 },
  f: { family: 'temperature', factor: 1 },
  k: { family: 'temperature', factor: 1 },
};

type Token = number | '+' | '-' | '*' | '/' | '^' | '(' | ')';

function tokenize(expression: string): Token[] {
  const normalized = expression.replace(/\s+/g, '');
  const raw = normalized.match(/\d+(?:\.\d+)?|[()+\-*/^]/g) ?? [];
  if (raw.join('') !== normalized) throw new Error('表达式包含不支持的字符');
  return raw.map((token) => {
    if (/^\d/.test(token)) return Number(token);
    return token as Token;
  });
}

function evaluate(expression: string): number {
  const tokens = tokenize(expression);
  let index = 0;

  const peek = () => tokens[index];
  const consume = () => tokens[index++];

  const parsePrimary = (): number => {
    const token = consume();
    if (typeof token === 'number') return token;
    if (token === '(') {
      const value = parseExpression();
      if (consume() !== ')') throw new Error('括号不匹配');
      return value;
    }
    throw new Error('表达式格式不正确');
  };

  const parseUnary = (): number => {
    const token = peek();
    if (token === '-') {
      consume();
      return -parseUnary();
    }
    if (token === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      return base ** parseUnary();
    }
    return base;
  };

  const parseTerm = (): number => {
    let value = parsePower();
    while (peek() === '*' || peek() === '/') {
      const operator = consume();
      const right = parsePower();
      if (operator === '/' && right === 0) throw new Error('不能除以 0');
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const operator = consume();
      const right = parseTerm();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };

  const result = parseExpression();
  if (index !== tokens.length) throw new Error('表达式格式不正确');
  if (!Number.isFinite(result)) throw new Error('结果不是有效数字');
  return result;
}

function convertTemperature(value: number, from: string, to: string) {
  const celsius =
    from === 'c' ? value : from === 'f' ? ((value - 32) * 5) / 9 : value - 273.15;
  if (to === 'c') return celsius;
  if (to === 'f') return (celsius * 9) / 5 + 32;
  return celsius + 273.15;
}

function formatNumber(value: number) {
  if (Math.abs(value) >= 1e12 || (Math.abs(value) > 0 && Math.abs(value) < 1e-6)) {
    return value.toExponential(6);
  }
  return Number(value.toFixed(8)).toLocaleString('zh-CN', {
    maximumFractionDigits: 8,
  });
}

export function calculate(input: string) {
  const expression = input.trim();
  const conversion = expression.match(
    /^([+-]?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:to|转)\s+([a-zA-Z]+)$/,
  );
  if (conversion) {
    const value = Number(conversion[1]);
    const from = conversion[2].toLowerCase();
    const to = conversion[3].toLowerCase();
    const source = UNITS[from];
    const target = UNITS[to];
    if (!source || !target || source.family !== target.family) {
      throw new Error('不支持该单位换算');
    }
    const result =
      source.family === 'temperature'
        ? convertTemperature(value, from, to)
        : (value * source.factor) / target.factor;
    return {
      result,
      formatted: `${formatNumber(result)} ${conversion[3]}`,
      explanation: `${conversion[1]} ${conversion[2]} = ${formatNumber(result)} ${conversion[3]}`,
    };
  }

  const result = evaluate(expression);
  return {
    result,
    formatted: formatNumber(result),
    explanation: `${expression} = ${formatNumber(result)}`,
  };
}
