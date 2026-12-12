// Ordered schema migrations, applied automatically at startup by lib/db.js.
// Never edit a migration once it has run on the server: add a new one with
// the next version number instead.

module.exports = [
  {
    version: 1,
    name: 'admin_users_sessions_audit',
    up: `
      CREATE TABLE admin_users (
        id                   serial PRIMARY KEY,
        email                text NOT NULL,
        name                 text NOT NULL DEFAULT '',
        role                 text NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'staff')),
        password_hash        text NOT NULL,
        failed_logins        integer NOT NULL DEFAULT 0,
        locked_until         timestamptz,
        disabled             boolean NOT NULL DEFAULT false,
        must_change_password boolean NOT NULL DEFAULT false,
        last_login_at        timestamptz,
        last_login_ip        text,
        created_at           timestamptz NOT NULL DEFAULT now(),
        updated_at           timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX admin_users_email_key ON admin_users (lower(email));

      CREATE TABLE admin_sessions (
        id_hash       text PRIMARY KEY,
        user_id       integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
        csrf_token    text NOT NULL,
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

      CREATE TABLE app_settings (
        key        text PRIMARY KEY,
        value      jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `,
  },
  {
    version: 2,
    name: 'reviews',
    up: `
      CREATE TABLE reviews (
        id            serial PRIMARY KEY,
        site_domain   text NOT NULL,
        name          text NOT NULL DEFAULT 'Anonymous',
        course        text NOT NULL DEFAULT '',
        rating        smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
        body          text NOT NULL,
        status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden', 'spam')),
        featured      boolean NOT NULL DEFAULT false,
        admin_reply   text,
        ip            text,
        user_agent    text,
        visitor_id    text,
        submitted_at  timestamptz NOT NULL DEFAULT now(),
        moderated_at  timestamptz,
        moderated_by  integer REFERENCES admin_users(id) ON DELETE SET NULL
      );
      CREATE INDEX reviews_site_status_idx ON reviews (site_domain, status, submitted_at DESC);
      CREATE INDEX reviews_status_idx ON reviews (status, submitted_at DESC);
    `,
  },
  {
    version: 3,
    name: 'analytics',
    up: `
      CREATE TABLE page_views (
        id            bigserial PRIMARY KEY,
        site_domain   text NOT NULL,
        visitor_id    text NOT NULL,
        path          text NOT NULL,
        query         text,
        title         text,
        referrer      text,
        referrer_host text,
        utm_source    text,
        utm_medium    text,
        utm_campaign  text,
        utm_term      text,
        utm_content   text,
        ip            text,
        country       text,
        user_agent    text,
        browser       text,
        os            text,
        device        text,
        screen        text,
        viewport      text,
        language      text,
        timezone      text,
        duration_ms   integer,
        max_scroll    smallint,
        created_at    timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX page_views_site_time_idx ON page_views (site_domain, created_at DESC);
      CREATE INDEX page_views_time_idx ON page_views (created_at DESC);
      CREATE INDEX page_views_visitor_idx ON page_views (visitor_id, created_at);

      CREATE TABLE events (
        id            bigserial PRIMARY KEY,
        site_domain   text NOT NULL,
        visitor_id    text,
        page_view_id  bigint REFERENCES page_views(id) ON DELETE SET NULL,
        type          text NOT NULL,
        label         text,
        href          text,
        path          text,
        ip            text,
        created_at    timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX events_site_time_idx ON events (site_domain, created_at DESC);
      CREATE INDEX events_type_time_idx ON events (type, created_at DESC);
      CREATE INDEX events_visitor_idx ON events (visitor_id, created_at);
    `,
  },
  {
    version: 4,
    name: 'orders',
    up: `
      CREATE SEQUENCE order_ref_seq START 1001;
      CREATE TABLE orders (
        id             serial PRIMARY KEY,
        ref            text NOT NULL UNIQUE,
        site_domain    text NOT NULL,
        source         text NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'whatsapp', 'email', 'other')),
        status         text NOT NULL DEFAULT 'new' CHECK (status IN
                         ('new', 'quoted', 'awaiting_payment', 'in_progress', 'delivered', 'revision', 'completed', 'cancelled')),
        name           text NOT NULL,
        email          text,
        phone          text,
        subject        text,
        level          text,
        deadline       date,
        budget         text,
        details        text NOT NULL DEFAULT '',
        quoted_price   numeric(10, 2),
        currency       text NOT NULL DEFAULT 'GBP',
        assigned_to    integer REFERENCES admin_users(id) ON DELETE SET NULL,
        visitor_id     text,
        landing_path   text,
        referrer       text,
        utm_source     text,
        utm_medium     text,
        utm_campaign   text,
        ip             text,
        user_agent     text,
        created_by     integer REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX orders_status_idx ON orders (status, created_at DESC);
      CREATE INDEX orders_created_idx ON orders (created_at DESC);

      CREATE TABLE order_files (
        id            serial PRIMARY KEY,
        order_id      integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        original_name text NOT NULL,
        stored_name   text NOT NULL UNIQUE,
        size_bytes    integer NOT NULL,
        mime          text,
        uploaded_by   text NOT NULL CHECK (uploaded_by IN ('customer', 'admin')),
        admin_id      integer REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at    timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX order_files_order_idx ON order_files (order_id);

      CREATE TABLE order_notes (
        id          serial PRIMARY KEY,
        order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        admin_id    integer REFERENCES admin_users(id) ON DELETE SET NULL,
        kind        text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'status', 'system')),
        body        text NOT NULL,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX order_notes_order_idx ON order_notes (order_id, created_at);

      CREATE TABLE order_payments (
        id          serial PRIMARY KEY,
        order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        amount      numeric(10, 2) NOT NULL,
        currency    text NOT NULL DEFAULT 'GBP',
        method      text NOT NULL DEFAULT '',
        reference   text NOT NULL DEFAULT '',
        received_at date NOT NULL DEFAULT CURRENT_DATE,
        admin_id    integer REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX order_payments_order_idx ON order_payments (order_id);
    `,
  },
  {
    version: 5,
    name: 'content',
    up: `
      CREATE TABLE content_overrides (
        site_key    text NOT NULL,
        page        text NOT NULL,
        data        jsonb NOT NULL,
        updated_by  integer REFERENCES admin_users(id) ON DELETE SET NULL,
        updated_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (site_key, page)
      );
      CREATE TABLE content_revisions (
        id          serial PRIMARY KEY,
        site_key    text NOT NULL,
        page        text NOT NULL,
        data        jsonb,
        admin_id    integer REFERENCES admin_users(id) ON DELETE SET NULL,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX content_revisions_page_idx ON content_revisions (site_key, page, created_at DESC);
    `,
  },
  {
    version: 6,
    name: 'search_console',
    up: `
      CREATE TABLE gsc_rows (
        site_domain  text NOT NULL,
        date         date NOT NULL,
        dim          text NOT NULL CHECK (dim IN ('total', 'query', 'page', 'country', 'device')),
        key          text NOT NULL,
        clicks       integer NOT NULL,
        impressions  integer NOT NULL,
        ctr          double precision NOT NULL,
        position     double precision NOT NULL,
        PRIMARY KEY (site_domain, date, dim, key)
      );
      CREATE INDEX gsc_rows_dim_idx ON gsc_rows (site_domain, dim, date);
      CREATE TABLE gsc_sync_log (
        id           serial PRIMARY KEY,
        started_at   timestamptz NOT NULL DEFAULT now(),
        finished_at  timestamptz,
        ok           boolean,
        message      text,
        rows_saved   integer
      );
    `,
  },
];
