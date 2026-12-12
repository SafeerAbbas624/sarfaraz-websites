# Sarfaraz's websites (from the Hostinger VPS)

Copied 12 Dec 2026 from the VPS shared with TS Minicab. Nothing on the server was changed. TS Minicab is not included.

The 3 sites are **one Node.js app** answering on 3 domains. It changes its theme and wording by domain. The code is therefore kept once, in `shared-app/`, and each site folder holds that site's review and its nginx config.

| Site | Theme | Content folder | Status 12 Dec 2026 |
|---|---|---|---|
| [csassignmenthelp.com](csassignmenthelp.com/REVIEW.md) | Modern Tech (default site) | `shared-app/content/com` | live, 200 |
| [csassignmenthelp.tech](csassignmenthelp.tech/REVIEW.md) | Academic Editorial | `shared-app/content/tech` | live, 200 |
| [myassignmentshub.com](myassignmentshub.com/REVIEW.md) | Fresh Minimal | `shared-app/content/hub` | live, 200 |

**What they are:** marketing sites for "CS Assignment Help", a paid service that writes computer-science assignments, code and dissertations for students. Orders go to WhatsApp or email; the site takes no payments.

**How they run:** Node 20 + Express + EJS. systemd service `csassignmenthelp` on port 3000 as user `deploy`, nginx proxy per domain, Let's Encrypt certificates (expire 10 Mar 2027, auto-renewed). No database, no cron, no env or secret files, no git.

**Fixed (deployed 12 Dec 2026):** the review-form XSS, review spam limits (3 per IP per hour, 500 stored max), security headers, app now listens on 127.0.0.1 only, and `npm audit` is clean (Express 4.22.3). To deploy: upload `shared-app/` (minus `node_modules`, `data`, `secrets`), run `npm ci --omit=dev`, copy the updated `deploy/csassignmenthelp.service`, then `systemctl daemon-reload && systemctl restart csassignmenthelp`.

**Admin panel (deployed 12 Dec 2026):** `/admin` on every domain, backed by PostgreSQL. It has orders (from the new `/get-a-quote/` form or added by hand), leads, first-party analytics with each visitor's journey, Google Search Console for our 3 domains, review moderation, a content and contact editor, admin users and an audit log. Setup, features and recovery: [shared-app/ADMIN.md](shared-app/ADMIN.md).

**On the server now:** PostgreSQL database `csassignmenthelp` (role `csah`, no access to TS Minicab's databases), settings in `/etc/csassignmenthelp.env` (root only), Search Console key in `/etc/csassignmenthelp-gsc.json`, app listening on 127.0.0.1:3000 only, nginx accepts uploads up to 130 MB. Rollback: the previous app is kept in `/var/www/csassignmenthelp-prev-20261212-154736`, and a full backup is in `/root/backups/csassignmenthelp-20261212-154555.tar.gz`.

**Deploying an update:** `git archive` the `shared-app` folder, extract it to a new folder on the server, copy `data/` across, run `npm ci --omit=dev --cache /tmp/npm-cache-csah` as `deploy`, swap the folders and `systemctl restart csassignmenthelp`.

**Top issues found on the server** (details in [shared-app/REVIEW.md](shared-app/REVIEW.md)):
1. Stored XSS: the public review form's text is written unescaped into a `<script>` block on the home page.
2. Reviews are published without moderation or rate limits, so spam can reach the home page and Google's review data.
3. `npm audit`: 6 vulnerable packages (`npm audit fix` clears them).
4. Port 3000 listens on all interfaces and ufw is off.
5. No git or backups. The server copy and this snapshot are the only copies.
6. Legal risk: contract cheating is a criminal offence to provide to post-16 students in England (2022 Act).

```
sarfaraz_websites/
├── README.md                ← this file
├── .gitignore               ← keeps secrets/ and node_modules/ out of git
├── shared-app/              ← the code (no node_modules) + REVIEW.md + ADMIN.md
│   ├── deploy/csassignmenthelp.service
│   └── secrets/             ← gitignored: reviews.json (visitor names)
├── csassignmenthelp.com/    ← REVIEW.md + server-config/nginx-*.conf
├── csassignmenthelp.tech/
└── myassignmentshub.com/
```
