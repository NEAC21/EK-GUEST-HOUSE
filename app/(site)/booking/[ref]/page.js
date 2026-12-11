'use client';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppProvider';
import { api, fmtDate, compressImage } from '@/lib/client';
import { BANKS } from '@/lib/banks';
import Steps from '@/components/Steps';

function Inner() {
  const { ref } = useParams(); const sp = useSearchParams();
  const { t, tr, settings } = useApp();
  const email = sp.get('e') || '';
  const [b, setB] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [now, setNow] = useState(Date.now());
  const fetchIt = async () => {
    if (!email) return;
    try { const d = await api(`/api/bookings/lookup?ref=${encodeURIComponent(ref)}&email=${encodeURIComponent(email)}`); setB({ ...d.booking, _at: Date.now() }); setErr(''); }
    catch (e) { setErr(e.status === 404 ? t('not_found') : e.message); }
  };
  useEffect(() => { fetchIt(); }, []);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const cancel = async () => {
    const p = b.refund_preview;
    const q = p?.eligible ? t('cancel_ask_refund', { amount: p.amount, p: p.percent }) : t('cancel_ask_none', { h: settings.refund_hours });
    if (!window.confirm(q)) return;
    try { const d = await api('/api/bookings/cancel', { method: 'POST', body: { ref, email } }); setMsg(t('cancelled_done') + (d.refund_amount > 0 ? ' ' + t('refund_due', { amount: d.refund_amount }) : '')); fetchIt(); }
    catch (e) { setErr(e.message); }
  };
  if (!email) return <div className="wrap pad"><p>{t('not_found')}</p></div>;
  if (err && !b) return <div className="wrap pad"><p className="err">{err}</p></div>;
  if (!b) return <div className="wrap" style={{ paddingTop: 40, maxWidth: 640 }}><div className="skeleton" style={{ height: 420 }} aria-label={t('verifying')} /></div>;
  const left = Math.max(0, b.hold_seconds_left - Math.floor((now - b._at) / 1000));
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const holdTotal = (Number(settings.hold_minutes) || 30) * 60, pct = Math.min(100, Math.round((left / holdTotal) * 100));
  const step = ['confirmed', 'checked_in', 'checked_out'].includes(b.status) ? 3 : ['pending', 'payment_review', 'expired'].includes(b.status) ? 2 : 0;
  return (
    <div className="wrap" style={{ paddingTop: 40, maxWidth: 640 }}>
      {step > 0 && <Steps current={step} />}
      <div className="card">
        <span className={'status ' + b.status}>{t('status_' + b.status)}</span>
        <h2 style={{ margin: '14px 0 4px' }}>{tr(b.room_type_name)}</h2>
        <p className="muted" style={{ marginTop: 0 }}>{t('reference')}: <b>{b.reference}</b></p>
        <dl className="sum sumgrid">
          <div><dt>{t('check_in')}</dt><dd>{fmtDate(b.check_in)} · {settings.check_in_time}</dd></div>
          <div><dt>{t('check_out')}</dt><dd>{fmtDate(b.check_out)} · {settings.check_out_time}</dd></div>
          <div><dt>{t('guests')}</dt><dd>{b.guests}</dd></div>
          <div><dt>{t('total')}</dt><dd className="total">{Number(b.total).toLocaleString()} ETB</dd></div>
        </dl>
        {b.status === 'pending' && left > 0 && (
          <div style={{ margin: '4px 0 8px' }}>
            <p style={{ margin: '0 0 6px' }}><b>{t('time_left', { t: mm })}</b></p>
            <div className={'meter' + (pct < 20 ? ' low' : '')} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
          </div>)}
        {b.review && !['confirmed', 'cancelled'].includes(b.status)
          ? <div className="card" style={{ marginTop: 16 }}><p>{t('review_wait')}</p></div>
          : ['pending', 'expired'].includes(b.status) && <PayPanel b={b} email={email} onDone={fetchIt} late={b.status === 'expired' || left === 0} />}
        {b.qr_code && b.status === 'confirmed' && (
          <div className="qr-card">
            <h3 style={{ fontSize: 18, marginBottom: 12 }}>{t('qr_title')}</h3>
            <img src={`/api/qr?code=${encodeURIComponent(b.qr_code)}`} alt={b.qr_code} width="220" height="220" className="qr-img" />
            <p className="note" style={{ margin: '8px 0' }}>{b.qr_code}<br />{t('qr_help')}</p>
            <a className="btn ghost sm" download={`checkin-${b.reference}.png`} href={`/api/qr?code=${encodeURIComponent(b.qr_code)}`}>{t('qr_save')}</a>
          </div>)}
        {b.status === 'confirmed' && <p className="note">{t('policy', { h: settings.refund_hours, p: settings.refund_percent })}</p>}
        {b.refund_status !== 'none' && Number(b.refund_amount) > 0 && <p className="ok">{t('refund_due', { amount: Number(b.refund_amount).toLocaleString() })}</p>}
        {b.can_cancel && <button className="btn danger" onClick={cancel}>{t('cancel_booking')}</button>}
        {msg && <p className="ok">{msg}</p>}
        {err && <p className="err">{err}</p>}
        {settings.phone && <p className="note" style={{ marginTop: 18 }}>{settings.phone}</p>}
      </div>
    </div>
  );
}
function PayPanel({ b, email, onDone, late }) {
  const { t, settings } = useApp();
  const accounts = settings.payment_accounts || [];
  const [bank, setBank] = useState(''), [reference, setReference] = useState(''), [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [copied, setCopied] = useState('');
  const [showReview, setShowReview] = useState(false), [note, setNote] = useState(''), [photo, setPhoto] = useState(null), [sending, setSending] = useState(false);
  const def = bank ? BANKS[bank] : null;
  const amount = Number(b.total).toLocaleString();
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1500); } catch { /* the number stays visible to copy by hand */ } };
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/api/bookings/pay', { method: 'POST', body: { ref: b.reference, email, bank, reference, extra } }); await onDone(); }
    catch (x) { setErr(x.message); setShowReview(true); }
    setBusy(false);
  };
  const sendReview = async () => {
    setSending(true); setErr('');
    try {
      const fd = new FormData();
      fd.set('ref', b.reference); fd.set('email', email); fd.set('bank', bank); fd.set('reference', reference); fd.set('extra', extra); fd.set('note', note);
      if (photo) fd.set('photo', await compressImage(photo), 'receipt.jpg');
      await api('/api/bookings/review', { method: 'POST', body: fd }); await onDone();
    } catch (x) { setErr(x.message); }
    setSending(false);
  };
  if (!accounts.length) return <div className="card" style={{ marginTop: 16 }}><p>{t('pay_no_accounts')}</p>{settings.phone && <p><b>{settings.phone}</b></p>}</div>;
  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ marginBottom: 8 }}>{t('pay_title')}</h3>
      {late && <p className="note">{t('pay_expired_note')}</p>}
      <p><b>{t('pay_step1', { amount })}</b></p>
      <div className="accts">
        {accounts.map((a) => {
          const label = BANKS[a.bank]?.label || a.bank;
          return (
            <div className="acct" key={a.bank}>
              <span className="acct-badge" aria-hidden="true">{label[0]}</span>
              <div className="acct-main"><b>{label}</b><span className="acct-num">{a.account}</span><span className="muted">{t('pay_holder')}: {a.holder}</span></div>
              <button type="button" className="btn sm ghost" onClick={() => copy(a.account)} aria-label={`${t('copy')} ${label}`}>{copied === a.account ? t('copied') : t('copy')}</button>
            </div>);
        })}
      </div>
      <p className="note">{t('pay_amount_note', { amount })}</p>
      <form onSubmit={submit}>
        <p><b>{t('pay_step2')}</b></p>
        <div className="field"><label htmlFor="pb">{t('pay_bank')}</label>
          <select id="pb" required value={bank} onChange={(e) => { setBank(e.target.value); setExtra(''); }}>
            <option value="">{t('pay_choose')}</option>
            {accounts.map((a) => <option key={a.bank} value={a.bank}>{BANKS[a.bank]?.label || a.bank}</option>)}
          </select></div>
        {def && <>
          <div className="field"><label htmlFor="pr">{t('pay_reference')}: {def.ref}</label><input id="pr" required minLength={4} value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" /></div>
          {def.extra && <div className="field"><label htmlFor="px">{def.extra.label}</label><input id="px" required value={extra} onChange={(e) => setExtra(e.target.value)} inputMode="numeric" autoComplete="off" /></div>}
        </>}
        {err && <p className="err">{err}</p>}
        <button className="btn gold" disabled={busy || !bank} style={{ width: '100%' }}>{busy ? t('pay_checking') : t('pay_submit')}</button>
      </form>
      {showReview && bank && reference.trim().length >= 4 && (
        <div className="card" style={{ marginTop: 14 }}>
          <p>{t('review_help')}</p>
          <div className="field"><label htmlFor="rn">{t('review_note')}</label><textarea id="rn" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field"><label htmlFor="rp">{t('review_photo')}</label><input id="rp" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] || null)} /></div>
          <button type="button" className="btn ghost" disabled={sending} onClick={sendReview} style={{ width: '100%' }}>{sending ? t('review_sending') : t('review_send')}</button>
        </div>
      )}
    </div>
  );
}
export default function Page() { return <Suspense fallback={<div className="wrap pad">…</div>}><Inner /></Suspense>; }
