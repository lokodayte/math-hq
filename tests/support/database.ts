import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

/** The parts of a Supabase project that the migrations rely on: API roles, the auth schema and the realtime publication. */
const PLATFORM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema extensions;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, encrypted_password text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, friendly_name text, status text not null, secret text);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  -- Supabase grants new objects in public to the API roles by default; the migrations must withstand that.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
`;

export interface Claims { sub: string; aal?: 'aal1' | 'aal2'; amr?: { method: string; timestamp: number }[]; [k: string]: unknown }

export class TestDatabase {
  pg: PGlite;
  constructor(pg: PGlite) { this.pg = pg; }
  static async create(): Promise<TestDatabase> {
    const pg = await PGlite.create({ extensions: { pgcrypto } });
    await pg.exec(PLATFORM);
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    for (const file of readdirSync(dir).sort()) await pg.exec(readFileSync(new URL(file, dir), 'utf8'));
    return new TestDatabase(pg);
  }
  /** Runs as an API role with verified claims, exactly how PostgREST executes a request. */
  as<T>(claims: Claims | null, run: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims ? JSON.stringify({ role: 'authenticated', ...claims }) : '']);
      await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`);
      return run(tx);
    }) as Promise<T>;
  }
  async query<T>(claims: Claims | null, sql: string, params: unknown[] = []): Promise<T[]> {
    return this.as(claims, async (tx) => (await tx.query<T>(sql, params)).rows);
  }
  /** Calls a database function with named arguments. */
  async rpc<T = Record<string, unknown>>(claims: Claims | null, fn: string, args: Record<string, unknown> = {}): Promise<T> {
    if (!/^[a-z_]+$/.test(fn)) throw new Error('bad function name');
    const names = Object.keys(args);
    if (names.some((n) => !/^[a-z_]+$/.test(n))) throw new Error('bad argument name');
    const values = names.map((n) => { const v = args[n]; return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : fn === 'sync_push' && n === 'p_items' ? JSON.stringify(v) : v; });
    const rows = await this.query<{ r: T }>(claims, `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) r`, values);
    return rows[0]?.r as T;
  }
  async addUser(email: string, password: string = randomUUID()): Promise<string> {
    const r = await this.pg.query<{ id: string }>(`insert into auth.users (email, encrypted_password) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 4))) returning id`, [email, password]);
    return r.rows[0]!.id;
  }
}
