# Shared app — review (serves all 3 sites)

Copied 12 Dec 2026 from `/var/www/csassignmenthelp` on the Hostinger VPS (read only, nothing changed on the server).

## What it is
One small Node.js website that serves three domains: **csassignmenthelp.com**, **csassignmenthelp.tech** and **myassignmentshub.com**. All three sell the same service under the brand "CS Assignment Help": students pay to have computer-science assignments, code and dissertations written for them. Orders are not taken on the site. Every "order" button opens WhatsApp (+92 303 8634769, a Pakistan number) or email (admin@csassignmenthelp.com).

The app looks at the domain the visitor typed and picks that site's theme, logo, wording and pages. The facts, contacts, subject list and sample files are the same on all three.

## Tech stack
- Node.js 20.18.1 (`/usr/bin/node`), Express 4.22, EJS templates, `compression`, `mammoth` (turns the .docx samples into HTML for the preview pop-up).
- No database, no build step, no env file, no analytics, no payments.
- The only data it stores: `data/reviews.json`, written by the "Leave a review" form (3 reviews so far, Aug 2026). A copy is in `secrets/reviews.json`, because it holds visitors' names.

## Code layout
| Path | What it does |
|---|---|
| `server.js` | Starts Express on `PORT` (3000) |
| `config/sites.js` | The 3 domains: theme, logo, tagline, contact details. Unknown hosts fall back to the .com site |
| `middleware/siteResolver.js` | Picks the site from the request's hostname |
| `routes/pages.js` | Home, About, Services, Pricing, Case studies, Contact |
| `routes/subjects.js` | 17 subject pages such as `/python-assignment-help/` |
| `routes/samples.js` | `/samples/` page and `/samples/preview/:slug` (docx shown as HTML) |
| `routes/reviews.js` | `GET/POST /leave-a-review/`, saves to `data/reviews.json` |
| `routes/seo.js` | `sitemap.xml`, `robots.txt`, `llms.txt` per domain |
| `content/com`, `content/tech`, `content/hub` | The wording for each site |
| `content/shared` | Subjects, samples, reviews logic, schema.org JSON-LD |
| `public/` | CSS (one theme per site), logos, images, 5 sample PDFs/DOCX (5.5 MB) |
| `deploy/csassignmenthelp.service` | Copy of the systemd unit from the server |

## How it runs on the server
- **systemd service** `csassignmenthelp.service`: runs `node server.js` in `/var/www/csassignmenthelp` as the unprivileged user `deploy`, with `PORT=3000` and `NODE_ENV=production`. It restarts by itself if it crashes, and the filesystem is read-only except `data/`. It is not managed by pm2. It has run since 9 Dec 2026 with 0 restarts and no errors in the log.
- **nginx**: one file per domain in `/etc/nginx/sites-available/` (copies are in each site folder), each proxying to `127.0.0.1:3000`. Port 80 redirects to https, and www and the bare domain both work.
- **SSL**: Let's Encrypt via certbot. One certificate covers csassignmenthelp.com and .tech plus www; myassignmentshub.com has its own. Both expire 10 Mar 2027 and the `certbot.timer` renews them automatically.
- **Cron**: none for this app.
- **Database**: none. (The server's PostgreSQL 16 belongs to TS Minicab.)
- **Deploys**: no git repo and no deploy script. The files were uploaded by hand (last changes 21 Aug 2026), and `node_modules` was installed on the server.
- **Live check (12 Dec 2026, curl on the VPS)**: every page returns 200 on all 3 domains: home, pricing, samples, sample preview, leave-a-review, sitemap, robots and llms.txt.

## Broken, risky or out of date
1. **Stored XSS through the review form (fix first).** Reviews are published on the home page right away, with no moderation. The review text is also written into the page's JSON-LD with `<%- JSON.stringify(block) %>` (`views/partials/head.ejs:39`). `JSON.stringify` does not escape `</script>`, so a review that contains `</script><script>…` runs its script for every visitor to that site's home page. Fix: escape `<` as `<` in that output, and hold reviews for approval before they show.
2. **Spam and fake reviews.** The form has a honeypot field but no rate limit and no size limit on the file. A bot can fill `reviews.json` and the home page with junk, and that junk also goes into Google's review markup (AggregateRating).
3. **Old dependencies.** `npm audit` reports 6 issues (1 critical, 4 high, 1 moderate) in `compression`, `qs`, `proxy-addr` and others. `npm audit fix` clears them without a major-version jump. The critical `proxy-addr` one does not apply here, because `trust proxy` is off. Newer major versions exist (Express 5, EJS 7) but aren't needed.
4. **Node 3000 listens on all interfaces** (`*:3000`) and the server's own firewall (ufw) is off, so the app could be reached directly on port 3000 unless Hostinger's external firewall blocks it. From this PC it can't be reached. Binding to `127.0.0.1` would be safer.
5. **No source control or backups.** The server copy is the only one, apart from this snapshot.
6. **Three near-identical sites.** All three have the same subject pages, samples and FAQs with only reworded text. Each site's canonical tag points to itself, so Google may treat them as duplicates and rank them lower.
7. **Legal and business risk (not a code issue).** Selling ready-made assignments to students is "contract cheating". In England it has been a criminal offence since 2022 (Skills and Post-16 Education Act) to offer this to students in post-16 education, and Australia and others have similar laws. The sites also promise "plagiarism-checked … guaranteed" work. Sarfaraz should know this before deciding where to host the sites and which markets to target.
8. Minor: nginx shows its version (`server_tokens` is commented out) and sends no security headers (HSTS, X-Content-Type-Options and so on). This is a server-wide setting shared with TS Minicab.

## Running it locally
```
cd shared-app
npm install
npm start            # http://localhost:3000 shows the .com site
```
To see another site locally, add `127.0.0.1 csassignmenthelp.tech` (or myassignmentshub.com) to your hosts file and open `http://csassignmenthelp.tech:3000`.

## Moving it to a new server
Copy this folder, run `npm ci --omit=dev`, install `deploy/csassignmenthelp.service` (create a `deploy` user, or change `User=`), copy the 3 nginx files, run `certbot --nginx` for the domains, then point DNS at the new server. Copy `secrets/reviews.json` to `data/reviews.json` to keep the existing reviews.
