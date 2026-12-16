import { describe, expect, it } from 'vitest';

import { storedMobileInput, toMobileInput } from '../utils/mobileInput';

describe('toMobileInput', () => {
  it.each([
    ['7657575777', '7657575777'],
    ['76575757771', '7657575777'],
    ['+91 76575 75777', '7657575777'],
    ['917657575777', '7657575777'],
    ['07657575777', '7657575777'],
    ['9150955655', '9150955655'],
    ['76a5-7 5', '76575'],
    ['', ''],
  ])('turns %j into %j', (input, expected) => {
    expect(toMobileInput(input)).toBe(expected);
  });
});

describe('storedMobileInput', () => {
  it.each([
    ['+91 63821 23756', '6382123756'],
    ['63821 23757', '6382123757'],
    ['99999999999', '99999999999'],
    ['+65 9123 4567', '+65 9123 4567'],
    [null, ''],
    [undefined, ''],
  ])('shows %j as %j', (input, expected) => {
    expect(storedMobileInput(input)).toBe(expected);
  });
});
