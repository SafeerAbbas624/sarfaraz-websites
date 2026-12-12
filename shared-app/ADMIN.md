# Admin panel

`/admin` on any of the 3 domains (for example `https://csassignmenthelp.com/admin`). Same accounts and data on all three.

## What it has now (step 2)
- **Sign-in:** email + password (scrypt-hashed) + a 6-digit code from an authenticator app. 2FA is required for every account.
- **Protection:** an account locks for 15 minutes after 5 wrong passwords, and each IP gets 20 sign-in attempts per 15 minutes. Wrong emails and wrong passwords give the same error. Each 2FA code works only once.
- **Sessions:** stored in PostgreSQL. A session ends after 12 hours, or after 2 hours with no activity. The cookie is `HttpOnly` and `SameSite=Strict`, and `Secure` in production. Every form carries a CSRF token, and every POST must come from the same host.
- **Pages:** Dashboard (sites, reviews, sign-in stats, recent activity), Admins (owner only: add, disable, unlock, reset 2FA), Audit log (filter and search), My account (change password, see and sign out other sessions).
- **Audit log:** records every sign-in, failed attempt, lockout, password change, 2FA change and admin-user change, with time, IP and browser.
- **Roles:** `owner` can manage admins. `staff` can use everything else.
- **If the database is down:** the public sites keep working and only `/admin` shows "unavailable".

## Settings (environment variables)
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `ADMIN_ENCRYPTION_KEY` | 64 hex characters. Encrypts stored 2FA secrets. If it is lost, every admin must reset 2FA |
| `ADMIN_TIMEZONE` | Time zone for dates in the panel (default `Asia/Karachi`) |
| `DATABASE_POOL_MAX` | Connections in the pool (default 10) |

See `.env.example`. Database tables are created and updated automatically at startup (`lib/migrations.js`).

## Setting it up on the VPS
The VPS already runs PostgreSQL 16, which TS Minicab also uses. Give these sites **their own database and role** so neither app can touch the other's data.

```bash
# 1. Database and role (choose a strong password)
sudo -u postgres psql -c "CREATE ROLE csah LOGIN PASSWORD 'STRONG_PASSWORD_HERE';"
sudo -u postgres psql -c "CREATE DATABASE csassignmenthelp OWNER csah;"
sudo -u postgres psql -c "REVOKE ALL ON DATABASE csassignmenthelp FROM PUBLIC;"

# 2. Settings file, readable by root only (systemd reads it before dropping to the deploy user)
sudo tee /etc/csassignmenthelp.env > /dev/null <<EOF
DATABASE_URL=postgres://csah:STRONG_PASSWORD_HERE@127.0.0.1:5432/csassignmenthelp
ADMIN_ENCRYPTION_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
ADMIN_TIMEZONE=Asia/Karachi
EOF
sudo chmod 600 /etc/csassignmenthelp.env

# 3. Deploy the code, install packages, update the service, restart
cd /var/www/csassignmenthelp && npm ci --omit=dev
sudo cp deploy/csassignmenthelp.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl restart csassignmenthelp
journalctl -u csassignmenthelp -n 20     # expect "[db] connected, admin panel enabled"

# 4. Create the first owner. It prints a temporary password.
sudo node --env-file=/etc/csassignmenthelp.env scripts/create-admin.js you@example.com "Your Name" owner
```
Then open `https://csassignmenthelp.com/admin/login`, sign in with the temporary password, choose your own password, and scan the QR code with your authenticator app.

Also back up `ADMIN_ENCRYPTION_KEY` somewhere safe, such as a password manager.

## Recovery
- **Forgot your password or lost your phone:** another owner can reset your 2FA on the Admins page. If no owner can sign in, run this on the server:
  `sudo node --env-file=/etc/csassignmenthelp.env scripts/reset-admin.js you@example.com --reset-2fa`
  It prints a new temporary password, unlocks the account and signs out all of its sessions.

## Running it locally
```bash
npm install
npm run db:local          # PostgreSQL engine (PGlite) on 127.0.0.1:5433, data in data/pgdata
cp .env.example .env      # then set:
#   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres?sslmode=disable
#   DATABASE_POOL_MAX=1    (PGlite accepts one connection at a time)
#   ADMIN_ENCRYPTION_KEY=<64 hex>
npm run admin:create -- you@example.com "Your Name" owner   # stop `npm run dev` first: PGlite allows one client
npm run dev               # http://localhost:3000/admin
```
A real local PostgreSQL also works: just point `DATABASE_URL` at it.

## Next steps
3. Move reviews into PostgreSQL with an approve/hide/reply queue.
4. Visitor and lead tracking (page views, WhatsApp/email clicks) with dashboards.
5. Quote/order form and order management.
6. Content editor for prices, FAQs and samples.
