// POST {mcp, action, identity?, ref?} — logs an outbound click on an MCP page (Get it on fiscal.ai, Connect at <broker>, docs ↗).
// Fire-and-forget from the page (sendBeacon); never blocks the click. Counts people, not hits: viewer is the Blossom user id
// when signed in, otherwise a salted hash of IP + browser, never stored raw (same rule as downloads).
import { createHash } from 'node:crypto';
import { db, json, bad, identity } from './_lib.mjs';
export default async (req) => {
  if (req.method !== 'POST') return bad('POST only', 405);
  const b = await req.json().catch(() => ({}));
  const mcp = String(b.mcp || '').replace(/[^a-z0-9-]/g, '').slice(0, 64);
  const action = String(b.action || '').replace(/[^a-z_]/g, '').slice(0, 24);
  if (!mcp || !action) return bad('mcp and action are required');
  const me = identity(b.identity);
  const ip = (req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const device = 'd:' + createHash('sha256').update(`${ip}|${req.headers.get('user-agent') || ''}|${process.env.SKILLS_IDENTITY_SECRET || ''}`).digest('base64url').slice(0, 24);
  const referrer = String(b.ref || '').slice(0, 200) || null;
  const { error } = await db().from('clicks').insert({ mcp, action, viewer: me ? 'u:' + me.userId : device, referrer });
  if (error) return bad(error.message, 500);
  return json({ ok: true });
};
