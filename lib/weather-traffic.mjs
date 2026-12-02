// Shared weather traffic controls. This module is outside api/ so it is not a function.
export const ACCESS_HOURLY_LIMIT = Number(process.env.ACCESS_HOURLY_LIMIT || 1000);
export const IP_HOURLY_LIMIT = Number(process.env.IP_HOURLY_LIMIT || 600);
const environment = ['production','preview'].includes(process.env.VERCEL_ENV) ? process.env.VERCEL_ENV : 'development';
export const dayKey = () => new Date().toISOString().slice(0,10);
export const hourKey = () => new Date().toISOString().slice(0,13).replace('T',':');
export const normaliseCode = code => typeof code === 'string' && /^[A-Za-z0-9-]{4,20}$/.test(code) ? code.toUpperCase() : '';
export function clientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    return typeof forwarded === 'string' && forwarded ? forwarded.split(',')[0].trim().slice(0,64) : req.socket?.remoteAddress || 'unknown';
}
export async function identify(kv, req) {
    const code = normaliseCode(req.headers['x-access-code']);
    const user = code ? await kv.get('efb:users:' + code) : null;
    return user?.active === true ? code : '';
}
const CAP_SCRIPT = "local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n>=tonumber(ARGV[1]) then return {0,n} end; n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],7200) end; return {1,n}";
async function cap(kv, key, limit, scope) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid rate-limit configuration');
    const result = await kv.eval(CAP_SCRIPT,[key],[limit]);
    if (!Array.isArray(result) || result.length !== 2) throw new Error('Rate-limit store unavailable');
    return { allowed:Number(result[0])===1, count:Number(result[1]), limit, by:scope };
}
// Retain legacy counter keys and limits. The authenticated user cap is global.
// Anonymous requests use the IP cap on every request. Authenticated cache misses
// use the same IP cap; authenticated cache hits do not consume upstream capacity.
export async function admit(kv, code, ip) {
    return code ? cap(kv,'efb:ratelimit:user:'+code+':'+hourKey(),ACCESS_HOURLY_LIMIT,'user') :
        cap(kv,'efb:ratelimit:ip:'+ip+':'+hourKey(),IP_HOURLY_LIMIT,'ip');
}
export async function admitUpstream(kv, code, ip) {
    return code ? cap(kv,'efb:ratelimit:ip:'+ip+':'+hourKey(),IP_HOURLY_LIMIT,'ip') : {allowed:true};
}
export async function countAttempt(kv, code) {
    if (!code) return;
    const key = 'efb:users:'+code+':calls:'+dayKey();
    try { await kv.pipeline().incr(key).expire(key,172800).exec(); } catch(e) { console.warn('[Traffic] Attempt counter unavailable'); }
}
export async function recordOutcome(kv, route, outcome) {
    const key = 'efb:traffic:v2:'+dayKey()+':'+environment+':'+route;
    try { await kv.pipeline().hincrby(key,outcome,1).expire(key,172800).exec(); }
    catch(e) { console.warn('[Traffic] Outcome counter unavailable'); }
}
export function rejectLimit(res, rl) {
    const retryAt=(Math.floor(Date.now()/3600000)+1)*3600000;
    const retryAfter=Math.max(1,Math.ceil((retryAt-Date.now())/1000));
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Retry-After',String(retryAfter));
    console.warn('[RateLimit]', JSON.stringify({environment,scope:rl.by,count:rl.count,limit:rl.limit}));
    return res.status(429).json({error:'Weather request rate limit exceeded ('+rl.by+').',code:'WEATHER_RATE_LIMIT',scope:rl.by,limit:rl.limit,retryAfter,retryAt:new Date(retryAt).toISOString()});
}
export const WEATHER_TTL = Object.freeze({station:3600,metar:60,taf:180});
export function cacheableWeather(type, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.error || data._offline || data._stale || data._efbOffline) return false;
    if (type==='station') return typeof data.icao==='string' && Number.isFinite(data.latitude) && Number.isFinite(data.longitude);
    if (type==='metar' || type==='taf') return typeof data.raw==='string' && data.raw.length>0 && Number.isFinite(Date.parse(data.time?.dt));
    if (type==='atis') return typeof data.raw==='string' && data.raw.length>0 && typeof data.source==='string';
    return false;
}
export function trafficError(status,code,message) {
    return Object.assign(new Error(message),{status,code});
}
const RELEASE_SCRIPT = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
const sleep = ms => new Promise(r=>setTimeout(r,ms));
// Distributed single-flight: only the lock owner calls the upstream service.
// A follower waits briefly for the result, otherwise receives a retryable 503.
// Lock expiry is longer than a normal upstream call; compare-and-delete avoids
// releasing a different invocation's lock. No stale cache is returned.
export async function sharedWeather(kv, type, station, ttl, load) {
    if (!ttl) return {data:await load(),hit:false};
    const key='efb:weather:v2:'+type+':'+station;
    const read=async()=>{ const item=await kv.get(key); return cacheableWeather(type,item) ? item : null; };
    const existing=await read();
    if (existing) return {data:existing,hit:true};
    const lock=key+':lock';
    const token=Date.now()+'-'+Math.random().toString(36).slice(2);
    const acquired=await kv.set(lock,token,{nx:true,ex:120});
    if (!acquired) {
        for (let i=0;i<5;i++) { await sleep(300); const item=await read(); if(item) return {data:item,hit:true}; }
        throw trafficError(503,'WEATHER_BUSY','Weather refresh already in progress. Try again shortly.');
    }
    try {
        const again=await read();
        if (again) return {data:again,hit:true};
        const data=await load();
        if (cacheableWeather(type,data)) {
            const clean={...data}; delete clean._meta; delete clean._diag;
            try { await kv.set(key,clean,{ex:ttl}); } catch(e) { console.warn('[Weather cache] Write failed'); }
        }
        return {data,hit:false};
    } finally {
        try { await kv.eval(RELEASE_SCRIPT,[lock],[token]); } catch(e) { console.warn('[Weather cache] Lock release failed; TTL applies'); }
    }
}
