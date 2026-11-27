import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CURRENCIES,
  calculateOrderTotalsSar,
  calculateSavingsPercent,
  convertFromSar,
  formatMoney,
} from './pricing';

test('currency conversion converts SAR to USD and AED accurately', () => {
  assert.equal(convertFromSar(49, 'SAR', DEFAULT_CURRENCIES), 49);
  assert.equal(convertFromSar(49, 'USD', DEFAULT_CURRENCIES), 13.07);
  assert.equal(convertFromSar(49, 'AED', DEFAULT_CURRENCIES), 48);
});

test('formatMoney formats Arabic and USD currencies cleanly', () => {
  assert.equal(formatMoney(49, 'SAR', DEFAULT_CURRENCIES), '49 ر.س');
  assert.equal(formatMoney(49, 'USD', DEFAULT_CURRENCIES), '$13.07');
  assert.equal(formatMoney(49, 'AED', DEFAULT_CURRENCIES), '48 د.إ');
});

test('calculateSavingsPercent computes discount percentage safely', () => {
  assert.equal(calculateSavingsPercent(49, 85), 42);
  assert.equal(calculateSavingsPercent(49, null), 0);
  assert.equal(calculateSavingsPercent(85, 49), 0);
});

test('calculateOrderTotalsSar applies percentage and fixed coupons with floor at 0', () => {
  const noCoupon = calculateOrderTotalsSar([{ unitPriceSar: 49, quantity: 2 }]);
  assert.deepEqual(noCoupon, { subtotalSar: 98, discountSar: 0, totalSar: 98 });

  const pctCoupon = calculateOrderTotalsSar(
    [{ unitPriceSar: 49, quantity: 1 }],
    { discountType: 'percent', discountValue: 10 }
  );
  assert.deepEqual(pctCoupon, { subtotalSar: 49, discountSar: 4.9, totalSar: 44.1 });

  const fixedOverflow = calculateOrderTotalsSar(
    [{ unitPriceSar: 49, quantity: 1 }],
    { discountType: 'fixed_sar', discountValue: 100 }
  );
  assert.deepEqual(fixedOverflow, { subtotalSar: 49, discountSar: 49, totalSar: 0 });
});
