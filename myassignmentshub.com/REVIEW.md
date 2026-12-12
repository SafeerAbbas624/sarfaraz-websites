# myassignmentshub.com — review

**Status (12 Dec 2026):** live, every page returns 200.

## What it is
A "CS Assignment Help" marketing site selling paid help with computer-science assignments, code and dissertations. Visitors are sent to WhatsApp (+92 303 8634769) or admin@csassignmenthelp.com to order. Nothing is paid for on the site.

- **Domain:** myassignmentshub.com (www. works too and is redirected to https)
- **Look:** "Fresh Minimal" theme. Tagline: *Friendly, reliable help for every CS assignment.*
- **Wording:** `shared-app/content/hub/` (home, about, services, pricing, case studies, contact, review page, voice/testimonials)
- **Code:** it has no code of its own. It is one of 3 domains served by the single Node.js app in [`../shared-app`](../shared-app). See [`../shared-app/REVIEW.md`](../shared-app/REVIEW.md) for the full technical review and the risk list.

## How it runs on the server
| | |
|---|---|
| nginx | `/etc/nginx/sites-available/myassignmentshub.com` (copy in `server-config/`), proxy to 127.0.0.1:3000 |
| Process | systemd `csassignmenthelp.service` (Node 20, user `deploy`), shared with the other 2 sites |
| Port | 3000 |
| Database | none. Reviews are saved to `data/reviews.json` and tagged with domain `myassignmentshub.com` |
| Cron | none |
| SSL | Let's Encrypt, own certificate `myassignmentshub.com`, expires 10 Mar 2027, auto-renewed by certbot.timer |

Same brand name ("CS Assignment Help") despite the different domain. Reviews so far: 1. Note that `package.json` describes the app as serving only the two csassignmenthelp domains: this site was added later (12 Aug 2026).

## Issues for this site
Same as the shared app. Most urgent is the **stored XSS through the review form**: a malicious review posted on myassignmentshub.com runs script on its home page. Also old npm packages, port 3000 open on all interfaces, no backups or git, and near-duplicate content with the other 2 domains.
