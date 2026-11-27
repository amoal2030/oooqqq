import type { CurrencyCode, CurrencyConfig } from '../types/store';

export const DEFAULT_CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  SAR: {
    code: 'SAR',
    symbol: 'ر.س',
    labelAr: 'ريال سعودي',
    rateFromSar: 1,
    decimals: 0,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    labelAr: 'دولار أمريكي',
    rateFromSar: 0.2667,
    decimals: 2,
  },
  AED: {
    code: 'AED',
    symbol: 'د.إ',
    labelAr: 'درهم إماراتي',
    rateFromSar: 0.98,
    decimals: 0,
  },
};

export function convertFromSar(
  amountSar: number,
  currency: CurrencyCode,
  currencies: Record<CurrencyCode, CurrencyConfig> = DEFAULT_CURRENCIES
): number {
  const cfg = currencies[currency] ?? DEFAULT_CURRENCIES.SAR;
  const converted = amountSar * cfg.rateFromSar;
  const factor = Math.pow(10, cfg.decimals);
  return Math.round(converted * factor) / factor;
}

export function formatMoney(
  amountSar: number,
  currency: CurrencyCode,
  currencies: Record<CurrencyCode, CurrencyConfig> = DEFAULT_CURRENCIES
): string {
  const cfg = currencies[currency] ?? DEFAULT_CURRENCIES.SAR;
  const converted = convertFromSar(amountSar, currency, currencies);
  const formattedNumber = converted.toLocaleString('en-US', {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  });

  if (currency === 'USD') {
    return `$${formattedNumber}`;
  }
  return `${formattedNumber} ${cfg.symbol}`;
}

export function calculateSavingsPercent(
  priceSar: number,
  compareAtPriceSar: number | null | undefined
): number {
  if (!compareAtPriceSar || compareAtPriceSar <= priceSar || compareAtPriceSar <= 0) {
    return 0;
  }
  return Math.round(((compareAtPriceSar - priceSar) / compareAtPriceSar) * 100);
}

export interface PricedLineInput {
  unitPriceSar: number;
  quantity: number;
}

export interface CouponInput {
  discountType: 'percent' | 'fixed_sar';
  discountValue: number;
}

export interface OrderPricingSummary {
  subtotalSar: number;
  discountSar: number;
  totalSar: number;
}

export function calculateOrderTotalsSar(
  items: PricedLineInput[],
  coupon?: CouponInput | null
): OrderPricingSummary {
  const subtotalSar = items.reduce((sum, item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const unit = Math.max(0, item.unitPriceSar);
    return sum + unit * qty;
  }, 0);

  let discountSar = 0;
  if (coupon && subtotalSar > 0) {
    if (coupon.discountType === 'percent') {
      const pct = Math.min(100, Math.max(0, coupon.discountValue));
      discountSar = Math.round(((subtotalSar * pct) / 100) * 100) / 100;
    } else if (coupon.discountType === 'fixed_sar') {
      discountSar = Math.min(subtotalSar, Math.max(0, coupon.discountValue));
    }
  }

  const totalSar = Math.max(0, Math.round((subtotalSar - discountSar) * 100) / 100);
  return {
    subtotalSar: Math.round(subtotalSar * 100) / 100,
    discountSar: Math.round(discountSar * 100) / 100,
    totalSar,
  };
}
