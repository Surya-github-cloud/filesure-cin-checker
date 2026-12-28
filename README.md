# FileSure — CIN & LLPIN Checker

Paste a list of Corporate Identity Numbers (CINs) and LLP Identification Numbers (LLPINs), one per line, and see each one decoded block by block: valid or not, company or LLP, listed or unlisted, state, year, company type — with the exact reason when something is wrong and a one-click fix when the repair is obvious.

Built as the FileSure AI Builder Internship take-home project, designed as if it were going live on filesure.in.

- **Live:** [filesure-cin-checker-zeta-seven.vercel.app](https://filesure-cin-checker-lwcyspvz4-surya-github-clouds-projects.vercel.app/) — public, no sign-in
- **Code:** [github.com/Surya-github-cloud/filesure-cin-checker](https://github.com/Surya-github-cloud/filesure-cin-checker) — plain HTML, CSS and JavaScript; no build step, no dependencies
- **Design:** uses FileSure's design tokens, Geist / Geist Mono fonts and logo, copied into `tokens.css` and `assets/`

> Independent project. Not an official FileSure or MCA service.

---

## What it does

- **Checks as you type (or paste).** No "Check" button. Blank lines are skipped, line numbers match the original paste, and CRLF / lone CR line endings are handled.
- **Decodes every 21-character CIN into its six blocks** — listing, industry (NIC), state, year, company type, registration number — shown as coloured blocks (the problem block is red) above a plain-English sentence such as _"Unlisted private limited company, incorporated in Karnataka in 2026."_
- **Explains every problem it finds, not just the first.** Wrong length, wrong characters in a block, an unknown state or type code, a future year, a missing hyphen — each with the position and what was expected.
- **Suggests an obvious fix and lets you apply it.** For common slips (`PVT` → `PTC`, `AAB9032` → `AAB-9032`, `O` typed for `0`, a state code one letter off) the card shows a "Did you mean" box with a **Use this** button that rewrites that line in the textarea and re-checks the list.
- **LLPINs are treated honestly.** An LLPIN is `AAA-1234`; the page says plainly that an LLPIN carries no state, no year and no industry, and that an LLP cannot be listed — instead of filling those fields with guesses.
- **Recognises what isn't a CIN or LLPIN.** PAN, GSTIN, DIN, two IDs on one line, a company name, or arbitrary text are labelled as such (amber) rather than failed as malformed CINs.
- **Handles lists.** Summary counts (`13 checked · 4 valid · 9 need fixing · 1 duplicate`), filter pills (All / Valid / Needs fixing), duplicate detection ("Same as line 6"), **Copy valid** codes to the clipboard, and **Download CSV** with every result and every column.
- **Handles large pastes.** 10,000 lines check in roughly 0.3 s in a browser; the first 40 results render at a time with "Show 40 more", while Copy and CSV always cover the whole list.
- **Works on a phone.** Single column under 1021 px, 44 px touch targets, no horizontal scrolling from 320 px up.
- **Private by design.** Everything runs in the browser. Nothing you paste is sent anywhere — there is no backend and no network request after the page loads.

---

## Try it

**Locally** (Node 18+ for the dev server; the page itself needs nothing):

```bash
npm start          # → http://localhost:4173
npm test           # 46 unit tests, no dependencies
```

`npm start` runs `scripts/serve.mjs`, a 60-line static file server, only because ES modules need `http://` rather than `file://`. On Vercel no server is needed: it serves the repository as static files with `index.html` at the root.

**On the page:**

1. Paste codes into the left panel (or press **Try an example** for a prepared list of 11 lines, also reachable at `/#example`).
2. Read the results on the right (or below, on a phone). Each card shows a status badge, the coloured block strip, a plain-English reading, key facts, errors, a suggestion and small notes.
3. Click **Use this** to apply a suggested fix, **Copy valid** to copy every valid code, or **Download CSV** for the full table.

**Deploying (Vercel):** the repository is connected to the Vercel project `filesure-cin-checker`, so pushes to `main` deploy to production. To set it up from scratch, import the GitHub repository at [vercel.com/new](https://vercel.com/new) — no framework, no build command, no output directory; Vercel serves the repository root as static files.

---

## How it is built

```
index.html                Markup: header, hero, workbench, format guide, footer
tokens.css                FileSure design tokens (colour, type scale, radii, motion)
styles.css                Layout and components (mobile-first, 360 → 1440 px)
src/
  app.js                  DOM controller: input events, rendering, filters, CSV, copy, "Use this"
  checker.js              Turns pasted text into checked entries; classifies each line
  cin.js                  Checks and decodes one 21-character CIN; builds the repair suggestion
  llpin.js                Checks one LLPIN; builds the repair suggestion
  util.js                 Escaping, edit distance (OSA), nearest-neighbour, IST year, ranges
  data/
    state-codes.js        36 states/UTs + legacy aliases (OR, CT, UR, UT, TS; DD, DN with notes)
    company-types.js      12 company type codes + labels, phrases, hints (PVT → PTC, LTD → PLC)
    nic-divisions.js      NIC-2008 sections (A–U) and 88 two-digit divisions
tests/
  checker.test.js         46 tests: node:test + node:assert, no test framework
scripts/
  serve.mjs               Local static preview server
ai-chats/                 Real, unedited AI chat exports + links (see ai-chats/README.md)
assets/                   Geist / Geist Mono woff2, FileSure logo, favicon
```

### Data flow

```
textarea ──input──▶ app.js ──▶ checkList(text)
                                 │  per non-empty line:
                                 │   clean → classify → check → explain → suggest
                                 ▼
                   { entries[], summary }   (plain data, no DOM)
                                 │
             app.js ◀────────────┘
               ├─ summary bar + filter counts
               ├─ result cards (first 40, then 40 at a time)
               ├─ Copy valid  → clipboard text, one valid code per line
               └─ CSV         → one row per non-empty line, all columns
```

The checking modules (`src/checker.js`, `cin.js`, `llpin.js`, `util.js`, `src/data/*`) have no DOM access at all. `app.js` is the only file that touches the page. That split is what lets the whole checker be unit-tested in Node against exactly the same code the browser runs.

### Why plain HTML/CSS/JS?

The task is one page with one interaction loop. A framework and a bundler would add a build step, a dependency tree and hydration questions without improving anything a CA, lawyer or business owner sees. ES modules, CSS custom properties and native `<button>`/`<textarea>` elements do the job, the page loads in one request round, and it will still run unchanged in five years. The only tooling is Node's built-in test runner.

---

## The rules

### CIN — Corporate Identity Number (21 characters)

| Block | Positions | Rule |
|---|---|---|
| Listing | 1 | `L` listed, `U` unlisted |
| Industry | 2–6 | five digits (NIC code) |
| State | 7–8 | two-letter state / union territory code |
| Year | 9–12 | four digits, 1850 to the current year in IST |
| Company type | 13–15 | three-letter code (below) |
| Registration | 16–21 | six digits |

**State codes.** The 36 current states and union territories: AN AP AR AS BR CG CH DD DL DN GA GJ HR HP JH JK KA KL LA LD MH ML MN MP MZ NL OD PB PY RJ SK TN TG TR UK UP WB.
Older CINs genuinely carry legacy codes, so `OR` (Odisha), `CT` (Chhattisgarh), `UR` (Uttarakhand) and `UT` (Uttarakhand) are accepted with a note; `TS` is accepted as a note for Telangana; `DD` and `DN` are accepted with a note that they are now merged into Dadra and Nagar Haveli and Daman and Diu.

**Company type codes.**

| Code | Meaning | Code | Meaning |
|---|---|---|---|
| `PLC` | Public Limited Company | `FLC` | Financial Lease Company (see note) |
| `PTC` | Private Limited Company | `GOI` | Government Company (Central) |
| `OPC` | One Person Company | `SGC` | Government Company (State) |
| `NPL` | Not-for-Profit Company (Section 8 / 25) | `GAP` | General Association (see note) |
| `FTC` | Foreign Company | `GAT` | General Association (see note) |
| `ULL` | Public Unlimited Company | `ULT` | Private Unlimited Company |

### LLPIN — LLP Identification Number

Three uppercase letters, a hyphen and four digits: `AAA-1234`. Dashes pasted from documents (en dash, em dash, minus) are normalised to a hyphen. There is nothing else to decode: **no state, no year, no industry, and an LLP can never be listed** — the guide and the result cards both say so. Leading/trailing punctuation such as `(AAB-9032)` or `AAB-9032.` is ignored.

### What's checked vs what isn't

| | |
|---|---|
| **Checked** | Length, listing letter, industry digits, state code, year range, company type code, registration digits, LLPIN shape |
| **Best match, advisory** | Industry division name from NIC-2008 (applied to CINs from 2009 onward only — see below) |
| **Not checked** | Whether a company or LLP actually exists, is active, or is named what the user expects — that needs MCA master data |

The page repeats the last row in the empty state, under the workbench and in the format guide, so nobody mistakes "Valid" for "exists on MCA".

---

## Decisions and trade-offs

**1. Never silently auto-correct.** Lowercasing and stray spaces are tidied (they are unambiguous), and the card says so in a note. But a wrong state, type or check digit is never quietly fixed: it is shown as an error with a highlighted block, and a suggestion only appears when a specific, explainable repair produces a valid code. The user decides whether to apply it with "Use this".

**2. NIC-2008 division names only from 2009 onward.** Reliance's real CIN, `L17110MH1973PLC019786`, has industry code `17110`. Under NIC-2008 that is division 17 — paper — but in 1973 it meant textiles. Showing "Paper" for India's largest private-sector company would be worse than saying nothing, so CINs before 2009 get "predates NIC-2008" under the industry block, and an unfamiliar industry code in a modern CIN is a note, never an error. (This is one of the bugs an AI draft introduced; see "How AI was steered" below.)

**3. Legacy state codes are accepted, with a note.** `OR`, `CT` and `UR` appear in real pre-2011 CINs. Rejecting them would fail real companies; accepting them silently would hide something a careful reader wants to know. So they pass, and a note says e.g. "Odisha appears as OR in older CINs; newer CINs use OD."

**4. Wrong-length numbers are not chopped into blocks.** A 20- or 22-character CIN shows the whole code with its character count, a "Wrong length" error, and, if it is clearly an LLPIN-shaped line, the specific LLPIN error. Slicing a wrong-length string into six blocks would put red boxes around characters that are merely shifted.

**5. Other identifiers are "not a CIN or LLPIN", not "invalid".** A PAN, GSTIN or DIN pasted into the box is a normal mistake. Amber "Looks like a PAN" with a sentence explaining the difference is more useful than a red "invalid CIN" with a list of block errors.

**6. Two IDs on one line are reported, not resolved.** Quietly checking the first one would hide the second. Extra text around a single ID (`1. L17110MH1973PLC019786 — Reliance`) is tolerated with a note, but two IDs get "Found X, Y on the same line. Put each CIN or LLPIN on its own line."

**7. Company names are not treated as CINs even when they are 21 letters long.** "Reliance Industries Ltd" has 21 letters once spaces are removed, which originally parsed as a CIN with five errors. The classifier now asks whether a spaced line looks like a CIN (starts with `L`/`U` or is mostly digit-bearing tokens) before treating it as one.

**8. Render 40 cards, keep data for all.** A 10,000-line paste renders 40 cards and a "Show 40 more" button; summary, filters, Copy valid and CSV always cover all 10,000. Checking is synchronous up to 600 lines / 30,000 characters and debounced by 140 ms with a "Checking…" hint above that, so typing stays instant and pasting a huge file visibly responds.

**9. No MCA lookup, no backend, no accounts.** A live lookup needs an API or scraping, brings rate limits, terms-of-use questions and a server to keep running, and would contradict "nothing you paste leaves your browser". Instead the page links to MCA master data and is explicit about what it can and cannot tell you.

**10. LLPINs get their own layout.** Two blocks (prefix, serial) with a 2-column facts grid and an honest explanation, instead of six empty blocks inherited from the CIN layout.

---

## Where the domain rules come from, and how confident I am

The layout and block meanings are standard and consistent across MCA documents, ROC filing guides and the Companies Act. The tables that carry genuine uncertainty are:

| Item | Status | What the tool does |
|---|---|---|
| State / UT list | High confidence (36 codes; `TG` for Telangana, `OD` for Odisha, `UK` for Uttarakhand) | Validated against the list |
| Legacy state codes `OR`, `CT`, `UR`, `UT`, `TS`, `DD`, `DN` | Codes are real; exact cut-over years vary by source | Accepted, each with a note explaining the modern code |
| `PLC`, `PTC`, `OPC`, `NPL`, `FTC`, `GOI`, `SGC`, `ULL`, `ULT` | High confidence — standard codes | Accepted with these meanings |
| `FLC`, `GAP`, `GAT` | **Lower confidence.** Sources describe these three differently (financial lease / association / guarantee-type companies) and they are rare in practice | Accepted, with the descriptions above; worth confirming against MCA before relying on the label |
| Year ≥ 1850 | 1850 is the earliest reasonable year (first Companies Act); no real CIN predates 1856 | Anything below 1850 is an error |
| NIC-2008 2-digit divisions | High confidence for the 88 divisions used; mapping an old CIN's 5-digit code to a modern division is the weak point | Only shown for 2009+ CINs, and treated as advisory |
| Existence / status / name | Not derivable from the number | Never claimed |

If a code's meaning is uncertain, the result card still says "valid" or "needs fixing" based on what is certain, and the uncertainty is confined to the descriptive text.

---

## Testing

`npm test` runs 46 tests using Node's built-in runner against `tests/checker.test.js`. They cover:

- Valid CINs (listed/unlisted, legacy states, every company type, lowercase and spaced input, invisible characters, wrapped in parentheses or followed by a full stop)
- Every error class (length, listing, industry, state, year, type, registration number), multiple errors on one line, and the exact wording where it matters
- Repair suggestions (single-character slips, `PVT` → `PTC`, `LTD` → `PLC`, missing LLPIN hyphen, digit/letter lookalikes) and that no suggestion is made when the repair is not a valid code
- Dates: a future year is rejected, the current year is accepted, the year boundary is evaluated in IST
- Names and spaced input: "Reliance Industries Ltd" is not a CIN; a spaced-out CIN is
- "Other" lines: PAN, GSTIN, DIN, multiple IDs, unknown text, wrong-length CIN-like and LLPIN-like input
- List behaviour: blank lines skipped with original line numbers, CRLF and CR, duplicates flagged against the first occurrence, labels and serial numbers around an ID
- Summary arithmetic and a performance test (10,000 lines, checked well under 1.5 s)

Also checked by hand in Chrome at 1440, 768, 390 and 360 px: empty state, the example list, every error type, "Use this", filters, Copy, CSV contents, a 60,000-character line, and a 10,000-line paste.

---

## Accessibility

- Semantic landmarks, skip link, one `<h1>`, ordered headings.
- The textarea has a real `<label>`; the summary is an `aria-live="polite"` region; filter pills use `aria-pressed`.
- Focus is visible on every control (`:focus-visible`). After "Use this" focus moves to the corrected card; after "Show more" it moves to the first newly shown card.
- Status is never conveyed by colour alone: every badge has text and an icon, and red blocks say "has a problem" for screen readers.
- Primary buttons grow to 44 px and filter pills to 40 px on phones; motion is disabled under `prefers-reduced-motion`.
- Works with keyboard only and at 200% zoom.

---

## How AI was steered

I used an AI coding agent throughout: to draft the data tables, the checking functions and the stylesheet, and to review my own decisions. I stayed in control of the product and the domain rules. Concretely:

**What I decided before asking for code.** The stack (plain HTML/CSS/JS, ES modules, no build), the page structure, the FileSure token vocabulary, the interaction model (live checking, click-to-fix, filter pills, CSV, no accounts), and the honesty rules — format only, no MCA existence claim, legacy state codes accepted with a note, LLPINs given their own layout.

**How I steered.**

- Gave the AI the exact FileSure design tokens and snapshot of filesure.in / careers.filesure.in so the page inherits the brand rather than a generic "AI-looking" template.
- Specified the rules and edge cases as constraints up front (blank lines keep line numbers, duplicates flagged, two IDs on one line reported, names not parsed as CINs, NIC-2008 only from 2009).
- Required a DOM-free checking layer with tests, so the same logic runs in the browser and in Node and every rule has a regression test.
- Reviewed the rendered page at four widths instead of trusting the code, and rejected anything that looked like "AI UI" or made a claim the number cannot support.
- Asked for honest uncertainty: the `FLC`/`GAP`/`GAT` descriptions and legacy-code years are flagged in this README rather than presented as certain.

**Where AI got it wrong, how I noticed, and what changed.**

1. **A well-known real CIN got a confidently wrong industry label.** Mapping every industry code through NIC-2008 made Reliance's `L17110MH1973PLC019786` read "Division 17 — Paper", which is absurd for a company incorporated in 1973 (17110 meant textiles under the older classification). Fix: NIC-2008 divisions are applied only to CINs from 2009 onward; older CINs say the code "predates NIC-2008, so its industry code may follow an earlier NIC version"; and an unknown division in a modern CIN is a note, not an error.
2. **A 21-letter company name was parsed as a CIN.** Because spaces are removed before checking, "Reliance Industries Ltd" has exactly 21 letters and was being run through CIN validation, producing five block errors for a company name. Fix: a classifier check (`looksLikeSpacedCin`) so a spaced line is only treated as a CIN if it starts with L/U or is mostly digit-bearing tokens. Test added.
3. **Tidying notes leaked onto lines that weren't codes at all.** Reviewing a screenshot of mixed input showed "Reliance Industries Ltd" carrying "Lowercase letters were read as capitals. Spaces were ignored." under "Not a CIN or LLPIN", and a bracketed LLPIN showing "Formatting ignored: round bracket, round bracket." Fix: normalisation notes only attach to CIN/LLPIN entries, and character names are de-duplicated.
4. **A valid LLPIN was told its hyphen was ignored** — even though the hyphen is part of the code. Fix: the tidy step keeps the hyphen when the line has the valid LLPIN shape. Test added.
5. **Nearest-match repair needed a leash.** A "did you mean" is only helpful if the repaired code passes the full check, so the repair changes one block, re-validates the whole candidate and offers nothing otherwise; hints stay inside the error text (`HM` → "Did you mean MH (Maharashtra)?"). One edge I chose to live with: `ZZ` is one letter from `MZ` (Mizoram), so it still gets that suggestion — which is why the example list uses `XX` (two letters from every code) to show a clean unknown-state error with no guess.

More detail, including the full conversation, is in [`ai-chats/`](ai-chats/README.md).

---

## Known limitations and what I'd do next

- **No MCA verification.** "Valid" means the number is well formed, not that the company exists. A real lookup would need an MCA data source and a small server; the UI already separates "checked" from "not checked", so it could be added without changing the cards.
- **5-digit NIC codes are only described by their 2-digit division.** The embedded table has sections and divisions; class-level descriptions (4-digit) are not included, and pre-2009 codes are not mapped.
- **Company type descriptions for `FLC`, `GAP`, `GAT`** should be confirmed by someone who files these regularly (see the confidence table).
- **Persistence.** There is no history or saved list — refreshing clears the box. Given "nothing leaves your browser", `localStorage` would be a natural optional addition, with a clear button.
- **Spreadsheet paste with two columns** (e.g. name in column A, CIN in column B) comes through as one line per row with both cells; the single ID is found and the rest noted, but a proper column picker would be smoother for that workflow.
- **Repair suggestions** cover common slips, not every permutation; a missing character in the middle of a code usually cannot be guessed safely and is left as an error.

---

## Submission checklist

- [x] Live link, public, no sign-in — [filesure-cin-checker-zeta-seven.vercel.app](https://filesure-cin-checker-zeta-seven.vercel.app/)
- [x] Public GitHub repository with all code and `index.html` at the root — [Surya-github-cloud/filesure-cin-checker](https://github.com/Surya-github-cloud/filesure-cin-checker)
- [ ] Real, unedited AI chat exports (share links **and** Markdown files) in [`ai-chats/`](ai-chats/README.md)
- [ ] 5–10 minute unscripted video: screen + camera, using the tool, explaining the build and the AI corrections above
