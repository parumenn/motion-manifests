const { Pool } = require('pg');

const SCHEMA = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE TABLE IF NOT EXISTS users(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  deleted_at timestamptz);
CREATE TABLE IF NOT EXISTS email_codes(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL,
  code_hash text NOT NULL,
  purpose text NOT NULL DEFAULT 'login',
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_email_codes_email ON email_codes(email, created_at DESC);
CREATE TABLE IF NOT EXISTS sessions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text UNIQUE NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  user_agent text);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_set_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pwa_installed_at timestamptz;
CREATE TABLE IF NOT EXISTS trusted_devices(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash text UNIQUE NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices(user_id);
CREATE TABLE IF NOT EXISTS password_setup_tokens(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash text UNIQUE NOT NULL,
  purpose text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_password_setup_tokens_user ON password_setup_tokens(user_id);
CREATE TABLE IF NOT EXISTS auth_failures(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_auth_failures_email ON auth_failures(email, kind, created_at DESC);
CREATE TABLE IF NOT EXISTS passkeys(
  credential_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz);
CREATE TABLE IF NOT EXISTS canonical_products(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jan text, asin text, rakuten_key text, name text, brand text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_jan ON canonical_products(jan) WHERE jan IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_asin ON canonical_products(asin) WHERE asin IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_rakuten ON canonical_products(rakuten_key) WHERE rakuten_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS product_refs(
  tenant text NOT NULL, product_id text NOT NULL,
  canonical_id uuid REFERENCES canonical_products(id),
  PRIMARY KEY(tenant, product_id));
CREATE TABLE IF NOT EXISTS likes(
  user_id uuid NOT NULL REFERENCES users(id),
  tenant text NOT NULL, product_id text NOT NULL,
  canonical_id uuid REFERENCES canonical_products(id),
  notify boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, tenant, product_id));
CREATE INDEX IF NOT EXISTS idx_likes_product ON likes(tenant, product_id);
CREATE INDEX IF NOT EXISTS idx_likes_canonical ON likes(canonical_id);
CREATE TABLE IF NOT EXISTS price_watches(
  tenant text NOT NULL, product_id text NOT NULL,
  canonical_id uuid REFERENCES canonical_products(id),
  baseline_price int, last_price int, in_stock boolean,
  last_checked_at timestamptz, last_notified_at timestamptz,
  PRIMARY KEY(tenant, product_id));
CREATE TABLE IF NOT EXISTS notifications(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL, tenant text, product_id text, payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS view_history(
  user_id uuid NOT NULL REFERENCES users(id),
  tenant text NOT NULL, product_id text NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notify boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS price_history(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant text NOT NULL, product_id text NOT NULL,
  price int NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_price_history_product ON price_history(tenant, product_id, checked_at DESC);
CREATE TABLE IF NOT EXISTS follows(
  user_id uuid NOT NULL REFERENCES users(id),
  tenant text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, tenant));
CREATE INDEX IF NOT EXISTS idx_follows_tenant ON follows(tenant);
CREATE TABLE IF NOT EXISTS known_posts(
  tenant text NOT NULL, post_id text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant, post_id));
CREATE TABLE IF NOT EXISTS webauthn_challenges(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id),
  challenge_hash text NOT NULL,
  purpose text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
-- Visitor traffic for the public poster pages (itemhiroba), written by
-- src/traffic.js and exposed on the log platform as index=go. Field set
-- mirrors the blog platform's view_events (J-165). kind is 'view'
-- (poster page render) or 'click' (purchase link; product_* / via /
-- target_host are click-only). This is NOT the login-user
-- view_history table above — that one stays as-is.
-- Retention (blog platform policy): raw IPs are kept for 90 days,
-- then rounded (IPv4 /24, IPv6 /64); rows are kept for one year in
-- total. The rounding/purge job is separate from this schema.
CREATE TABLE IF NOT EXISTS view_events(
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  slug text NOT NULL,
  path text NOT NULL DEFAULT '',
  product_code text,
  product_name text,
  via text,
  target_host text,
  referrer text,
  referrer_host text NOT NULL DEFAULT '',
  user_agent text,
  ip text,
  device text NOT NULL DEFAULT '',
  visitor_id text,
  source_class text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_view_events_created_at ON view_events(created_at);
CREATE INDEX IF NOT EXISTS idx_view_events_slug_created ON view_events(slug, created_at DESC);
`;

async function migrate(pool) {
  await pool.query(SCHEMA);
}

function createPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL });
}

module.exports = { createPool, migrate, SCHEMA };
