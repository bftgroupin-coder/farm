---
name: mobile-responsive
description: Make or keep farm app pages mobile-responsive and check them at phone/tablet widths. Use when building or changing any page or component in this repo, when the user reports layout problems on a phone or tablet, or asks to check/fix responsiveness.
---

# Mobile-responsive pages (farm app)

Farm owners use this app on phones in the shed as much as on a laptop. Every page
must work from **360px** wide up, with no sideways page scroll and touch-sized controls.

## Breakpoints

| Width | Device | What changes |
|---|---|---|
| < 640px | phone | one column; summary tiles 2 per row; tables scroll inside their card |
| 640–1023px (`sm`, `md`) | tablet | still **touch**: keep 44px controls and 16px inputs; top menu bar |
| ≥ 1024px (`lg`) | desktop | fixed side menu; compact buttons (`btn-sm` 36px), 15px inputs |

Write mobile-first: base classes are the phone layout, add `sm:`/`lg:` for wider.

## Building blocks already in the app — use them, don't re-invent

- **App shell** — `src/app/(authority)/layout.tsx` + `components/sidebar.tsx` +
  `components/sidebar-frame.tsx`. Below `lg` the menu is a sticky top bar with a
  Menu button that slides the side menu in from the right as a drawer over the page
  (dimmed backdrop, Close, Escape); at `lg` it is a sticky full-height side menu. New owner pages go
  under `src/app/(authority)/` and get this for free. Add nav links in `nav-links.tsx`.
- **Page wrapper** — `<main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">`.
- **Summary tiles** — wrap `<Kpi>`s in `className="stat-grid"` (2 per row on phones,
  auto-fit 200px tiles above). `Kpi` already shrinks its number on phones.
- **Buttons / inputs** — `btn-primary`, `btn-secondary`, `btn-danger`, `btn-sm`, `input`,
  `textarea`, `label` utilities in `globals.css` already have the right touch sizes.
  Don't set `min-h-9`/`h-9` or `text-sm` on a control directly; that undoes them.
- **Two-column layouts** — `grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]`
  or `flex flex-wrap` with `flex-[2_1_480px]`-style bases. Always `min-w-0` on flex/grid children.

## Rules

1. **Tables**: put the `<table>` inside a box with `relative overflow-x-auto` (both!).
   Give the table `whitespace-nowrap` or a `min-w-[…]` so cells don't squash into
   one-letter columns. `relative` matters: `sr-only` header labels are absolutely
   positioned and escape a non-positioned scroll box, widening the whole page.
   For a table people mostly read on phones, hide secondary columns with
   `hidden sm:table-cell` on both the `th` and the `td`.
2. **Grids**: a bare `grid` column is `auto` and grows to fit a wide child (a table),
   pushing the page sideways. Use `grid-cols-[minmax(0,1fr)]` or `grid-cols-1` + `min-w-0`.
3. **No fixed widths** wider than ~300px without a `max-w-full`/`w-full` escape; prefer
   `max-w-[…]`, `flex-[grow_shrink_basis]`, `minmax()`.
4. **Touch**: tappable things ≥ 44px tall below `lg` (`min-h-11`); real `<button>`/`<a href>`;
   icon-only buttons need `aria-label`.
5. **Inputs ≥ 16px below `lg`** — iOS Safari zooms the page into smaller fields.
6. **Long text**: names, amounts and IDs in narrow tiles get `truncate` or
   `[overflow-wrap:anywhere]`; parents need `min-w-0` for `truncate` to work.
7. **Forms**: `grid grid-cols-2 gap-3` is fine for short fields (dates, amounts) at 360px;
   anything long (description, notes, file) is `col-span-2`/full width.
8. **Headers with actions**: `flex flex-wrap items-end justify-between gap-4` so the
   buttons drop under the title on phones.
9. **Dates and "today"** in server components need `await connection()` first (Cache
   Components rule), otherwise the dev overlay shows an issue on every page load.

## Check it — always, before saying a page is done

With `npm run dev` running, from the repo root:

```bash
node .claude/skills/mobile-responsive/scripts/check-mobile.mjs                       # every page, 360/390/768
node .claude/skills/mobile-responsive/scripts/check-mobile.mjs cows goats --widths 360,1280
node .claude/skills/mobile-responsive/scripts/check-mobile.mjs dashboard --click Menu  # with the phone menu open
```

It signs in as the farm owner (cookie signed with `SESSION_SECRET`; owner looked up in
MongoDB when `MONGODB_URI` is set, else `data/farm.json`), then for each page and width
reports **page overflow**, the **elements sticking out**, and **tap targets under 40px**
(below 1024px only), and saves full-page screenshots (path printed at the end).
Exit code 0 = all fit, 1 = something to fix, 2 = the script itself failed.

Then **look at the screenshots** of the pages you touched (Read the PNGs). The
script catches overflow, not ugliness: check that nothing is cramped, wrapped
mid-word, or hidden, and that the first screen on a phone shows the page's purpose.

## Gotchas

- **Stale Tailwind CSS in dev**: after editing `globals.css` (or adding new files), the
  dev server sometimes keeps serving the old stylesheet, so new classes look "missing".
  Confirm by fetching the CSS (`curl` the `/_next/static/…css` link from the page HTML
  and grep for the class). If it's stale, restart `npm run dev`. Don't "fix" code for it.
- **Git Bash on Windows** rewrites arguments starting with `/` into paths: pass routes
  as `cows`, not `/cows`.
- **Atlas timeouts**: the owner lookup retries 3 times; if it still fails, the network
  can't reach Atlas (check the Atlas IP access list) — retry later.
- Data-dependent layouts (full tables, long names) only show with data. If the database
  is empty, say so and review the table markup against rule 1 instead of assuming it fits.
