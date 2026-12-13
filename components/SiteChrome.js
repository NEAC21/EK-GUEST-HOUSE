'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from './AppProvider';
export function LangSwitch() {
  const { lang, setLang } = useApp();
  return (
    <div className="lang" role="group" aria-label="Language">
      {[['en', 'EN'], ['am', 'አማ'], ['om', 'OM']].map(([k, l]) => (
        <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)} aria-pressed={lang === k}>{l}</button>
      ))}
    </div>
  );
}
export default function SiteChrome({ children }) {
  const { t, settings } = useApp();
  const path = usePathname() || '';
  const cur = (p) => (path === p || path.startsWith(p + '/') ? 'page' : undefined);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="hdr"><div className="wrap">
        <Link href="/" className="brand" aria-label={settings.name}>
          {settings.logo && <img className="logo-img" src={settings.logo} alt="" width="40" height="40" />}
          {(!settings.logo || settings.logo_show_name !== false) && <span className="logo">{settings.name}</span>}
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/#rooms">{t('nav_rooms')}</Link>
          {settings.gallery?.length > 0 && <Link href="/#gallery">{t('nav_gallery')}</Link>}
          <Link href="/#contact">{t('nav_contact')}</Link>
          <Link href="/booking" aria-current={cur('/booking')}>{t('nav_booking')}</Link>
          <LangSwitch />
        </nav>
      </div></header>
      <main id="main">{children}</main>
      <footer className="ftr"><div className="wrap">© {new Date().getFullYear()} {settings.name}. {t('footer_rights')}</div></footer>
    </>
  );
}
