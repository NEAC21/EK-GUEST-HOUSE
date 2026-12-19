import { db } from './supabase';
export const DEFAULTS = {
  name: 'REST Guest House', tagline: 'A quiet place to stay.',
  phone: '', email: '', contacts: [], address: '', map_url: '', hero_image: '', logo: '', logo_show_name: true, gallery: [],
  brand_color: '#0F3D36', accent_color: '#B38B4D',
  check_in_time: '14:00', check_out_time: '11:00',
  hold_minutes: 30, review_hold_hours: 12, refund_percent: 80, refund_hours: 48,
  // Where guests send their payment: [{ bank: 'telebirr', account: '09...', holder: 'Name' }]
  payment_accounts: [],
};
export async function getSettings() {
  const { data } = await db().from('settings').select('data').eq('id', 1).maybeSingle();
  return { ...DEFAULTS, ...(data?.data || {}) };
}
