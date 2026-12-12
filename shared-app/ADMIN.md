# Admin panel

`/admin` on any of the 3 domains (for example `https://csassignmenthelp.com/admin`). It shows the same accounts and data on all three.

## What's in it
| Page | What you can see and do |
|---|---|
| **Dashboard** | Visitors, leads, new orders, reviews waiting, Google clicks, per-site table, latest leads, orders due within 3 days, admin activity |
| **Orders** | Every quote request from `/get-a-quote/`, plus orders you add from WhatsApp or email. Set the status (new → quoted → awaiting payment → in progress → delivered → completed) and the price, assign it to an admin, record payments and see the balance, add private notes, download the customer's files, upload delivery files, see where the customer came from and their other orders, and WhatsApp or email them in one click |
| **Leads** | Every WhatsApp, email or phone click and every quote form, with the page, where the person came from, landing page, device, IP and their journey |
| **Analytics** | Visitors, page views, conversion to leads, time on page, scroll depth, chart by hour or day, top pages, sources (Google, ChatGPT, Facebook…), UTM campaigns, devices, browsers, OS, location, which pages produce leads, "on the site now" |
| **Visitors** | Each visitor of the day: source, landing page, pages, time, device, IP, whether they became a lead. Click one to see their full timeline (each page, time and scroll, each click) |
| **Search Console** | Google clicks, impressions, CTR and position for our 3 domains only, with change against the previous period, chart, queries (searchable), pages, countries and devices. Syncs every 6 hours, or on "Sync now" |
| **Reviews** | New reviews wait for approval. Approve, hide, mark as spam, feature first, edit, reply publicly (shown under the review) or delete. Flags several reviews from the same IP |
| **Content** | Per site: WhatsApp number, email and an announcement bar. Edit the wording of every page (home, about, services, pricing, case studies, contact, samples, review, quote, testimonials), with history, restore and reset to default |
| **More → Admins** (owner only) | Add admins (owner or staff), disable, unlock, reset a password (the new temporary password is shown once) |
| **More → Audit log** | Every sign-in, failed attempt and admin action, searchable |
| **More → My account** | Change password, see and sign out your other sessions |

**Privacy.** Tracking is first-party and cookie-free. A visitor is a daily hash of IP and browser, so nothing is stored in their browser. Browsers that send Global Privacy Control are not tracked. IP addresses are deleted after 90 days. Bots are ignored.

**Sign-in security.** Passwords are hashed with scrypt. An account locks for 15 minutes after 5 wrong passwords, and each IP gets 20 attempts per 15 minutes. Sessions are stored in PostgreSQL and end after 12 hours, or after 2 hours idle. Cookies are HttpOnly and SameSite=Strict, and Secure in production. Every form carries a CSRF token and must come from the same host. There is no 2FA (removed at the owner's request), so use long, unique passwords.

**If the database is down:** the public sites keep working. `/admin` shows "unavailable", new reviews are kept in `data/reviews.json` and imported later, and the quote form asks visitors to use WhatsApp.

## Settings (environment variables)
See `.env.example`. Only `DATABASE_URL` is required. Tables are created and updated automatically at startup (`lib/migrations.js`).

## Setting it up on the VPS
The VPS already runs PostgreSQL 16, which TS Minicab also uses. Give these sites **their own database and role**.

```bash
# 1. Database and role (choose a strong password)
sudo -u postgres psql -c "CREATE ROLE csah LOGIN PASSWORD 'STRONG_PASSWORD_HERE';"
sudo -u postgres psql -c "CREATE DATABASE csassignmenthelp OWNER csah;"
sudo -u postgres psql -c "REVOKE ALL ON DATABASE csassignmenthelp FROM PUBLIC;"

# 2. Settings file, readable by root only
sudo tee /etc/csassignmenthelp.env > /dev/null <<'EOF'
DATABASE_URL=postgres://csah:STRONG_PASSWORD_HERE@127.0.0.1:5432/csassignmenthelp
ADMIN_TIMEZONE=Asia/Karachi
GSC_CREDENTIALS_FILE=/etc/csassignmenthelp-gsc.json
EOF
sudo chmod 600 /etc/csassignmenthelp.env

# 3. Search Console key: copy secrets/gsc.json from your PC (never commit it)
sudo install -m 640 -o root -g deploy gsc.json /etc/csassignmenthelp-gsc.json

# 4. Deploy the code, install packages, update the service, restart
cd /var/www/csassignmenthelp && npm ci --omit=dev
sudo cp deploy/csassignmenthelp.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl restart csassignmenthelp
journalctl -u csassignmenthelp -n 20     # expect "[db] connected, admin panel enabled"

# 5. Create the owner accounts (commands with the password hashes are given privately)
sudo node --env-file=/etc/csassignmenthelp.env scripts/create-admin.js EMAIL "Name" owner --hash 'scrypt$...'
```
Existing reviews in `data/reviews.json` are imported automatically on first start. They come in as approved, since they were already public.

nginx needs one change for file uploads. In each site's nginx config, inside `location /`, add:
`client_max_body_size 130m;`
then run `sudo nginx -t && sudo systemctl reload nginx`.

## Recovery
- **Forgot a password:** an owner can reset it on More → Admins. If no owner can sign in, run this on the server:
  `sudo node --env-file=/etc/csassignmenthelp.env scripts/reset-admin.js EMAIL`
- **Backups:** add a daily `pg_dump csassignmenthelp` and copy `data/uploads/` off the server.

## Running it locally
```bash
npm install
npm run db:local          # PostgreSQL engine (PGlite) on 127.0.0.1:5433, data in data/pgdata
cp .env.example .env      # set DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres?sslmode=disable
                          # and DATABASE_POOL_MAX=1 (PGlite accepts one connection at a time)
npm run admin:create -- you@example.com "Your Name" owner   # with `npm run dev` stopped
npm run dev               # http://localhost:3000/admin
```
PGlite is only for local testing: it can drop its single connection, which a real PostgreSQL server does not do.
