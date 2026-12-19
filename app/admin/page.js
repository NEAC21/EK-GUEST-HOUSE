'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import StaffShell from '@/components/StaffShell';
import { api, money, fmtDate, compressImage } from '@/lib/client';
import { BANKS, BANK_IDS } from '@/lib/banks';

export default function Admin() { return <StaffShell roles={['admin']}>{() => <Tabs />}</StaffShell>; }

function Tabs() {
  const [tab, setTab] = useState('bookings');
  const T = [['bookings', 'Bookings'], ['types', 'Room types'], ['rooms', 'Rooms'], ['reviews', 'Payments to check'], ['payments', 'Payments'], ['settings', 'Settings'], ['staff', 'Staff']];
  const [credits, setCredits] = useState(null), [openReviews, setOpenReviews] = useState(0);
  useEffect(() => {
    const load = () => api('/api/admin/reviews').then((d) => setOpenReviews(d.open.length)).catch(() => {});
    load(); const id = setInterval(load, 60000); return () => clearInterval(id);
  }, []);
  const refreshCredits = useCallback(() => api('/api/admin/verify-keys').then((d) => setCredits(d)).catch(() => {}), []);
  useEffect(() => { refreshCredits(); }, [refreshCredits]);
  const low = credits && credits.total_left <= 20;
  return (
    <>
      <div className="tabs">{T.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'reviews' && openReviews > 0 && <b style={{ marginLeft: 6, background: '#B7791F', color: '#fff', borderRadius: 999, padding: '1px 8px', fontSize: 12 }}>{openReviews}</b>}</button>)}
        {credits && <span className="muted" style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: 14 }} title="verify.et checks left across all active keys">Checks left: <b>{credits.total_left}</b> ({credits.usable_keys} {credits.usable_keys === 1 ? 'key' : 'keys'})</span>}</div>
      {low && <p className="err" style={{ margin: '10px 0' }}>{credits.total_left === 0 ? 'No verify.et checks are left, so online payments cannot be confirmed automatically.' : `Only ${credits.total_left} verify.et checks are left.`} Open Payments to add a key.</p>}
      {tab === 'bookings' && <Bookings />}{tab === 'types' && <Types />}{tab === 'rooms' && <Rooms />}
      {tab === 'reviews' && <Reviews onCount={setOpenReviews} onCredits={setCredits} />}
      {tab === 'payments' && <Payments onChange={setCredits} />}
      {tab === 'settings' && <Settings />}{tab === 'staff' && <Staff />}
    </>
  );
}

