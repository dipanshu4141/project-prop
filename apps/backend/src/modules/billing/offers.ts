// Add one entry per offer. envVar holds the Razorpay offer_id.
export const OFFERS = {
  EARLY_PARTNER: {
    label: 'Early Partner Plan',
    description: '30 days free, then ₹2,500 for the first paid month, then ₹7,499/month',
    envVar: 'RAZORPAY_EARLY_PARTNER_OFFER_ID',
  },
} as const;

export type OfferKey = keyof typeof OFFERS;

export function isOfferKey(v: unknown): v is OfferKey {
  return typeof v === 'string' && v in OFFERS;
}

export function offerIdFor(key: string | null | undefined): string | undefined {
  if (!isOfferKey(key)) return undefined;
  return process.env[OFFERS[key].envVar] || undefined;
}