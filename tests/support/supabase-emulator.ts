/**
 * A local stand-in for a Supabase project, used by end-to-end tests and `npm run dev:cloud`. It runs the real migrations in real
 * Postgres (PGlite) and speaks enough of the Auth, REST-RPC and Realtime protocols for the unmodified supabase-js client.
 * It is a development tool: never expose it to a network.
 */
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { TestDatabase, type Claims } from './database.ts';

const SECRET = randomBytes(32);
const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');
const sign = (claims: object) => { const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64(JSON.stringify(claims)); return `${h}.${p}.${createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; };
function verify(token: string | undefined): (Claims & { session_id: string; exp: number }) | null {
  const [h, p, s] = (token ?? '').split('.');
  if (!h || !p || !s) return null;
  const want = createHmac('sha256', SECRET).update(`${h}.${p}`).digest(), got = Buffer.from(s, 'base64url');
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp * 1000 > Date.now() ? c : null;
}
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function totp(secret: string, at = Date.now()): string {
  let bits = ''; for (const c of secret) bits += BASE32.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

interface Session { userId: string; refresh: string; aal: 'aal1' | 'aal2'; amr: { method: string; timestamp: number }[] }
interface Socket { ws: WebSocket; claims: Claims | null; channels: Map<string, { joinRef: string; bindings: { id: number; table: string; filter?: string }[] }> }

export async function startEmulator(port: number) {
  const db = await TestDatabase.create();
  const tables = (await db.pg.query<{ t: string }>(`select tablename t from pg_publication_tables where pubname = 'supabase_realtime'`)).rows.map((r) => r.t);
  await db.pg.exec(`create table auth.changes (n bigint generated always as identity, tbl text, op text, record jsonb);
    create function auth.capture() returns trigger language plpgsql security definer as $$ begin insert into auth.changes (tbl, op, record) values (tg_table_name, tg_op, to_jsonb(new)); return null; end $$;
    ${tables.map((t) => `create trigger zz_capture after insert or update on public.${t} for each row execute function auth.capture();`).join('\n')}`);
  const sessions = new Map<string, Session>(), codes = new Map<string, { userId: string; challenge: string; redirect: string }>(), outbox: { email: string; link: string }[] = [];
  const sockets = new Set<Socket>();

  const userJson = async (id: string) => {
    const u = (await db.pg.query<{ id: string; email: string; created_at: string }>('select id, email, created_at from auth.users where id = $1', [id])).rows[0];
    if (!u) return null;
    const factors = (await db.pg.query<{ id: string; status: string; friendly_name: string }>('select id, status, friendly_name from auth.mfa_factors where user_id = $1', [id])).rows;
    return { ...u, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, factors: factors.map((f) => ({ ...f, factor_type: 'totp', created_at: u.created_at, updated_at: u.created_at })) };
  };
  const issue = async (sid: string) => {
    const s = sessions.get(sid)!, now = Math.floor(Date.now() / 1000);
    s.refresh = randomBytes(16).toString('hex');
    return { access_token: sign({ sub: s.userId, role: 'authenticated', aud: 'authenticated', aal: s.aal, amr: s.amr, session_id: sid, iat: now, exp: now + 3600 }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: s.refresh, user: await userJson(s.userId) };
  };
  const open = (userId: string, method: string) => { const sid = randomUUID(); sessions.set(sid, { userId, refresh: '', aal: 'aal1', amr: [{ method, timestamp: Math.floor(Date.now() / 1000) }] }); return issue(sid); };

  async function broadcast() {
    const changes = (await db.pg.query<{ tbl: string; op: string; record: Record<string, unknown> }>('with d as (delete from auth.changes returning *) select * from d order by n')).rows;
    for (const c of changes) for (const s of sockets) for (const [topic, ch] of s.channels) {
      const ids = ch.bindings.filter((b) => b.table === c.tbl && (!b.filter || matches(b.filter, c.record))).map((b) => b.id);
      if (!ids.length || !s.claims) continue;
      const key = c.tbl === 'assignment_progress' ? 'assignment_id' : 'id';
      const visible = await (c.tbl === 'student_settings' ? db.query(s.claims, 'select 1 from public.student_settings where student_id = $1 and key = $2', [c.record.student_id, c.record.key])
        : db.query(s.claims, `select 1 from public.${c.tbl} where ${key} = $1`, [c.record[key]])).catch(() => []);
      if (visible.length) s.ws.send(JSON.stringify([ch.joinRef, null, topic, 'postgres_changes', { ids, data: { schema: 'public', table: c.tbl, type: c.op, commit_timestamp: new Date().toISOString(), columns: [], record: c.record, old_record: {}, errors: null } }]));
    }
  }
  const matches = (filter: string, r: Record<string, unknown>) => { const m = /^(\w+)=eq\.(.+)$/.exec(filter); return !!m && String(r[m[1]!]) === m[2]; };

  async function route(req: IncomingMessage, body: Record<string, unknown>, url: URL): Promise<[number, unknown]> {
    const claims = verify(req.headers.authorization?.replace(/^Bearer /, '')), path = url.pathname;
    const live = claims && sessions.has(claims.session_id) ? claims : null;
    if (path === '/__test/user') { const id = await db.addUser(String(body.email), String(body.password)); if (body.mentor) await db.pg.query('select private.make_mentor($1)', [body.email]); return [200, { id }]; }
    if (path === '/__test/link') { const r = await db.pg.query('select private.link_mentor($1, $2)', [body.mentor, body.student]); await broadcast(); return [200, r.rows]; }
    if (path === '/__test/outbox') return [200, outbox];
    if (path === '/__test/sql') return [200, (await db.pg.query(String(body.sql))).rows];
    if (path === '/auth/v1/signup') return [422, { code: 'signup_disabled', error_code: 'signup_disabled', msg: 'Signups not allowed for this instance' }];
    if (path === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const u = (await db.pg.query<{ id: string }>('select id from auth.users where lower(email) = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)', [body.email, body.password])).rows[0];
        return u ? [200, await open(u.id, 'password')] : [400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }];
      }
      if (grant === 'refresh_token') { for (const [sid, s] of sessions) if (s.refresh === body.refresh_token) return [200, await issue(sid)]; return [400, { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }]; }
      if (grant === 'pkce') {
        const c = codes.get(String(body.auth_code)); codes.delete(String(body.auth_code));
        if (!c || createHash('sha256').update(String(body.code_verifier)).digest('base64url') !== c.challenge) return [400, { error_code: 'bad_code_verifier', msg: 'invalid code' }];
        return [200, await open(c.userId, 'recovery')];
      }
    }
    if (path === '/auth/v1/recover') {
      const u = (await db.pg.query<{ id: string }>('select id from auth.users where lower(email) = lower($1)', [body.email])).rows[0];
      if (u) { const code = randomUUID(), redirect = new URL(url.searchParams.get('redirect_to') ?? 'http://localhost'); codes.set(code, { userId: u.id, challenge: String(body.code_challenge), redirect: redirect.href }); redirect.searchParams.set('code', code); outbox.push({ email: String(body.email), link: redirect.href }); }
      return [200, {}];
    }
    if (path.startsWith('/auth/v1/')) {
      if (!live) return [403, { code: 'session_not_found', error_code: 'session_not_found', msg: 'Session not found' }];
      const s = sessions.get(live.session_id)!;
      if (path === '/auth/v1/logout') { const scope = url.searchParams.get('scope') ?? 'global'; for (const [sid, o] of sessions) if (sid === live.session_id ? scope !== 'others' : scope !== 'local' && o.userId === s.userId) sessions.delete(sid); return [204, null]; }
      if (path === '/auth/v1/user' && req.method === 'PUT') { if (body.password && s.aal !== 'aal2' && (await db.pg.query(`select 1 from auth.mfa_factors where user_id = $1 and status = 'verified'`, [s.userId])).rows.length) return [403, { code: 'insufficient_aal', error_code: 'insufficient_aal', msg: 'AAL2 session is required to update email or password when MFA is enabled.' }]; if (body.password) await db.pg.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1`, [s.userId, body.password]); return [200, await userJson(s.userId)]; }
      if (path === '/auth/v1/user') return [200, await userJson(s.userId)];
      if (path === '/auth/v1/factors') {
        const secret = [...randomBytes(32)].map((x) => BASE32[x % 32]).join(''), id = randomUUID();
        await db.pg.query(`insert into auth.mfa_factors (id, user_id, friendly_name, status, secret) values ($1, $2, $3, 'unverified', $4)`, [id, s.userId, body.friendly_name ?? '', secret]);
        return [200, { id, type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/></svg>', secret, uri: `otpauth://totp/x?secret=${secret}` } }];
      }
      const f = /^\/auth\/v1\/factors\/([0-9a-f-]+)(\/challenge|\/verify)?$/.exec(path);
      if (f) {
        const factor = (await db.pg.query<{ secret: string }>('select secret from auth.mfa_factors where id = $1 and user_id = $2', [f[1], s.userId])).rows[0];
        if (!factor) return [404, { error_code: 'mfa_factor_not_found', msg: 'not found' }];
        if (req.method === 'DELETE') { await db.pg.query('delete from auth.mfa_factors where id = $1', [f[1]]); return [200, { id: f[1] }]; }
        if (f[2] === '/challenge') return [200, { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }];
        if (![0, -30_000].some((d) => totp(factor.secret, Date.now() + d) === body.code)) return [422, { error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }];
        await db.pg.query(`update auth.mfa_factors set status = 'verified' where id = $1`, [f[1]]);
        s.aal = 'aal2'; s.amr.push({ method: 'totp', timestamp: Math.floor(Date.now() / 1000) });
        return [200, await issue(live.session_id)];
      }
    }
    const fn = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(path);
    if (fn) {
      // PostgREST verifies the token only; a signed-out session therefore still works until the token expires.
      if (req.headers.authorization && !claims && !/^Bearer test-/.test(req.headers.authorization)) return [401, { code: 'PGRST301', message: 'JWT invalid' }];
      try { const r = await db.rpc(claims, fn[1]!, body); await broadcast(); return [200, r ?? null]; }
      catch (e) { const err = e as { code?: string; message: string }; return [err.code === '42501' ? 403 : 400, { code: err.code ?? 'XX000', message: err.message, details: null, hint: null }]; }
    }
    return [404, { message: 'not emulated' }];
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization, apikey, content-type, x-client-info, prefer, x-supabase-api-version, accept-profile, content-profile, x-retry-count'); res.setHeader('access-control-allow-methods', '*, GET, POST, PUT, PATCH, DELETE');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    try {
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
      const [status, out] = await route(req, chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}, new URL(req.url!, 'http://x'));
      res.writeHead(status, { 'content-type': 'application/json' }).end(status === 204 ? undefined : JSON.stringify(out));
    } catch (e) { res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ message: String(e) })); }
  });
  const wss = new WebSocketServer({ server, path: '/realtime/v1/websocket' });
  wss.on('connection', (ws) => {
    const s: Socket = { ws, claims: null, channels: new Map() };
    sockets.add(s); ws.on('close', () => sockets.delete(s));
    ws.on('message', (raw) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw));
      const reply = (response: unknown) => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
      if (payload?.access_token) s.claims = verify(payload.access_token);
      if (event === 'phx_join') {
        const bindings = (payload.config?.postgres_changes ?? []).map((b: { table: string; filter?: string }, i: number) => ({ ...b, id: i + 1 }));
        s.channels.set(topic, { joinRef, bindings }); reply({ postgres_changes: bindings });
        ws.send(JSON.stringify([joinRef, null, topic, 'system', { status: 'ok', extension: 'postgres_changes', message: 'Subscribed to PostgreSQL', channel: topic.replace('realtime:', '') }]));
      } else if (event === 'phx_leave') { s.channels.delete(topic); reply({}); } else if (event === 'heartbeat') reply({});
    });
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return { db, close: () => new Promise<void>((r) => { wss.close(); server.close(() => r()); server.closeAllConnections(); }) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.EMULATOR_PORT ?? 54399);
  await startEmulator(port);
  console.log(`emulator ready on http://127.0.0.1:${port}`);
}