function Bookings() {
  const [rows, setRows] = useState([]), [err, setErr] = useState('');
  const [fl, setFl] = useState({ status: '', q: '', from: '', to: '' });
  const qs = new URLSearchParams(Object.entries(fl).filter(([, v]) => v)).toString();
  const load = useCallback(async () => { try { setRows((await api('/api/staff/bookings?' + qs)).bookings); setErr(''); } catch (e) { setErr(e.message); } }, [qs]);
  useEffect(() => { load(); }, [load]);
  const act = async (b, action) => {
    let refundAmount;
    if (action === 'cancel') { const v = window.prompt('Refund amount in ETB (0 for none):', '0'); if (v === null) return; refundAmount = Number(v); }
    try { await api(`/api/staff/bookings/${b.id}`, { method: 'PATCH', body: { action, refundAmount } }); load(); } catch (e) { setErr(e.message); }
  };
  const ok = rows.filter((b) => ['confirmed', 'checked_in', 'checked_out'].includes(b.status));
  const due = rows.filter((b) => b.refund_status === 'due');
  const set = (k) => (e) => setFl({ ...fl, [k]: e.target.value });
  return (
    <>
      <div className="grid2">
        <div className="stat"><span className="muted">Active bookings</span><b>{ok.length}</b></div>
        <div className="stat"><span className="muted">Booked value</span><b>{money(ok.reduce((s, b) => s + Number(b.total), 0))}</b></div>
        <div className="stat"><span className="muted">Refunds to pay</span><b>{money(due.reduce((s, b) => s + Number(b.refund_amount), 0))}</b></div>
      </div>
      <h2>All bookings</h2>
      <div className="inline" style={{ marginBottom: 12 }}>
        <div className="field"><label>Status</label><select value={fl.status} onChange={set('status')}><option value="">All</option>{['pending', 'payment_review', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired', 'blocked'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="field"><label>Search</label><input value={fl.q} onChange={set('q')} placeholder="Name, phone, reference" /></div>
        <div className="field"><label>Check-in from</label><input type="date" value={fl.from} onChange={set('from')} /></div>
        <div className="field"><label>to</label><input type="date" value={fl.to} onChange={set('to')} /></div>
        <a className="btn ghost" href={'/api/staff/bookings?format=csv&' + qs}>Export CSV</a>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="scroll"><table className="tbl stack"><thead><tr><th>Ref</th><th>Guest</th><th>Room</th><th>Dates</th><th>Total</th><th>Status</th><th>Payment</th><th /></tr></thead><tbody>
        {rows.map((b) => (
          <tr key={b.id}><td data-label="Ref">{b.reference}</td><td data-label="Guest">{b.guest_name}<br /><span className="muted">{b.guest_phone}</span></td><td data-label="Room">{b.rooms?.number}</td>
            <td data-label="Dates">{fmtDate(b.check_in)} → {fmtDate(b.check_out)}</td><td data-label="Total">{money(b.total)}</td><td data-label="Status"><span className={'status ' + b.status}>{b.status.replace('_', ' ')}</span></td>
            <td data-label="Payment">{(b.payment_method || '').replace('_', ' ')}{b.refund_status !== 'none' && <><br /><b style={{ color: 'var(--danger)' }}>Refund {b.refund_status}: {money(b.refund_amount)}</b></>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>
              {b.refund_status === 'due' && <button className="btn sm gold" onClick={() => act(b, 'refund_paid')}>Mark refund paid</button>}{' '}
              {['confirmed', 'pending', 'payment_review', 'blocked'].includes(b.status) && <button className="btn sm danger" onClick={() => act(b, 'cancel')}>Cancel</button>}
            </td></tr>))}
      </tbody></table></div>
      {rows.length === 0 && <p className="muted">No bookings yet.</p>}
    </>
  );
}

function Photos({ value, onChange, folder = 'rooms', single, max = 1600, type = 'image/jpeg', limit = 20, hint }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const up = async (e) => {
    const files = [...e.target.files]; setBusy(true); setErr('');
    try {
      const urls = [];
      for (const f of files) { const fd = new FormData(); fd.append('file', await compressImage(f, max, type), 'photo'); fd.append('folder', folder); urls.push((await api('/api/admin/upload', { method: 'POST', body: fd })).url); }
      onChange(single ? urls.slice(-1) : [...value, ...urls].slice(0, limit));
    } catch (x) { setErr(x.message); }
    setBusy(false); e.target.value = '';
  };
  return (
    <div>
      <div className="photos">{value.map((u) => <div key={u}><img className="thumbimg" src={u} alt="" /><button type="button" onClick={() => onChange(value.filter((x) => x !== u))} aria-label="Remove photo">×</button></div>)}</div>
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple={!single} onChange={up} disabled={busy || (!single && value.length >= limit)} />
      {hint && <p className="note" style={{ margin: '6px 0 0' }}>{hint}{!single && limit < 20 ? ` (${value.length}/${limit})` : ''}</p>}
      {busy && <p className="note">Uploading…</p>}{err && <p className="err">{err}</p>}
    </div>
  );
}

const L3 = [['en', 'English'], ['am', 'Amharic'], ['om', 'Afaan Oromo']];
const blank = { name: { en: '', am: '', om: '' }, description: { en: '', am: '', om: '' }, price_per_night: '', capacity: 2, amenities: [], photos: [], active: true };

function Types() {
  const [list, setList] = useState([]), [edit, setEdit] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { try { setList((await api('/api/admin/room-types')).types); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await api(edit.id ? `/api/admin/room-types/${edit.id}` : '/api/admin/room-types', { method: edit.id ? 'PUT' : 'POST', body: edit }); setEdit(null); load(); } catch (x) { setErr(x.message); }
  };
  const del = async (t) => { if (!window.confirm('Delete this room type?')) return; try { await api(`/api/admin/room-types/${t.id}`, { method: 'DELETE' }); load(); } catch (x) { setErr(x.message); } };
  const toggle = async (t) => { try { await api(`/api/admin/room-types/${t.id}`, { method: 'PUT', body: { ...t, active: !t.active } }); load(); } catch (x) { setErr(x.message); } };
  if (edit) {
    const nest = (k, l) => (e) => setEdit({ ...edit, [k]: { ...edit[k], [l]: e.target.value } });
    return (
      <form className="card" onSubmit={save}>
        <h3 style={{ marginBottom: 14 }}>{edit.id ? 'Edit room type' : 'New room type'}</h3>
        <div className="grid2">{L3.map(([l, n]) => <div className="field" key={l}><label>Name ({n})</label><input value={edit.name[l] || ''} onChange={nest('name', l)} required={l === 'en'} /></div>)}</div>
        <div className="grid2">{L3.map(([l, n]) => <div className="field" key={l}><label>Description ({n})</label><textarea value={edit.description[l] || ''} onChange={nest('description', l)} /></div>)}</div>
        <div className="grid2">
          <div className="field"><label>Price per night (ETB)</label><input type="number" min="0" step="1" required value={edit.price_per_night} onChange={(e) => setEdit({ ...edit, price_per_night: e.target.value })} /></div>
          <div className="field"><label>Max guests</label><input type="number" min="1" required value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: e.target.value })} /></div>
        </div>
        <div className="field"><label>Amenities (comma separated, e.g. Wi-Fi, Hot shower, Breakfast)</label><input value={edit.amenities.join(', ')} onChange={(e) => setEdit({ ...edit, amenities: e.target.value.split(',').map((x) => x.trimStart()) })} /></div>
        <div className="field"><label>Photos (first photo is the main one)</label><Photos value={edit.photos} onChange={(p) => setEdit({ ...edit, photos: p })} /></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}><input type="checkbox" style={{ width: 'auto' }} checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Show on website</label>
        {err && <p className="err">{err}</p>}
        <div className="pillrow"><button className="btn gold">Save</button><button type="button" className="btn ghost" onClick={() => { setEdit(null); setErr(''); }}>Back</button></div>
      </form>
    );
  }
  return (
    <>
      <button className="btn gold" onClick={() => setEdit(blank)}>Add room type</button>
      {err && <p className="err">{err}</p>}
      <div className="scroll" style={{ marginTop: 14 }}><table className="tbl stack"><thead><tr><th>Photo</th><th>Name</th><th>Price</th><th>Guests</th><th>Shown</th><th /></tr></thead><tbody>
        {list.map((t) => (
          <tr key={t.id}><td data-label="Photo">{t.photos[0] ? <img className="thumbimg" src={t.photos[0]} alt="" /> : '—'}</td><td data-label="Name">{t.name.en}</td><td data-label="Price">{money(t.price_per_night)}</td><td data-label="Guests">{t.capacity}</td><td data-label="Shown">{t.active ? 'Yes' : 'Hidden'}</td>
            <td style={{ whiteSpace: 'nowrap' }}><button className="btn sm" onClick={() => setEdit({ ...blank, ...t, amenities: t.amenities || [], photos: t.photos || [] })}>Edit</button>{' '}
              <button className="btn sm ghost" onClick={() => toggle(t)}>{t.active ? 'Hide' : 'Show'}</button>{' '}<button className="btn sm danger" onClick={() => del(t)}>Delete</button></td></tr>))}
      </tbody></table></div>
    </>
  );
}

