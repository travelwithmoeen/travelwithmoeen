# T-37 security note

**Branch:** `t-37i-close-t37`  
**Date:** 2 December 2026

Every run was on a local copy: the local database, the local media stand-in, and `localhost:3000`. No run used a Vercel store or `new.travelwithmoeen.com`.

## 1. SAST: `npm run lint`

Passed. It reported 91 warnings, the same 91 as on `main`, and no errors. `npx tsc --noEmit` and `npm run check:standards` pass. `next build` passes, and `/meadow` is not in its route list.

## 2. SCA: `npm run check:sca`

**It passes: 0 vulnerabilities.** It passes because of an `overrides` entry that Zeeshan added in `package.json`. Before this pull request it reported 5 findings: one critical and 4 high.

**Fixed: `cross-spawn`, critical.** [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) is a command injection on Windows when a batch file is spawned. `cross-spawn` moved from 7.0.6 to 7.1.2 in `package-lock.json`. ESLint and `execa` bring it in. `npm audit fix` was not used, because it would also have written 140 optional platform packages, such as `lightningcss` for Windows and Linux, into the lockfile.

**Fixed by the override: `zod` below 4.6.6, high.** [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5): `zod` can run out of memory when it validates a very large array or set that has size limits. npm listed four packages for it, because they are one chain: `@vercel/blob` 2.9.0, then `@vercel/oidc` 3.8.10, then `@vercel/cli-config` 0.3.1, which pinned `zod` 4.1.11.

- `@vercel/blob` 2.9.0 is already the newest 2.x. The only fix npm offered was `@vercel/blob` 2.4.0, which is older, so it was not installed. `npm audit fix --force` was not run. This is the rule in T-65.
- The `overrides` entry makes `@vercel/cli-config` use `zod` 4.6.7. It was added with Zeeshan's yes, in commit 7142f35.
- It did not reach this site before the override either. `zod` is used only in `@vercel/cli-config`, and only to check the Vercel command-line tool's own settings file on the machine that runs it. The website never gave it a request, a form field, or an upload.

The ZAP, `check:step3`, and Safari runs used a `node_modules` that still had `cross-spawn` 7.0.6, because a change that edits the installed folder by hand was not run. After `npm ci`, the installed copy is 7.1.2 and `zod` is 4.6.7. On that install, `check:sca` reports 0 vulnerabilities, `tsc`, lint (0 errors, 91 warnings), `check:standards`, and `next build` pass, `check:step3` passes in full, and Chrome passed 192 of 192 visits.

## 3. DAST: OWASP ZAP baseline

`docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -I -m 2`, against the local `npm run dev` server only.

The scan finished with exit code 0 and `FAIL-NEW: 0`. It had 8 warnings and 54 passes. It requested the home page, `/contact`, `/customize-trip`, and `/office/login`. The spider was given 2 minutes. No warning is High:

- Content-Type Header Missing, 2 times
- Missing Anti-clickjacking Header, 5 times
- X-Content-Type-Options Header Missing, 5 times
- Information Disclosure - Sensitive Information in URL, 1 time
- Information Disclosure - Suspicious Comments, 35 times
- Server leaks `X-Powered-By`, 5 times
- Content Security Policy header not set, 4 times
- Timestamp Disclosure - Unix, 5 times

Two warnings need a note:

- The "Sensitive Information in URL" warning is one `/contact` request that ZAP built with a name, email, subject, and message in the query string. It is the same one as in the Step 3 note. The contact form saves with POST, and the page does not read those query fields.
- The "Content-Type Header Missing" warning is two requests to `/office/%2Fimages%2Flogo%2Flogo.png&w=…`. ZAP built that address by itself, and each one is a 307 redirect. The office logo itself loads: no browser run below saw a broken picture.

The scan did not sign in, so it saw the sign-in page and not the office.

## 4. IAST: `npm run check:step3`

Passed: `Step 1 server checks passed.`, `Step 2 security checks passed.`, `Step 3 checks passed.` It keeps every older case and runs the cases of T-37f (the margin), T-37h (the hotel choices), and T-37k (the activity record, including that a Manager cannot read content activity). T-37i adds one case: `GET /meadow`, `/meadow/`, and `/meadow.html` return 404 for a guest, an Editor, a Manager, and an Owner, no page and no source file links to `/meadow`, and `docs/office-design/meadow.html` is still there. The run left no rows and no files behind.

## 5. Browser check, BR-57

Every office page, for an Owner, a Manager, and an Editor, at computer size (1440 px wide) and at phone size (390 px wide). **Phone size is a phone-size window on a computer, not a real phone.** The pages are the 31 office pages and tabs, including one saved quote and its Package tab, one tour, one place, and one blog post. A page a role may not open must send that role to `/office`. Signed out, `/office`, `/office/help`, and `/office/rates/quote` must go to the sign-in page. Each visit had to end on the right page, with no error text, no heading missing, no sideways scroll, no broken picture, and no error in the browser console.

| Browser | Version | Result |
|---|---|---|
| Chrome | 150.0.7871.125 | 192 of 192 visits passed |
| Firefox | 157.0.1 | 192 of 192 visits passed |
| Brave | 150.1.92.144 | 192 of 192 visits passed |
| Edge | 158 (Windows, headless) | 66 of 66 visits passed, run by Zeeshan: Owner, Manager, and Editor at 1440 px and 390 px. It does not start on the Mac used for the other runs (macOS 12.7.6). |
| Safari | 17.6 | 192 of 192 visits passed. Run on 2 December 2026, with Allow Remote Automation turned on, on the same local copy as the other runs. |

Console errors were read through the Chrome DevTools protocol in Chrome and Brave, and through WebDriver BiDi in Firefox. The Help page was also checked at both sizes after the manual changed: the section list links to the new Your settings section, its picture loads, no step still says **Save status**, and all 16 Urdu notes read right to left.
