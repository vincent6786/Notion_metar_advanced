import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';
import crypto from 'crypto';

const kv = dbCounted(new Redis({
  url: process.env.KV_REST_API_URL,
  token: process.env.KV_REST_API_TOKEN,
}));

const BYPASS_COOKIE = 'efb_bypass';
const FAIL_LIMIT = 10;

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getIp(req) {
  const vf = req.headers['x-vercel-forwarded-for'];
  if (vf) return String(vf).split(',')[0].trim();
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

async function isLockedOut(ip) {
  try {
    const count = await kv.get(`efb:ratelimit:passcode:${ip}`);
    return (parseInt(count, 10) || 0) >= FAIL_LIMIT;
  } catch (e) {
    console.error('[Status] Rate limit check failed:', e.message);
    return false;
  }
}

async function recordFailure(ip) {
  const key = `efb:ratelimit:passcode:${ip}`;
  try {
    const count = await kv.incr(key);
    if (count === 1) await kv.expire(key, 3600);
  } catch (e) {
    console.error('[Status] Rate limit increment failed:', e.message);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const BYPASS_KEY = process.env.MAINTENANCE_BYPASS_KEY;
  const ADMIN_CODE = process.env.ADMIN_PASSCODE;

  if (req.method === 'POST') {
    const ip = getIp(req);
    if (await isLockedOut(ip)) {
      return res.status(429).json({ ok: false, error: 'Too many attempts' });
    }
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const code = body && body.code;
    if (!ADMIN_CODE || !safeEqual(ADMIN_CODE, code)) {
      await recordFailure(ip);
      return res.status(401).json({ ok: false });
    }
    if (BYPASS_KEY) {
      res.setHeader('Set-Cookie',
        `${BYPASS_COOKIE}=${BYPASS_KEY}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200`);
    }
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const hasBypass = !!BYPASS_KEY && (req.headers.cookie || '')
    .split(';')
    .some(c => c.trim() === `${BYPASS_COOKIE}=${BYPASS_KEY}`);

  // Maintenance: the MAINTENANCE_MODE env var, or the switch in the admin console (efb:config:maintenance).
  let flag = null;
  try { flag = await kv.get('efb:config:maintenance'); } catch (e) { console.error('[Status] maintenance flag read failed:', e.message); }
  const on = process.env.MAINTENANCE_MODE === 'true' || !!(flag && flag.on);
  res.status(200).json({
    maintenance: on && !hasBypass,
    message: on && flag && flag.on && flag.message ? String(flag.message) : undefined,
    env: process.env.VERCEL_ENV || 'development'
  });
}