function Rooms() {
  const [rooms, setRooms] = useState([]), [types, setTypes] = useState([]), [num, setNum] = useState(''), [tid, setTid] = useState(''), [err, setErr] = useState('');
  const load = useCallback(async () => { try { const [a, b] = await Promise.all([api('/api/admin/rooms'), api('/api/admin/room-types')]); setRooms(a.rooms); setTypes(b.types); if (!tid && b.types[0]) setTid(b.types[0].id); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const add = async (e) => { e.preventDefault(); setErr(''); try { await api('/api/admin/rooms', { method: 'POST', body: { number: num, room_type_id: tid } }); setNum(''); load(); } catch (x) { setErr(x.message); } };
  const upd = async (r, body) => { try { await api(`/api/admin/rooms/${r.id}`, { method: 'PUT', body }); load(); } catch (x) { setErr(x.message); } };
  const del = async (r) => { if (!window.confirm(`Delete room ${r.number}?`)) return; try { await api(`/api/admin/rooms/${r.id}`, { method: 'DELETE' }); load(); } catch (x) { setErr(x.message); } };
  return (
    <>
      <p className="note">Each physical room is one row here. Guests book a room type; the system gives them any free room of that type.</p>
      <form className="inline" onSubmit={add}>
        <div className="field"><label>Room number</label><input required value={num} onChange={(e) => setNum(e.target.value)} placeholder="101" /></div>
        <div className="field"><label>Room type</label><select value={tid} onChange={(e) => setTid(e.target.value)}>{types.map((t) => <option key={t.id} value={t.id}>{t.name.en}</option>)}</select></div>
        <button className="btn gold" disabled={!tid}>Add room</button>
      </form>
      {types.length === 0 && <p className="muted">Create a room type first.</p>}
      {err && <p className="err">{err}</p>}
      <div className="scroll" style={{ marginTop: 14 }}><table className="tbl stack"><thead><tr><th>Room</th><th>Type</th><th>In service</th><th /></tr></thead><tbody>
        {rooms.map((r) => (
          <tr key={r.id}><td data-label="Room"><b>{r.number}</b></td>
            <td data-label="Type"><select value={r.room_type_id} onChange={(e) => upd(r, { room_type_id: e.target.value })}>{types.map((t) => <option key={t.id} value={t.id}>{t.name.en}</option>)}</select></td>
            <td data-label="In service"><button className="btn sm ghost" onClick={() => upd(r, { active: !r.active })}>{r.active ? 'Yes (turn off)' : 'Off (turn on)'}</button></td>
            <td><button className="btn sm danger" onClick={() => del(r)}>Delete</button></td></tr>))}
      </tbody></table></div>
    </>
  );
}

function SField({ s, set, k, label, type = 'text', ...p }) {
  return <div className="field"><label>{label}</label><input type={type} value={s[k] ?? ''} onChange={set(k)} {...p} /></div>;
}

function Settings() {
  const router = useRouter();
  const [s, setS] = useState(null), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  useEffect(() => { api('/api/settings').then(setS).catch((e) => setErr(e.message)); }, []);
  if (!s) return <p>{err || 'Loading…'}</p>;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api('/api/admin/settings', { method: 'PUT', body: s }); setMsg('Saved. Open the website to see the changes.'); router.refresh(); } catch (x) { setErr(x.message); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h3 style={{ marginBottom: 14 }}>Guest house</h3>
      <div className="grid2"><SField s={s} set={set} k="name" label="Name" required /><SField s={s} set={set} k="tagline" label="Tagline" /><SField s={s} set={set} k="phone" label="Phone (shown on the site, used for Call to book)" /><SField s={s} set={set} k="email" label="Contact email" /></div>
      <h3 style={{ margin: '18px 0 6px' }}>More contacts</h3>
      <p className="note" style={{ marginTop: 0 }}>Extra phone numbers, WhatsApp, Telegram or emails shown on the home page (for example Reception, Manager, Night desk).</p>
      {(s.contacts || []).map((c, i) => {
        const upd = (k) => (e) => setS({ ...s, contacts: s.contacts.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
        return (
          <div className="grid2" key={i} style={{ alignItems: 'end', marginBottom: 8 }}>
            <div className="field"><label>Type</label><select value={c.type} onChange={upd('type')}><option value="phone">Phone</option><option value="whatsapp">WhatsApp</option><option value="telegram">Telegram</option><option value="email">Email</option></select></div>
            <div className="field"><label>Label (optional)</label><input value={c.label} onChange={upd('label')} placeholder="Reception" maxLength={40} /></div>
            <div className="field"><label>{c.type === 'email' ? 'Email address' : c.type === 'telegram' ? 'Telegram username' : 'Phone number'}</label><input value={c.value} onChange={upd('value')} required /></div>
            <div className="field"><button type="button" className="btn sm danger" onClick={() => setS({ ...s, contacts: s.contacts.filter((_, j) => j !== i) })}>Remove</button></div>
          </div>);
      })}
      <button type="button" className="btn sm ghost" style={{ marginBottom: 14 }} onClick={() => setS({ ...s, contacts: [...(s.contacts || []), { type: 'phone', label: '', value: '' }] })}>+ Add contact</button>
      <SField s={s} set={set} k="address" label="Address" /><SField s={s} set={set} k="map_url" label="Map: paste the coordinates (example 8.7500, 38.9800) or a Google Maps link. Empty = map from the address" />
      <h3 style={{ margin: '18px 0 6px' }}>Brand and photos</h3>
      <p className="note" style={{ marginTop: 0 }}>Glass panels look best over real photos. Pictures are resized in your browser before they upload, so phone photos are fine.</p>
      <div className="field"><label>Logo</label><Photos value={s.logo ? [s.logo] : []} folder="brand" single max={640} type="image/png" hint="PNG with a transparent background works best." onChange={(a) => setS({ ...s, logo: a[0] || '' })} /></div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14 }}><input type="checkbox" style={{ width: 'auto' }} checked={s.logo_show_name !== false} onChange={(e) => setS({ ...s, logo_show_name: e.target.checked })} /> Show the guest house name next to the logo</label>
      <div className="field"><label>Home page photo</label><Photos value={s.hero_image ? [s.hero_image] : []} folder="site" single max={2200} hint="A wide photo, at least 1600 px across. It is darkened a little so the title stays readable." onChange={(a) => setS({ ...s, hero_image: a[0] || '' })} /></div>
      <div className="field"><label>Gallery photos (shown on the home page)</label><Photos value={s.gallery || []} folder="gallery" max={1800} limit={8} hint="Up to 8 photos of the building, rooms, food or garden. The first one is shown larger." onChange={(a) => setS({ ...s, gallery: a })} /></div>
      <h3 style={{ margin: '18px 0 14px' }}>Look</h3>
      <div className="grid2"><SField s={s} set={set} k="brand_color" label="Main color" type="color" /><SField s={s} set={set} k="accent_color" label="Accent color" type="color" /></div>
      <h3 style={{ margin: '18px 0 14px' }}>Stay and payment rules</h3>
      <div className="grid2">
        <SField s={s} set={set} k="check_in_time" label="Check-in time" type="time" /><SField s={s} set={set} k="check_out_time" label="Check-out time" type="time" />
        <SField s={s} set={set} k="hold_minutes" label="Minutes to hold an unpaid room" type="number" min="1" max="120" />
        <SField s={s} set={set} k="review_hold_hours" label="Hours to hold a room while you check a payment by hand" type="number" min="1" max="72" />
        <SField s={s} set={set} k="refund_percent" label="Refund percent" type="number" min="0" max="100" />
        <SField s={s} set={set} k="refund_hours" label="Refund only if cancelled this many hours before check-in" type="number" min="0" />
      </div>
      {err && <p className="err">{err}</p>}{msg && <p className="ok">{msg}</p>}
      <button className="btn gold">Save settings</button>
    </form>
  );
}

const WHY = { verify_unavailable: 'verify.et could not check it automatically', guest_request: 'The guest asked for a manual check' };
function Reviews({ onCount, onCredits }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState('');
  const apply = (x) => { setD(x); onCount?.(x.open.length); };
  useEffect(() => { api('/api/admin/reviews').then(apply).catch((e) => setErr(e.message)); }, []);
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const run = async (r, body, okText) => {
    setErr(''); setMsg(''); setBusy(r.id);
    try {
      const x = await api(`/api/admin/reviews/${r.id}`, { method: 'POST', body });
      apply(x.reviews);
      if (x.result === 'failed') setErr(`${r.bookings.reference}: ${x.message}`);
      else setMsg(x.room_gone ? `${r.bookings.reference}: the room was taken meanwhile, so the booking was cancelled and a full refund is due.` : okText);
      api('/api/admin/verify-keys').then((c) => onCredits?.(c)).catch(() => {});
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const approve = (r) => { if (window.confirm(`Approve ${r.bookings.reference}?\n\nOnly do this after you saw at least ${money(r.bookings.total)} arrive in your account.\nThe booking will be confirmed and the guest emailed.`)) run(r, { action: 'approve' }, `${r.bookings.reference} approved and confirmed.`); };
  const reject = (r, cancel) => {
    const reason = window.prompt(`Why is this payment rejected? The guest will see this.\n${cancel ? '(The booking will be cancelled.)' : '(The guest gets a short time to try again.)'}`);
    if (reason && reason.trim()) run(r, { action: 'reject', reason, cancel }, `${r.bookings.reference} rejected${cancel ? ' and cancelled' : ''}.`);
  };
  if (!d) return <p>{err || 'Loading…'}</p>;
  return (
    <>
      {err && <p className="err">{err}</p>}{msg && <p className="ok">{msg}</p>}
      {d.open.length === 0 && <div className="card"><p style={{ margin: 0 }}>Nothing to check. When verify.et cannot confirm a payment, or a guest asks for a manual check, it shows up here and you get an email.</p></div>}
      {d.open.map((r) => (
        <div className="card" key={r.id} style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ margin: 0 }}>{r.bookings.reference} · {r.bookings.guest_name}</h3>
            <span className="muted">Sent {when(r.created_at)} · booking {r.bookings.status}</span>
          </div>
          <p style={{ margin: '8px 0' }}>{r.bookings.room_types?.name?.en} · {fmtDate(r.bookings.check_in)} → {fmtDate(r.bookings.check_out)}<br />
            {r.bookings.guest_phone} {r.bookings.guest_email}</p>
          <p style={{ margin: '8px 0' }}>Expect at least <b>{money(r.bookings.total)}</b> from <b>{BANKS[r.bank]?.label || r.bank}</b>.<br />
            Receipt number the guest gave: <b>{r.reference}</b>{r.extra ? <> · {r.extra}</> : null}</p>
          <p style={{ margin: '8px 0' }}><b>Why it is here:</b> {WHY[r.reason] || r.reason}{r.verify_reason ? <>. {r.verify_reason}</> : null}</p>
          {r.note && <p style={{ margin: '8px 0' }}><b>Guest message:</b> {r.note}</p>}
          {r.photo_url && <p style={{ margin: '8px 0' }}><a href={r.photo_url} target="_blank" rel="noreferrer"><img src={r.photo_url} alt="Receipt" style={{ maxWidth: 220, maxHeight: 220, borderRadius: 10, border: '1px solid var(--glass-edge)' }} /></a><br /><span className="muted">Tap to open. The link works for 15 minutes.</span></p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <button className="btn sm ghost" disabled={busy === r.id} onClick={() => run(r, { action: 'recheck' }, `${r.bookings.reference} confirmed by verify.et.`)}>{busy === r.id ? 'Working…' : 'Re-check with verify.et (uses 1 check)'}</button>
            <button className="btn sm gold" disabled={busy === r.id} onClick={() => approve(r)}>Approve</button>
            <button className="btn sm ghost" disabled={busy === r.id} onClick={() => reject(r, false)}>Reject, let guest retry</button>
            <button className="btn sm danger" disabled={busy === r.id} onClick={() => reject(r, true)}>Reject and cancel booking</button>
          </div>
        </div>))}
      {d.recent.length > 0 && <div className="card" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Recent decisions</h3>
        <div className="scroll"><table className="tbl"><thead><tr><th>Booking</th><th>Bank</th><th>Receipt</th><th>Result</th><th>By</th><th>When</th><th>Note</th></tr></thead><tbody>
          {d.recent.map((r) => <tr key={r.id}><td>{r.bookings?.reference}</td><td>{BANKS[r.bank]?.label || r.bank}</td><td>{r.reference}</td><td>{r.state}</td><td>{r.decided_by_name || ''}</td><td>{r.decided_at ? when(r.decided_at) : ''}</td><td>{r.decision_note || ''}</td></tr>)}
        </tbody></table></div></div>}
    </>
  );
}

function Payments({ onChange }) {
  const [accts, setAccts] = useState(null), [accMsg, setAccMsg] = useState(''), [accErr, setAccErr] = useState('');
  const [pool, setPool] = useState(null), [err, setErr] = useState(''), [nk, setNk] = useState({ label: '', key: '' }), [busy, setBusy] = useState(false);
  const apply = (d) => { setPool(d); onChange?.(d); };
  useEffect(() => {
    api('/api/settings').then((s) => setAccts(s.payment_accounts || [])).catch((e) => setAccErr(e.message));
    api('/api/admin/verify-keys').then(apply).catch((e) => setErr(e.message));
  }, []);
  const saveAccts = async (e) => {
    e.preventDefault(); setAccErr(''); setAccMsg('');
    try { const d = await api('/api/admin/settings', { method: 'PUT', body: { payment_accounts: accts } }); setAccts(d.settings.payment_accounts); setAccMsg('Saved. Guests now see these accounts.'); }
    catch (x) { setAccErr(x.message); }
  };
  const setRow = (i, k) => (e) => setAccts(accts.map((a, j) => (j === i ? { ...a, [k]: e.target.value } : a)));
  const addKey = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { apply(await api('/api/admin/verify-keys', { method: 'POST', body: nk })); setNk({ label: '', key: '' }); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const act = async (k, body) => { setErr(''); try { apply(await api(`/api/admin/verify-keys/${k.id}`, { method: 'PATCH', body })); } catch (x) { setErr(x.message); } };
  const del = async (k) => { if (!window.confirm(`Delete "${k.label}"? Its credit count is lost.`)) return; try { apply(await api(`/api/admin/verify-keys/${k.id}`, { method: 'DELETE' })); } catch (x) { setErr(x.message); } };
  const setVal = (k) => { const v = window.prompt(`Credits left for "${k.label}" (0 to ${k.quota}):`, String(k.remaining)); if (v !== null && v !== '') act(k, { remaining: Number(v) }); };
  const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <>
      <form className="card" onSubmit={saveAccts}>
        <h3 style={{ marginBottom: 6 }}>Where guests send their payment</h3>
        <p className="note" style={{ marginTop: 0 }}>One account per bank or wallet. Guests see these and pay from their own app. verify.et then checks that the money reached this account, so type the number exactly (a phone number for Telebirr, M-Pesa and CBE Birr).</p>
        {accts === null ? <p>Loading…</p> : <>
          {accts.map((a, i) => (
            <div className="grid2" key={i} style={{ alignItems: 'end', marginBottom: 8 }}>
              <div className="field"><label>Bank or wallet</label><select value={a.bank} onChange={setRow(i, 'bank')}>{BANK_IDS.map((id) => <option key={id} value={id}>{BANKS[id].label}</option>)}</select></div>
              <div className="field"><label>Account or phone number</label><input value={a.account} onChange={setRow(i, 'account')} inputMode="numeric" required /></div>
              <div className="field"><label>Account holder name</label><input value={a.holder} onChange={setRow(i, 'holder')} required /></div>
              <div className="field"><button type="button" className="btn sm danger" onClick={() => setAccts(accts.filter((_, j) => j !== i))}>Remove</button></div>
            </div>))}
          <button type="button" className="btn sm ghost" onClick={() => setAccts([...accts, { bank: BANK_IDS.find((id) => !accts.some((a) => a.bank === id)) || 'telebirr', account: '', holder: '' }])}>+ Add account</button>{' '}
          <button className="btn gold">Save accounts</button>
        </>}
        {accErr && <p className="err">{accErr}</p>}{accMsg && <p className="ok">{accMsg}</p>}
      </form>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginBottom: 6 }}>verify.et API keys</h3>
        <p className="note" style={{ marginTop: 0 }}>Each key has its own checks. The first key in the list is used until its checks run out, then the next one. A key's checks reset 30 days after its first use. Keys are stored encrypted and cannot be shown again.</p>
        <form className="inline" onSubmit={addKey}>
          <div className="field"><label>Label</label><input value={nk.label} onChange={(e) => setNk({ ...nk, label: e.target.value })} placeholder="Key 1" /></div>
          <div className="field"><label>API key</label><input type="password" required value={nk.key} onChange={(e) => setNk({ ...nk, key: e.target.value })} placeholder="Paste your verify.et API key" autoComplete="off" /></div>
          <button className="btn gold" disabled={busy}>Add key</button>
        </form>
        {err && <p className="err">{err}</p>}
        {pool && <div className="scroll" style={{ marginTop: 14 }}><table className="tbl"><thead><tr><th>#</th><th>Key</th><th>Checks left</th><th>Cycle</th><th>Status</th><th /></tr></thead><tbody>
          {pool.keys.length === 0 && <tr><td colSpan={6}>No keys yet. Without a key, every online payment needs manual approval.</td></tr>}
          {pool.keys.map((k, i) => (
            <tr key={k.id}>
              <td>{i + 1}</td>
              <td><b>{k.label}</b><br /><span className="muted">…{k.key_last4}</span></td>
              <td style={{ minWidth: 150 }}><b>{k.remaining}</b> / {k.quota}<div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.16)', marginTop: 4 }}><div style={{ height: 6, borderRadius: 3, width: `${k.quota ? Math.round((k.remaining / k.quota) * 100) : 0}%`, background: k.remaining > 20 ? '#2E7D5B' : '#B7791F' }} /></div></td>
              <td>{k.cycle_started_at ? `Resets ${day(k.resets_at)}` : 'Starts on first use'}</td>
              <td>{!k.active ? <span className="err">Off</span> : k.remaining === 0 ? 'Used up' : 'Active'}{k.last_error && <><br /><span className="err" style={{ fontSize: 13 }}>{k.last_error}</span></>}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="btn sm ghost" onClick={() => act(k, { active: !k.active })}>{k.active ? 'Turn off' : 'Turn on'}</button>{' '}
                <button className="btn sm ghost" onClick={() => setVal(k)}>Set left</button>{' '}
                <button className="btn sm ghost" onClick={() => act(k, { resetNow: true })}>Reset now</button>{' '}
                <button className="btn sm ghost" disabled={i === 0} onClick={() => act(k, { move: 'up' })} title="Use this key earlier">Up</button>{' '}
                <button className="btn sm ghost" disabled={i === pool.keys.length - 1} onClick={() => act(k, { move: 'down' })} title="Use this key later">Down</button>{' '}
                <button className="btn sm danger" onClick={() => del(k)}>Delete</button>
              </td>
            </tr>))}
        </tbody></table></div>}
        {pool && <p className="note">Total checks left: <b>{pool.total_left}</b>. When none are left, guests' payments are not confirmed automatically.</p>}
      </div>
    </>
  );
}

function Staff() {
  const [list, setList] = useState([]), [f, setF] = useState({ name: '', email: '', password: '', role: 'receptionist' }), [err, setErr] = useState('');
  const load = useCallback(async () => { try { setList((await api('/api/admin/staff')).staff); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const add = async (e) => { e.preventDefault(); setErr(''); try { await api('/api/admin/staff', { method: 'POST', body: f }); setF({ name: '', email: '', password: '', role: 'receptionist' }); load(); } catch (x) { setErr(x.message); } };
  const upd = async (s, body) => { try { await api(`/api/admin/staff/${s.id}`, { method: 'PUT', body }); load(); } catch (x) { setErr(x.message); } };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <form className="inline" onSubmit={add}>
        <div className="field"><label>Name</label><input required value={f.name} onChange={set('name')} /></div>
        <div className="field"><label>Email</label><input type="email" required value={f.email} onChange={set('email')} /></div>
        <div className="field"><label>Password (8+ characters)</label><input type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" /></div>
        <div className="field"><label>Role</label><select value={f.role} onChange={set('role')}><option value="receptionist">Receptionist</option><option value="admin">Admin</option></select></div>
        <button className="btn gold">Add staff</button>
      </form>
      {err && <p className="err">{err}</p>}
      <div className="scroll" style={{ marginTop: 14 }}><table className="tbl stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th /></tr></thead><tbody>
        {list.map((s) => (
          <tr key={s.id}><td data-label="Name">{s.name}</td><td data-label="Email">{s.email}</td><td data-label="Role">{s.role}</td><td data-label="Active">{s.active ? 'Yes' : 'No'}</td>
            <td style={{ whiteSpace: 'nowrap' }}><button className="btn sm ghost" onClick={() => upd(s, { active: !s.active })}>{s.active ? 'Deactivate' : 'Activate'}</button>{' '}
              <button className="btn sm ghost" onClick={() => { const p = window.prompt('New password (8+ characters):'); if (p) upd(s, { password: p }); }}>Reset password</button></td></tr>))}
      </tbody></table></div>
    </>
  );
}
