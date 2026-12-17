import { DatabaseSync } from "node:sqlite";

const SCHEMA = `
create table if not exists meta (
  key text primary key,
  value text not null
);
create table if not exists pools (
  id integer primary key,
  name text not null,
  kind integer not null,
  goal integer not null,
  stake text not null,
  opens_at integer not null,
  closes_at integer not null,
  settles_at integer not null,
  fee_bps integer not null,
  committed integer not null,
  finished integer not null,
  swept integer not null
);
create table if not exists schedule (
  day text not null,
  template text not null,
  pool_id integer not null,
  primary key (day, template)
);
create table if not exists entries (
  pool_id integer not null,
  address text not null,
  state text not null check (state in ('committed', 'finished', 'paid')),
  paid text,
  committed_at integer,
  updated_at integer not null,
  primary key (pool_id, address)
);
create table if not exists devices (
  address text primary key,
  public_key text not null,
  linked_at integer not null,
  last_seen integer,
  attest_key_id text,
  attest_public_key text,
  attest_counter integer not null default 0
);
create table if not exists challenges (
  challenge text primary key,
  expires_at integer not null
);
create table if not exists pairings (
  id text primary key,
  secret_hash text not null,
  address text not null,
  expires_at integer not null,
  session_token text,
  confirmed_at integer
);
create table if not exists sessions (
  token_hash text primary key,
  address text not null,
  expires_at integer not null
);
create table if not exists progress (
  pool_id integer not null,
  address text not null,
  meters integer not null,
  steps integer not null,
  updated_at integer not null,
  primary key (pool_id, address)
);
create table if not exists proofs (
  id integer primary key autoincrement,
  pool_id integer not null,
  address text not null,
  nonce text not null unique,
  meters integer not null,
  steps integer not null,
  started_at integer not null,
  ended_at integer not null,
  accepted integer not null,
  reason text,
  tx_hash text,
  created_at integer not null
);
create table if not exists faucet (
  address text not null,
  asset text not null,
  at integer not null,
  primary key (address, asset)
);
create unique index if not exists proofs_accepted on proofs (pool_id, address) where accepted = 1;
`;

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = on;");
  db.exec(SCHEMA);
  // Databases created before App Attest support.
  addColumn(db, "devices", "attest_key_id", "text");
  addColumn(db, "devices", "attest_public_key", "text");
  addColumn(db, "devices", "attest_counter", "integer not null default 0");
  return db;
}

function addColumn(db: Db, table: string, column: string, type: string) {
  const columns = db.prepare(`pragma table_info(${table})`).all() as { name: string }[];
  if (!columns.some((c) => c.name === column)) db.exec(`alter table ${table} add column ${column} ${type}`);
}

export function getMeta(db: Db, key: string): string | undefined {
  const row = db.prepare("select value from meta where key = ?").get(key) as { value: string } | undefined;
  return row?.value;
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare("insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").run(key, value);
}

export function now(): number {
  return Math.floor(Date.now() / 1000);
}
