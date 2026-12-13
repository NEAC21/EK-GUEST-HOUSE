import './globals.css';
import { AppProvider } from '@/components/AppProvider';
import { getSettings, DEFAULTS } from '@/lib/settings';
import { themeVars } from '@/lib/theme';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
const color = (c, f) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : f);
async function load() { try { return await getSettings(); } catch { return DEFAULTS; } }
export async function generateMetadata() {
  const s = await load();
  const share = s.hero_image || s.logo;
  return {
    title: s.name, description: s.tagline,
    ...(s.logo ? { icons: { icon: s.logo, apple: s.logo } } : {}),
    openGraph: { title: s.name, description: s.tagline, type: 'website', ...(share ? { images: [share] } : {}) },
  };
}
export default async function RootLayout({ children }) {
  const s = await load();
  const { css, deepHex } = themeVars(color(s.brand_color, DEFAULTS.brand_color), color(s.accent_color, DEFAULTS.accent_color));
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={deepHex} />
        <meta name="color-scheme" content="dark" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Hanken+Grotesk:wght@400;500;600&family=Noto+Sans+Ethiopic:wght@400;600&family=Noto+Serif+Ethiopic:wght@400;600&display=swap" rel="stylesheet" />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body><AppProvider settings={s}>{children}</AppProvider></body>
    </html>
  );
}
