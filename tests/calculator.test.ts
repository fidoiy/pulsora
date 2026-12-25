import { describe, expect, it } from 'vitest';
import { count, press, resultOf, written } from '../src/lib/calculator';

const typed = (keys: string, decimals = 2) => [...keys].reduce((text, key) => press(text, key === '<' ? 'back' : key, decimals), '');

describe('the calculator', () => {
  it('counts as on paper', () => {
    expect(['320000/4', '2+3*4', '10-2-3', '100/4/5', '0.1+0.2', '1.1*3'].map((text) => count(text, 2))).toEqual([80000, 14, 5, 5, 0.3, 3.3]);
  });
  it('rounds to the smallest unit of the currency', () => {
    expect([resultOf('100/3', 2), resultOf('100/3', 0), resultOf('1000000/8', 2)]).toEqual(['33.33', '33', '125,000']);
    expect([resultOf('200/3', 2), resultOf('200/3', 0)]).toEqual(['66.67', '67']);
  });
  it('has no answer for nothing, a division by zero, or less than nothing', () => {
    expect(['', '5/0', '3-5', '3-3'].map((text) => resultOf(text, 2))).toEqual(['', '', '', '']);
  });
  it('takes a percent of what stands before it', () => {
    expect(['200000+10%', '200000-25%', '100+100+10%', '200*10%', '100+50*10%', '100+10%*2'].map((text) => count(text, 2))).toEqual([220000, 150000, 220, 20, 105, 100.2]);
    expect([press('10', '%', 2), press('10%', '5', 2), press('10%', '+', 2), press('10+', '%', 2)]).toEqual(['10%', '10%', '10%+', '10+']);
  });
  it('writes three zeros at once and clears', () => {
    expect([press('320', '000', 2), press('', '000', 2), press('5+', '000', 2), press('1.', '000', 2), press('5+3', 'clear', 2)]).toEqual(['320000', '0', '5+0', '1.00', '']);
  });
  it('waits for the number after a sign', () => {
    expect(resultOf('320000/', 2)).toBe('320,000');
  });
  it('takes only keys that make sense', () => {
    expect([typed('+5'), typed('5+*3'), typed('007'), typed('1.2.345'), typed('.5'), typed('5.+1'), typed('12<+<3'), typed('1.5', 0)]).toEqual(['5', '5*3', '7', '1.23', '0.5', '5+1', '13', '15']);
  });
  it('is written with the signs of a book', () => {
    expect(written('320000/4+5000*2-1', 2)).toBe('320,000 ÷ 4 + 5,000 × 2 − 1');
    expect(written('200000+10%', 2)).toBe('200,000 + 10%');
  });
});
