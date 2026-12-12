// Ordered schema migrations. Never edit a migration that has been deployed:
// add a new one with the next version number instead.

module.exports = [
  {
    version: 1,
    name: 'admin_users_sessions_audit',
    up: `
      CREATE TABLE admin_users (
        id                 serial PRIMARY KEY,
        email              text NOT NULL,
        name               text NOT NULL DEFAULT '',
        role               text NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'staff')),
        password_hash      text NOT NULL,
        totp_secret_enc    text,
        totp_enabled       boolean NOT NULL DEFAULT false,
        totp_last_counter  bigint,
        failed_logins      integer NOT NULL DEFAULT 0,
        locked_until       timestamptz,
        disabled           boolean NOT NULL DEFAULT false,
        must_change_password boolean NOT NULL DEFAULT false,
        last_login_at      timestamptz,
        last_login_ip      text,
        created_at         timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX admin_users_email_key ON admin_users (lower(email));

      CREATE TABLE admin_sessions (
        id_hash       text PRIMARY KEY,
        user_id       integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
        csrf_token    text NOT NULL,
        mfa_passed    boolean NOT NULL DEFAULT false,
        ip            text,
        user_agent    text,
        created_at    timestamptz NOT NULL DEFAULT now(),
        last_seen_at  timestamptz NOT NULL DEFAULT now(),
        expires_at    timestamptz NOT NULL
      );
      CREATE INDEX admin_sessions_user_idx ON admin_sessions (user_id);
      CREATE INDEX admin_sessions_expires_idx ON admin_sessions (expires_at);

      CREATE TABLE audit_log (
        id          bigserial PRIMARY KEY,
        user_id     integer REFERENCES admin_users(id) ON DELETE SET NULL,
        actor_email text,
        action      text NOT NULL,
        target      text,
        details     jsonb NOT NULL DEFAULT '{}'::jsonb,
        ip          text,
        user_agent  text,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);
      CREATE INDEX audit_log_user_idx ON audit_log (user_id, created_at DESC);
      CREATE INDEX audit_log_action_idx ON audit_log (action, created_at DESC);
    `,
  },
];
