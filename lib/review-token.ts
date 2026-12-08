import { createHmac, timingSafeEqual } from 'node:crypto';
export type ReviewScope = 'rp' | 'martinez';
export function reviewHash(scope: ReviewScope) {
  return (
    process.env[
      scope === 'rp'
        ? 'RP_REVIEW_PASSWORD_HASH'
        : 'MARTINEZ_REVIEW_PASSWORD_HASH'
    ] || ''
  );
}
function signature(payload: string, scope: ReviewScope, staff = false) {
  const secret = process.env.APP_SECRET;
  const credential = staff
    ? process.env.STAFF_PREVIEW_PASSWORD
    : reviewHash(scope);
  if (!secret || secret.length < 32 || !credential) return '';
  return createHmac('sha256', secret)
    .update((staff ? 'staff:' : '') + payload + ':' + credential)
    .digest('hex');
}
export function createReviewToken(
  scope: ReviewScope,
  now = Date.now(),
  staff = false,
) {
  const payload = `${scope}:${now + 24 * 60 * 60 * 1000}`;
  const sig = signature(payload, scope, staff);
  if (!sig) throw Error('Review access is not configured.');
  return `${staff ? 'staff:' : ''}${payload}:${sig}`;
}
export function validReviewToken(
  token: string | undefined,
  scope: ReviewScope,
  now = Date.now(),
) {
  if (!token) return false;
  const parts = token.split(':');
  const staff = parts[0] === 'staff';
  if (parts.length !== (staff ? 4 : 3)) return false;
  const [providedScope, expiry, supplied] = staff ? parts.slice(1) : parts;
  if (
    providedScope !== scope ||
    !/^\d{13}$/.test(expiry || '') ||
    !/^[a-f0-9]{64}$/.test(supplied || '') ||
    Number(expiry) <= now ||
    Number(expiry) > now + 24 * 60 * 60 * 1000
  )
    return false;
  const expected = signature(`${scope}:${expiry}`, scope, staff);
  return (
    !!expected && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  );
}
