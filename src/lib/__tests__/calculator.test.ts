import { describe, expect, it } from 'vitest';
import { calculate } from '@/lib/calculator';

describe('calculate', () => {
  it('evaluates arithmetic with precedence and parentheses', () => {
    expect(calculate('12.5 * 8 + 3.2').result).toBeCloseTo(103.2);
    expect(calculate('(12 + 8) / 4').result).toBe(5);
    expect(calculate('2 ^ 3 + 1').result).toBe(9);
    expect(calculate('-4 + 10').result).toBe(6);
  });

  it('converts compatible units', () => {
    expect(calculate('1 km to m').result).toBe(1000);
    expect(calculate('1 kwh to mj').result).toBeCloseTo(3.6);
    expect(calculate('32 f to c').result).toBeCloseTo(0);
  });

  it('rejects invalid expressions and incompatible units', () => {
    expect(() => calculate('1 / 0')).toThrow('不能除以 0');
    expect(() => calculate('2 +')).toThrow();
    expect(() => calculate('1 kg to km')).toThrow('不支持该单位换算');
  });
});
