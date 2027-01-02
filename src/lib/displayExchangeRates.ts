/** Presentation-only ECB reference rates. Never use for posting, settlement, tax, or exports. */
export type DisplayCurrency = 'IDR' | 'USD';
export interface ReferenceRateSnapshot {
  date: string;
  rates: Readonly<Record<string, number>>;
  origin: 'published' | 'imported';
}
export const UNAVAILABLE_REFERENCE:ReferenceRateSnapshot={date:'',rates:{},origin:'imported'};
export const ECB_REFERENCE_PAGE = 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';
export const MAX_REFERENCE_AGE_DAYS = 7;
// ECB published euro reference rates, 29 December 2026. The date is the publication
// date, not an intraday quote. All amounts are units per EUR; no transaction data.
export const PUBLISHED_REFERENCE: ReferenceRateSnapshot = {
  date: '2026-12-29',
  origin: 'published',
  rates: { EUR: 1, USD: 1.0662, JPY: 173.57, CZK: 24.544, DKK: 7.4758, GBP: 0.83415, HUF: 365.35, PLN: 4.4350, RON: 5.3496, SEK: 11.2380, CHF: 0.9242, ISK: 135.60, NOK: 10.6435, TRY: 55.0983, AUD: 1.6385, BRL: 6.0564, CAD: 1.5336, CNY: 7.1143, HKD: 8.3566, IDR: 19694.42, ILS: 3.5393, INR: 99.7670, KRW: 1419.40, MXN: 21.2143, MYR: 4.4349, NZD: 1.9868, PHP: 68.513, SGD: 1.3864, THB: 36.224, ZAR: 19.0686 }
};
const DAY = 86_400_000;
function dateNumber(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10) === date ? parsed : null;
}
export function referenceRateStatus(snapshot: ReferenceRateSnapshot, now = new Date()): 'available' | 'stale' | 'invalid' {
  if(!snapshot||typeof snapshot!=='object'||typeof snapshot.date!=='string'||!snapshot.rates||typeof snapshot.rates!=='object'||Array.isArray(snapshot.rates)||!['published','imported'].includes(snapshot.origin))return 'invalid';
  const day = dateNumber(snapshot.date);
  const today = dateNumber(now.toISOString().slice(0,10));
  if (day === null || today === null || day > today || snapshot.rates.EUR !== 1 ||
      !Object.hasOwn(snapshot.rates,'USD') || !Object.hasOwn(snapshot.rates,'IDR') ||
      !Object.entries(snapshot.rates).every(([code, rate]) => /^[A-Z]{3}$/.test(code) && typeof rate === 'number' && Number.isFinite(rate) && rate > 0)) return 'invalid';
  return today - day > MAX_REFERENCE_AGE_DAYS * DAY ? 'stale' : 'available';
}
export function convertReferenceAmount(amount: number, from: string, to: DisplayCurrency, snapshot: ReferenceRateSnapshot, now = new Date()): number | null {
  if (!Number.isFinite(amount) || !Number.isFinite(Math.abs(amount))) return null;
  const base = from.toUpperCase();
  if (base === to) return amount;
  if (referenceRateStatus(snapshot, now) !== 'available' || !Object.hasOwn(snapshot.rates,base)) return null;
  const converted = amount / snapshot.rates[base] * snapshot.rates[to];
  return Number.isFinite(converted) ? converted : null;
}
export function referenceEquivalent(amount: number, from: string, to: DisplayCurrency, snapshot: ReferenceRateSnapshot, locale = 'en-US', now = new Date()): string | null {
  if (from.toUpperCase() === to) return null;
  const converted = convertReferenceAmount(amount, from, to, snapshot, now);
  if (converted === null) return null;
  return '≈ ' + to + ' ' + new Intl.NumberFormat(locale, { maximumFractionDigits: to === 'USD' ? 2 : 0 }).format(converted);
}
export function appendReferenceEquivalent(native: string, amount: number, from: string, to: DisplayCurrency, snapshot: ReferenceRateSnapshot, locale = 'en-US'): string {
  const estimate = referenceEquivalent(amount, from, to, snapshot, locale);
  return estimate ? native + ' · ' + estimate : native;
}
// Only explicitly denominated single amounts. Ambiguous grouping, ranges, free text
// and currency symbols without an unambiguous currency stay untouched.
export function parseForeignInquiryBudget(value?: string): {currency: string; amount: number} | null {
  const text = String(value ?? '').trim();
  const match = /^(?:([A-Z]{3}|£|€)\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)|(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*([A-Z]{3}))$/i.exec(text);
  if (!match) return null;
  const rawCode = (match[1] || match[4]).toUpperCase();
  const currency = rawCode === '£' ? 'GBP' : rawCode === '€' ? 'EUR' : rawCode;
  const raw = match[2] || match[3];
  if (currency === 'IDR' || (raw.includes(',') && !/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(raw))) return null;
  const amount = Number(raw.replaceAll(',',''));
  return Number.isFinite(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER ? { currency, amount } : null;
}
/** Import the official latest daily XML downloaded by the operator. Validate structure
 * and freshness; not an independently authenticated feed. No uploaded text is persisted. */
export function parseEcbReferenceXml(xml: string, now = new Date()): ReferenceRateSnapshot {
  if (xml.length > 65_536 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Choose the latest ECB reference-rate XML file.');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const namespace = 'http://www.ecb.int/vocabulary/2002-08-01/eurofxref';
  const dates = Array.from(document.getElementsByTagNameNS(namespace,'Cube')).filter(element => element.hasAttribute('time'));
  if (document.getElementsByTagName('parsererror').length || document.documentElement.localName !== 'Envelope' || dates.length !== 1) throw new Error('Invalid daily ECB XML; use Latest reference rates (XML), not historical files.');
  const rates: Record<string,number> = {EUR:1};
  for (const element of Array.from(dates[0].children)) {
    const code = element.getAttribute('currency') || '';
    const rate = element.getAttribute('rate') || '';
    if (element.namespaceURI !== namespace || element.localName !== 'Cube' || !/^[A-Z]{3}$/.test(code) || Object.hasOwn(rates,code) || !/^\d+(?:\.\d+)?$/.test(rate)) throw new Error('Invalid or duplicate currency in ECB XML.');
    rates[code] = Number(rate);
  }
  const snapshot: ReferenceRateSnapshot = {date: dates[0].getAttribute('time') || '', rates, origin:'imported'};
  if (referenceRateStatus(snapshot, now) !== 'available') throw new Error('The file has missing, invalid, future or expired reference rates.');
  return snapshot;
}
