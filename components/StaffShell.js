'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/lib/client';
export default function StaffShell({ roles, children }) {
  const r = useRouter(), path = usePathname() || ''; const [s, setS] = useState(null);
  useEffect(() => {
    api('/api/staff/me').then((d) => { if (roles && !roles.includes(d.role)) r.replace('/reception'); else setS(d); }).catch(() => r.replace('/staff/login'));
  }, []);
  if (!s) return <main className="smain"><div className="skeleton" style={{ height: 56, marginBottom: 18 }} /><div className="skeleton" style={{ height: 260 }} aria-label="Loading" /></main>;
  const out = async () => { await api('/api/staff/logout', { method: 'POST' }); r.replace('/staff/login'); };
  return (
    <>
      <header className="shdr">
        <b className="logo" style={{ fontSize: 20 }}>Staff</b>
        <nav aria-label="Staff">
          <Link href="/reception" aria-current={path.startsWith('/reception') ? 'page' : undefined}>Reception</Link>
          {s.role === 'admin' && <Link href="/admin" aria-current={path.startsWith('/admin') ? 'page' : undefined}>Admin</Link>}
          <a href="/">Website</a>
        </nav>
        <div className="who"><span className="chip">{s.name} · {s.role}</span><button className="btn sm ghost" onClick={out}>Sign out</button></div>
      </header>
      <main className="smain">{children(s)}</main>
    </>
  );
}
