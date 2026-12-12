# csassignmenthelp.tech — review

**Status (12 Dec 2026):** live, every page returns 200.

## What it is
A "CS Assignment Help" marketing site selling paid help with computer-science assignments, code and dissertations. Visitors are sent to WhatsApp (+92 303 8634769) or admin@csassignmenthelp.com to order. Nothing is paid for on the site.

- **Domain:** csassignmenthelp.tech (www. works too and is redirected to https)
- **Look:** "Academic Editorial" theme. Tagline: *Scholarly rigor for every computer science assignment.*
- **Wording:** `shared-app/content/tech/` (home, about, services, pricing, case studies, contact, review page, voice/testimonials)
- **Code:** it has no code of its own. It is one of 3 domains served by the single Node.js app in [`../shared-app`](../shared-app). See [`../shared-app/REVIEW.md`](../shared-app/REVIEW.md) for the full technical review and the risk list.

## How it runs on the server
| | |
|---|---|
| nginx | `/etc/nginx/sites-available/csassignmenthelp.tech` (copy in `server-config/`), proxy to 127.0.0.1:3000 |
| Process | systemd `csassignmenthelp.service` (Node 20, user `deploy`), shared with the other 2 sites |
| Port | 3000 |
| Database | none. Reviews are saved to `data/reviews.json` and tagged with domain `csassignmenthelp.tech` |
| Cron | none |
| SSL | Let's Encrypt, shares certificate `csassignmenthelp.com`, expires 10 Mar 2027, auto-renewed by certbot.timer |

Reviews so far: 0. If .com's certificate is ever deleted or renamed, this site loses https too, because nginx points at the .com certificate files.

## Issues for this site
Same as the shared app. Most urgent is the **stored XSS through the review form**: a malicious review posted on csassignmenthelp.tech runs script on its home page. Also old npm packages, port 3000 open on all interfaces, no backups or git, and near-duplicate content with the other 2 domains.
