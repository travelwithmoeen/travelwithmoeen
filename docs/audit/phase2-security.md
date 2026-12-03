# Phase 2 security note

**Branch:** `t-72-jeep-air-fares`  
**Date:** 4 December 2026

Phase 2 is T-70, T-71, and T-72. T-72 closes it, and requirements section 12 says the four security tests run again before Phase 2 is accepted. Every run was on a local copy: the local database, the local media stand-in, and `localhost:3000`. No run used a Vercel store or `new.travelwithmoeen.com`.

## 1. SAST: `npm run lint`

Passed. It reported 90 warnings and no errors. `main` reports 91, so this branch adds none. `npx tsc --noEmit`, `npm run check:standards`, and `next build` pass.

## 2. SCA: `npm run check:sca`

Passed: `found 0 vulnerabilities`. The `overrides` entry for `zod` that Zeeshan added in T-37i is still in `package.json`. T-70 to T-72 add no package.

## 3. DAST: OWASP ZAP baseline

`docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -I -m 2`, against the local production build (`next build` and `next start`) only.

The scan finished with exit code 0 and `FAIL-NEW: 0`. It had 10 warnings and 58 passes. No warning is High:

- Content-Type Header Missing, 2 times
- Missing Anti-clickjacking Header, 5 times
- X-Content-Type-Options Header Missing, 5 times
- Information Disclosure - Sensitive Information in URL, 1 time
- Server leaks `X-Powered-By`, 5 times
- Content Security Policy header not set, 4 times
- Timestamp Disclosure - Unix, 4 times
- Permissions Policy Header Not Set, 5 times
- Non-Storable Content, 9 times
- Cross-Origin-Embedder-Policy Header Missing or Invalid, 11 times

The "Sensitive Information in URL" warning is the one `/contact` request that ZAP builds with a name, email, subject, and message in the query string, as in the T-37 note. The contact form saves with POST, and the page does not read those fields. The "Content-Type Header Missing" warning is two requests to a logo address that ZAP builds itself, each a redirect. The last three warnings are newer rules of the current ZAP image, and none is about a page this phase adds.

The scan did not sign in, so it saw the public pages and the sign-in page, and not the office.

## 4. IAST: `npm run check:step3`

Passed: `Step 1 server checks passed.`, `Step 2 security checks passed.`, `Step 3 checks passed.` It keeps every older case and runs the cases of the three Phase 2 tasks:

- T-70, stops and hours: drive hours and stops, the 400 cases, the comfort limit, the Package tab marks, the package document, the place rename, and a backup from before T-70.
- T-71, trip styles: the style on a tour and a package, a Manager refused with 403, the 400 cases, the public pages and the `/tours` filter, the Comfort warning, the price unchanged, and the drive hours check.
- T-72, jeep lines and air fares: a jeep line added by a Manager and refused to an Editor (403), the 400 cases (a place with no rates, people of 0 and 21, a blank or long label, a blank, negative, or too large amount, an unknown mode, a repeated label), only the Owner deleting one (a Manager and an Editor get 403), a place's own air fare used in `POST /api/quote` with no session and in the flight ticket note, a Skardu air quote still on the Islamabad ticket, a cleared fare going back to the Islamabad ticket, the place rename moving the fare and refusing a name that already has one before it changes anything, and a backup with the air fares.

The run left no row behind.

## 5. Browser check, BR-57

Every office page, for an Owner, a Manager, and an Editor, at computer size (1440 px wide) and at phone size (390 px wide). **Phone size is a phone-size window on a computer, not a real phone.** The pages are the office pages and tabs, including the new Air fares tab, the Fuel and Guide prices tabs, and one saved quote and its Package tab, one tour, one place, and one blog post. A page a role may not open must send that role to `/office`. Signed out, `/office`, `/office/help`, and `/office/rates/quote` must go to the sign-in page. Each visit had to end on the right page, with no error text, no heading missing, no sideways scroll, no broken picture, and no error in the browser console.

| Browser | Version | Result |
|---|---|---|
| Chrome | 150 | 210 of 210 visits passed |
| Brave | 150 | 210 of 210 visits passed |
| Firefox | 157 | 210 of 210 visits passed |
| Safari | 17.6 | 210 of 210 visits passed |
| Edge | | **Not run** for T-72. It does not start on the Mac this was built on (macOS 12.7.6). Zeeshan ran Edge on Windows for T-37 and for each pull request he reviewed. |

Two runs needed a second try, and neither was a page fault. The first Brave run stopped answering after 76 visits and timed out on the next 28 pages. I closed the stuck test browser and ran it again, and it passed 210 of 210. Safari failed to start once, with "fetch failed", and passed on the next run. Chrome passed on its first run.

The Jeep lines and Air fares screens were also clicked through by hand in all four browsers (add a jeep line, a refused save, Delete with its confirm, set, refuse, and clear a fare): 16 of 16 steps in each.
