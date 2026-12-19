'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppProvider';
import { api, todayStr, addDays } from '@/lib/client';
import { parseMap } from '@/lib/map';
import PhotoGrid from '@/components/PhotoGrid';

const ICONS = {
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
};
function Icon({ d }) {
  return <svg className="ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function Gallery({ photos, alt, empty }) {
  const [i, setI] = useState(0);
  if (!photos?.length) return <div className="ph" title={empty}>{(alt || '?')[0]}</div>;
  return (
    <div className="gal">
      <img src={photos[i]} alt={alt} loading="lazy" decoding="async" />
      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map((p, k) => (
            <button key={p} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Photo ${k + 1}`}><img src={p} alt="" /></button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const { t, tr, settings } = useApp();
  const [inD, setIn] = useState(''), [outD, setOut] = useState(''), [guests, setGuests] = useState(2);
  const [types, setTypes] = useState(null), [searched, setSearched] = useState(false), [err, setErr] = useState('');
  const today = todayStr();
  const map = parseMap(settings.map_url, settings.address);
  const load = async (q = '') => { try { setTypes((await api('/api/availability' + q)).types); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); }, []);
  const search = async (e) => {
    e.preventDefault(); setErr('');
    if (!inD || !outD || outD <= inD) { setErr(t('pick_dates')); return; }
    await load(`?in=${inD}&out=${outD}&guests=${guests}`); setSearched(true);
    document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' });
  };
  const onIn = (v) => { setIn(v); if (!outD || outD <= v) setOut(addDays(v, 1)); };
  const amenities = [...new Set((types || []).flatMap((r) => r.amenities || []))].slice(0, 12);
  const bg = settings.hero_image ? { '--hero-img': `url("${settings.hero_image}")` } : undefined;

  return (
    <>
      <section className="hero" style={bg}>
        <div className="wrap">
          <h1>{settings.name}</h1>
          <p>{settings.tagline}</p>
          {(settings.address || settings.check_in_time) && (
            <div className="hero-meta">
              {settings.address && <span className="chip glass-chip"><Icon d={ICONS.pin} />{settings.address}</span>}
              {settings.check_in_time && <span className="chip glass-chip"><Icon d={ICONS.clock} />{t('check_in')} {settings.check_in_time}</span>}
            </div>)}
          <form className="dock" onSubmit={search}>
            <div><label htmlFor="ci">{t('check_in')}</label><input id="ci" type="date" min={today} value={inD} onChange={(e) => onIn(e.target.value)} /></div>
            <div><label htmlFor="co">{t('check_out')}</label><input id="co" type="date" min={inD ? addDays(inD, 1) : today} value={outD} onChange={(e) => setOut(e.target.value)} /></div>
            <div><label htmlFor="gs">{t('guests')}</label>
              <select id="gs" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></div>
            <button className="btn gold">{t('search')}</button>
          </form>
        </div>
      </section>
      <div className="dock-gap" />
      <div className="wrap">
        {err && <p className="err">{err}</p>}
        <section id="rooms" className="sec" style={{ paddingTop: 24 }}>
          <h2>{t('rooms_title')}</h2>
          {!types && <div className="rooms">{[0, 1].map((k) => <div className="skeleton" key={k} style={{ height: 320, borderRadius: 26 }} />)}</div>}
          {amenities.length > 0 && <div className="amenity-strip"><b>{t('amenities_title')}</b>{amenities.map((a) => <span className="chip" key={a}>{a}</span>)}</div>}
          {types && searched && !types.some((x) => x.available > 0) && <p>{t('no_rooms')}</p>}
          <div className="rooms">
            {(types || []).map((r) => {
              const n = r.available;
              const q = `?type=${r.id}&in=${inD}&out=${outD}&guests=${guests}`;
              return (
                <article className="room" key={r.id}>
                  <Gallery photos={r.photos} alt={tr(r.name)} empty={t('no_photo')} />
                  <div className="body">
                    <h3>{tr(r.name)}</h3>
                    <p className="muted" style={{ margin: 0 }}>{tr(r.description)}</p>
                    <div className="chips">
                      <span className="chip">{t('capacity', { n: r.capacity })}</span>
                      {(r.amenities || []).map((a) => <span className="chip" key={a}>{a}</span>)}
                    </div>
                    <div className="row">
                      <div className="price"><small>{t('from')} </small>{Number(r.price_per_night).toLocaleString()} ETB <small>{t('per_night')}</small></div>
                      {searched && n !== null && (n > 0
                        ? <span className={'tag' + (n <= 2 ? ' low' : '')}>{t('left', { n })}</span>
                        : <span className="tag out">{t('sold_out')}</span>)}
                    </div>
                    {searched && n > 0
                      ? <Link className="btn" href={'/book' + q}>{t('book_now')}</Link>
                      : !searched ? <a className="btn ghost" href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); document.getElementById('ci')?.focus(); }}>{t('pick_dates')}</a> : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        {settings.gallery?.length > 0 && (
          <section id="gallery" className="sec">
            <h2>{t('gallery_title')}</h2>
            <PhotoGrid photos={settings.gallery} alt={settings.name} />
          </section>)}
        <section id="contact" className="sec">
          <h2>{t('contact_title')}</h2>
          <div className="contact">
            <div className="card contact-list">
              {settings.address && <p><Icon d={ICONS.pin} />{settings.address}</p>}
              {settings.email && <p><Icon d={ICONS.mail} /><a href={`mailto:${settings.email}`}>{settings.email}</a></p>}
              {(settings.check_in_time || settings.check_out_time) && <p><Icon d={ICONS.clock} />{settings.check_in_time} / {settings.check_out_time}</p>}
              {(settings.contacts || []).map((c, i) => {
                const href = c.type === 'email' ? `mailto:${c.value}` : c.type === 'telegram' ? `https://t.me/${c.value}` : c.type === 'whatsapp' ? `https://wa.me/${c.value.replace(/\D/g, '')}` : `tel:${c.value.replace(/[^\d+]/g, '')}`;
                const ext = c.type === 'telegram' || c.type === 'whatsapp';
                return <p key={i}><Icon d={c.type === 'email' ? ICONS.mail : ICONS.phone} />{c.label && <b>{c.label}: </b>}<a href={href} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{c.type === 'telegram' ? '@' + c.value : c.value}</a></p>;
              })}
              {settings.phone && <p style={{ marginTop: 18 }}><a className="btn gold" href={`tel:${settings.phone}`}>{t('call_us')}: {settings.phone}</a></p>}
            </div>
            {map && (
              <div>
                {map.embed && <iframe src={map.embed} loading="lazy" title="Map" />}
                {map.open && <p><a className="btn ghost" href={map.open} target="_blank" rel="noopener noreferrer">{t('directions')}</a></p>}
              </div>)}
          </div>
        </section>
      </div>
    </>
  );
}
