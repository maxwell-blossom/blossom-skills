// Shared helpers for the Blossom Skills functions.
import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Environment URLs; mirrors config.py. BLOSSOM_ENV takes web-app's NEXT_PUBLIC_ENV values (DEV, STAGING, PROD default);
// APP_ORIGIN / BASE_PATH / SITE_URL override.
const APP_ORIGINS = { DEV: 'https://dev.blossomsocial.com', STAGING: 'https://staging.blossomsocial.com', PROD: 'https://www.blossomsocial.com' };
export const ENV = (process.env.BLOSSOM_ENV || 'PROD').trim().toUpperCase();
if (!APP_ORIGINS[ENV]) throw new Error(`BLOSSOM_ENV must be one of ${Object.keys(APP_ORIGINS).join(', ')}, got '${ENV}'`);
export const APP = (process.env.APP_ORIGIN || APP_ORIGINS[ENV]).replace(/\/$/, '');
// Public base URL: the Blossom web app proxies <APP>/skills/* to this site.
export const SITE = (process.env.SITE_URL || APP + (process.env.BASE_PATH || '/skills')).replace(/\/$/, '');
// This deploy's own Netlify host, used where going through the web app's proxy would loop. URL is always the
// production host, so branch deploys (develop) use DEPLOY_PRIME_URL instead.
export const HOST = ((process.env.CONTEXT !== 'production' && process.env.DEPLOY_PRIME_URL) || process.env.URL || 'https://blossom-skills.netlify.app').replace(/\/$/, '');
// The signed-in Blossom user, from the token the web app's identity endpoint signs with SKILLS_IDENTITY_SECRET
// (HS256 JWT, 10 minutes). Blossom user ids are public, so a bare id from the page is never trusted.
// Returns {userId, username, email, tags} or null; a missing secret rejects everything. tags is null when the token predates them.
export function identity(token) {
  const key = process.env.SKILLS_IDENTITY_SECRET;
  if (!key || typeof token !== 'string') return null;
  try {
    const [h, p, mac] = token.split('.');
    if (!h || !p || !mac) return null;
    const expect = createHmac('sha256', key).update(`${h}.${p}`).digest('base64url');
    if (mac.length !== expect.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (c.iss !== 'blossom-web' || c.aud !== 'blossom-skills' || !(c.exp > Date.now() / 1000)) return null;
    if (typeof c.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(c.sub)) return null;
    return { userId: c.sub, username: typeof c.username === 'string' ? c.username : null, email: typeof c.email === 'string' ? c.email : null, tags: blossomTags(c.tags) };
  } catch { return null; }
}
export const TAKE = 0.20;
const blossomTags = (t) => Array.isArray(t) ? t.filter(x => typeof x === 'string' && /^[A-Z0-9_]{1,40}$/.test(x)).slice(0, 16) : null;
// The creator's Blossom profile tags, refreshed whenever they publish or edit, so a tag gained or lost on Blossom follows.
export async function syncTags(sb, handle, me) {
  if (!me?.tags) return;
  await sb.from('creators').update({ tags: me.tags }).eq('handle', handle);
}

export function db() {
  // SUPABASE_URL first: SUPABASE_DATABASE_URL is set for every context by Netlify's Supabase extension, so branch deploys override it here.
  const url = process.env.SUPABASE_URL || process.env.SUPABASE_DATABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured (SUPABASE_DATABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
  return createClient(url, key, { auth: { persistSession: false } });
}
export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}
export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
export const bad = (msg, status = 400) => json({ error: msg }, status);

// Download tokens: HMAC of "<skill>:<email>:<exp>" with the site's secret. No DB round-trip to verify.
function secret() { return process.env.DOWNLOAD_SECRET || process.env.SUPABASE_JWT_SECRET || process.env.STRIPE_SECRET_KEY; }
export function sign(skill, email, days = 365) {
  const exp = Math.floor(Date.now() / 1000) + days * 86400;
  const payload = `${skill}:${email.toLowerCase()}:${exp}`;
  const mac = createHmac('sha256', secret()).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + mac;
}
export function verify(token) {
  try {
    const [p, mac] = token.split('.');
    const payload = Buffer.from(p, 'base64url').toString();
    const expect = createHmac('sha256', secret()).update(payload).digest('base64url');
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
    const [skill, email, exp] = payload.split(':');
    if (Number(exp) < Date.now() / 1000) return null;
    return { skill, email };
  } catch { return null; }
}
export const money = (p) => Math.round(Number(p) * 100);
export function planPrice(price, plan) {
  if (plan === 'once' && price.once) return money(price.once);
  if (plan === 'monthly' && price.monthly) return money(price.monthly);
  if (plan === 'yearly' && price.yearly) return money(price.yearly);
  return null;
}
