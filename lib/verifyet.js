import { db } from './supabase';
import { decrypt } from './crypto';
import { sendEmail } from './email';
import { getSettings } from './settings';

const BASE = 'https://verify.et';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The request body verify.et expects for each bank (see https://verify.et/docs/api).
function bodyFor(bank, reference, extra, settlement) {
  const base = { bank, settlementAccount: settlement };
  switch (bank) {
    case 'cbe': {
      const b = { ...base, reference };
      // An older "FT..." reference also needs the last 8 digits of OUR (receiving) account.
      if (/^FT/i.test(reference)) b.accountSuffix = String(settlement).replace(/\D/g, '').slice(-8);
      return b;
    }
    case 'boa': return { ...base, referenceNumber: reference, accountSuffix: extra };
    case 'telebirr': case 'mpesa': return { ...base, transactionNumber: reference };
    case 'cbebirr': return { ...base, receiptNumber: reference, phone: extra };
    default: return { ...base, referenceNumber: reference };
  }
}

async function call(key, method, path, { body, idem, signal } = {}) {
  const headers = { 'x-api-key': key };
  if (body) { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = idem; }
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j };
}

const markKey = (id, reason, disable) => db().rpc('mark_verify_key', { p_key: id, p_reason: reason, p_disable: disable });

// Count the finished request against its key, and warn the admin when credits run low.
async function count(requestId, keyId, bookingId, bank, outcome) {
  const { data } = await db().rpc('complete_verify_request', { p_request: requestId, p_key: keyId, p_booking: bookingId, p_bank: bank, p_outcome: outcome });
  if (data?.counted && [20, 0].includes(Number(data.total_left))) {
    try {
      const s = await getSettings();
      if (s.email) {
        const left = Number(data.total_left);
        await sendEmail({
          to: s.email, subject: left === 0 ? 'verify.et credits are used up' : 'verify.et credits are running low',
          html: `<p>${left === 0
            ? 'All verify.et API keys are out of credits. New payments now need manual approval until you add a key or a key resets.'
            : 'Only 20 verify.et checks are left across all keys.'} Open Admin → Payments to add a key.</p>`,
        });
      }
    } catch (e) { console.error('low credit email failed', e); }
  }
}

/**
 * Checks one receipt with verify.et. Tries the key pool in order.
 * Returns { outcome, item?, reason?, requestId? } where outcome is one of:
 *   verified      the receipt is real and successful (caller still checks amount, receiver, time)
 *   not_verified  verify.et answered but the receipt is not a successful payment
 *   not_found     verify.et could not find that receipt
 *   invalid_input verify.et rejected the details we sent
 *   unavailable   verify.et could not answer (down, busy, no credits left, still queued)
 */
export async function verifyReceipt({ bank, reference, extra, settlement, bookingId, idem }) {
  const body = bodyFor(bank, reference, extra, settlement);
  const waitMs = bank === 'telebirr' ? 8000 : 5000;
  let lastReason = 'no_credits';
  const { count: keyCount } = await db().from('verify_keys').select('id', { count: 'exact', head: true });
  for (let i = 0; i < Math.max(1, keyCount || 0); i++) {
    const { data: k } = await db().rpc('take_verify_key');
    if (!k || !k.id) return { outcome: 'unavailable', reason: lastReason };
    let apiKey;
    try { apiKey = decrypt(k.key_enc); }
    catch { await markKey(k.id, 'Cannot read this key (the encryption secret changed). Delete it and add it again.', true); lastReason = 'key_unreadable'; continue; }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), waitMs + 7000);
    try {
      let res = await call(apiKey, 'POST', `/api/verify?waitMs=${waitMs}`, { body, idem, signal: ctrl.signal });

      if (res.status === 401 || res.status === 403) { await markKey(k.id, `verify.et rejected this key (HTTP ${res.status}).`, true); lastReason = 'key_invalid'; continue; }
      if (res.status === 402) { await markKey(k.id, 'verify.et says this account has no credits left.', false); lastReason = 'no_credits'; continue; }
      if (res.status === 429 || res.status >= 500) return { outcome: 'unavailable', reason: res.status === 429 ? 'rate_limited' : 'service_down' };
      if (res.status === 409) return { outcome: 'unavailable', reason: 'conflict' };
      if (res.status === 404) return { outcome: 'not_found', reason: res.j?.message || 'not_found' };
      if (res.status === 400 || res.status === 422) return { outcome: 'invalid_input', reason: res.j?.error?.message || res.j?.message || 'invalid_input' };

      const requestId = res.j?.requestId || res.j?.verification?.requestId || null;
      if (res.status === 202) {
        // Still being checked. Poll the status; when it finishes, repeat the same request
        // (same Idempotency-Key) to get the full result.
        let done = false;
        for (let n = 0; n < 4 && requestId && !done; n++) {
          await sleep(Number(res.j?.links?.pollAfterMs) || 1500);
          const st = await call(apiKey, 'GET', `/api/verify/${encodeURIComponent(requestId)}`, { signal: ctrl.signal });
          if (st.j?.data?.processingStatus === 'completed') done = true;
        }
        if (!done) return { outcome: 'unavailable', reason: 'pending', requestId };
        res = await call(apiKey, 'POST', '/api/verify?waitMs=1000', { body, idem, signal: ctrl.signal });
      }

      const item = Array.isArray(res.j?.data) ? res.j.data[0] : null;
      if (res.status !== 200 || !item) return { outcome: 'unavailable', reason: 'no_result', requestId };
      const rid = res.j?.requestId || requestId || `local-${idem}`;
      const ok = item.verified === true && String(item.status).toLowerCase() === 'success';
      await count(rid, k.id, bookingId, bank, String(item.status || ''));
      if (ok) return { outcome: 'verified', item, requestId: rid };
      return { outcome: 'not_verified', item, reason: item.error?.message || item.message || String(item.status || 'failed'), requestId: rid };
    } catch (e) {
      console.error('verify.et call failed', e?.name, e?.message);
      return { outcome: 'unavailable', reason: e?.name === 'AbortError' ? 'timeout' : 'network' };
    } finally { clearTimeout(timer); }
  }
  return { outcome: 'unavailable', reason: lastReason };
}
