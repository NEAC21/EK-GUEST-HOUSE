'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { useApp } from '@/components/AppProvider';
export default function Login() {
  const r = useRouter(), { settings } = useApp();
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const d = await api('/api/staff/login', { method: 'POST', body: { email, password } }); r.replace(d.role === 'admin' ? '/admin' : '/reception'); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="login">
      <form className="card" onSubmit={go}>
        {settings.logo && <img className="logo-img big" src={settings.logo} alt="" width="56" height="56" />}
        <p className="eyebrow">{settings.name}</p>
        <h2 style={{ marginBottom: 20 }}>Staff sign in</h2>
        <div className="field"><label htmlFor="e">Email</label><input id="e" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
        <div className="field"><label htmlFor="p">Password</label>
          <div className="pw"><input id="p" type={show ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button></div></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn" disabled={busy} style={{ width: '100%' }}>{busy ? '…' : 'Sign in'}</button>
        <p className="note" style={{ textAlign: 'center', marginBottom: 0 }}><a href="/">← Back to the website</a></p>
      </form>
    </div>
  );
}
