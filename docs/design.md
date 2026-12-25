# Design system

Brand boards live outside the repo at `~/priors-brand/index.html`.

## Rules

- No taglines, no pills or chips, no gradients.
- Never hardcode a hex color in a component. Use the tokens. (The share-card renderer and page presets are the exceptions: they define palettes.)
- No em dashes in user-facing copy.
- One accent: indigo, the dot of the i in the wordmark.

## Tokens

Defined in `src/app/globals.css`.

| | Light | Dark (`:root[data-theme="dark"]`) |
| --- | --- | --- |
| Background | bone `#FBFBF9` | warm near-black `#141413` |
| Raised surface (`--white`) | white | `#1C1C1A` |
| Ink | `#1A1A1A` | `#EDECE6` |
| Accent text (`--indigo`) | `#2F4FB0` | `#9AABF5` |
| Button fill (`--indigo-fill`, text `--on-accent`) | `#2F4FB0` | `#3E5BC2` |

Plus warm grey, hairlines, and `--brand-i` for the wordmark's i.

`src/onboarding/onboarding.css` uses the same tokens; it defines only the primary button's hover and depth shades (`--indigo-fill-hover` and the two `--indigo-depth-*`).

## Type

Newsreader (display and serif), Inter (text), JetBrains Mono (numbers). Themed pages bring their own: see `docs/pages-and-sharing.md`.

## Large screens

The data page grows with the screen (`src/components/builder.css`, `builder-size.ts`). From 1024px it centers within 1720px; from 1280px the ranking's text scales 1.1×, from 1600px 1.2× (`--t`). Charts never sit under a CSS zoom (ECharts misreads the pointer there): they take the same scale through `ChartPalette.size` (text, marks, plot height, ranking row pitch), which is 1 everywhere else. Phones keep their layout, with slightly larger chart dots.

## Light and dark

`src/components/Theme.tsx`. System default; the light/dark button in every header (and the Mode control on `/settings`, which also offers System) pins `localStorage["priors:theme"]` (mirrored in the `priors_theme` cookie). No flash of white for a dark system: the root `viewport` declares `colorScheme: "light dark"`, and an inline `<style>` (`THEME_CRITICAL_CSS` in `src/lib/theme-critical.ts`) paints the dark page color while `<html>` has no `data-theme`, so the first paint is dark even before the stylesheet or the head script run. The head script then sets the real scheme.

**Site theme.** `/settings` (`SiteSettingsPanel` in `SiteSettings.tsx`; an advanced page no menu links to, see docs/pages-and-sharing.md): any page theme (`THEME_CHOICES`) can be the visitor's theme for the builder, Explore, model pages and onboarding. `src/lib/site-theme.ts` turns a preset into site tokens (`presetStyle` plus the wordmark i and the primary button's hover and depth shades) and sets them inline on `<html>`; Priors sets nothing. `localStorage["priors:site-theme"]` holds the id and both modes' tokens so the no-flash script paints them before React. Single-mode themes force the scheme (Midnight is always dark). The root `ChartPaletteContext` uses `paletteFor(preset)`, so lab colors and chart style follow. `.page-root` sets its owner's tokens on top, so published pages are unchanged; family stylesheets (layout details) apply only on pages.

The picker also has "Explore themes", a library of extra looks (see `docs/pages-and-sharing.md`); a library theme is a site theme the same way.

- The no-flash script is first in `<body>`, not in `<head>`: in `<head>` it caused a hydration error on static pages.
- The root `ChartPaletteContext` switches charts between `LIGHT_PALETTE` and `DARK_PALETTE` (or the site theme's palette).
- Lab colors have dark-tuned versions. Never read `lab.color` directly for display: use `markColor()` in charts and `useLabColor()` in the DOM.

## Phones

The data page (`Builder.tsx`, since 2026-12-07) is the ranking as upright columns (`RankColumns.tsx`), then one chart at a time under a row of chart names (`ChartTabs.tsx`; a link's `?c=` or `#anchor` opens on its chart; from a laptop up the chosen chart's tools sit at the right end of that row, which keeps their measured width free, so the chart starts with its title). The mix is a drawer (`MixDrawer.tsx`): beside the page from 1024px, which narrows so the columns re-sort in view while you drag, and a sheet over the lower window below that. It opens only when asked, even on a mix of your own, and closes with its corner button, Escape, or a downward drag on phones. On phones the chart names are one row that slides sideways. The data page and personal profiles keep one row at every width. Only the ranking scrolls horizontally when its columns cannot fit. Any small control takes `.hit`, which gives it a 40px tap area on touch screens without changing how it looks.

## Motion

- Rankings are keyed rows moving between list-local positions. See `docs/charts.md` for why viewport FLIP is banned.
- Animations honor `prefers-reduced-motion`.
- Detail pages use `PageTransition.tsx` and `transitionTypes` on links. Data and the model and benchmark directories switch without full-page animations.
- `NavProgress.tsx` answers a link's click at once with a thin bar until the new page arrives. Between the click and the arrival a `history.replaceState` makes the router drop the navigation, so URL writers on a timer check `leaving()` first (`nav-progress.ts`).
- Controls whose change redraws charts (model checkboxes, the cost chart's scatter and bars switch) use `useOptimistic` and `startTransition`: the control answers now and the charts follow.

**Disclosures and dropdowns.** A collapsible section's summary takes `.disclosure` (`.disclosure-inline` when it sits in running text): one drawn chevron on the right, never a text glyph or the browser marker. Every `<select>` gets the same chevron from `globals.css`, and long values end in an ellipsis clear of it.

## Calculation settings

The mix's Calculation settings dialog (`CalculationSettings.tsx`, `calculation-settings.css`; redesigned 2026-11-20 after Adam called the long scrolling version confusing) has four tabs. **Settings** holds every setting on one screen with no scrolling at desktop and tablet widths: a label column and a control column, the scoring method as three cards, two checkboxes for missing scores, the strictness slider with one live sentence, and one checkbox chip per benchmark for Required. Each long explanation sits behind its info button, one open at a time. **Breakdown** is one model's calculation, **Left out** lists the variants the settings exclude (its count is on the tab and changes as you move strictness), and **Sources** has the Artificial Analysis note and the source list. The dialog hangs from a fixed top and its title and tabs stick, so switching tabs moves nothing. All four panels stay mounted (the Sources panel checks for newer data).

## Benchmark quality panel

A benchmark page's quality panel (`QualityPanel.tsx`; redesigned 2026-11-20 after Adam asked for something readable at a glance instead of rows of methodology) opens with the score as a ring dial, then one card per part of the score in a grid. Each card has the part's own icon (calendar for recency, stopwatch for new models, a lock that is open for a public test set), its name, a ring showing its score out of 100, the answer in a few words ("Public", "41 of 41 new models, same day") and the question it answers (`QUALITY_FACTORS[].ask`). The share of the score is a small figure in the corner. How each part was worked out, the points, and stars and page uses sit under one closed disclosure below the grid.

## Benchmark page header

`BenchmarkHeader.tsx` (small parts in `header-ui.tsx`, text rules in `src/lib/benchmark-header.ts`, styles in `benchmark-header.css`, classes `bench-top-*`) is the top of `/benchmarks/<id>`, in the page's own order: crumb, name with the star (icon and count) riding the last word, the description, warnings, the Version and Category menus, then one row of icon facts. A long description closes to a whole sentence (`shorten`, 175 characters, 120 on phones) with a chevron after its last word that opens the rest in place. Each warning (stopped publishing, series break, superseded, stale, notice) is one short sentence with an indigo icon and a medium-weight lead, and one chevron after the first opens every row to its full wording and the link to the publisher's method; the `data-*` attributes checks use (`data-series-break`, `data-stopped-publishing`, `data-benchmark-notice`) stay on the rows. The facts row is the quality ring (a link that scrolls to the panel and outlines its total card; the one `data-quality-summary`), Priors Recommended, test set, model count (indigo when under 8), updated date, "Best setting" for best-measured boards, and the source host; each has its sentence on hover, focus or tap (`Tip`, drawn in the window). The height of the description and warnings eases open and closed and is instant under reduced motion. The header is memoized, since the page re-renders on every setting.

## Site nav, search and the mix menu

Every standard page uses one header, `SiteHeader`, so height (56px), spacing and contents match: the wordmark, four of the five places with icons (`SiteNav`, icons from 1024px), the universal search as an open field from 1024px (growing into the free space up to 340px; an icon below that), Rank models, the page's own actions, sign-in and settings. Data uses the same header during loading and editing. Its share and account actions sit on the right, and its desktop header stays pinned while the ranking scrolls. Published pages keep their own headers. On a phone every header is one row without the places, which are a bar at the bottom of the window (`PhoneTabs`, `.site-tabs`): Data, Models, Benchmarks, Explore and Search. It slides away while you scroll down, returns on any scroll up, shows at the end of the page and steps aside for a keyboard; `--tabs-h` lifts everything else pinned to the bottom (notices, toasts, the selection bar) above it, and the body is padded by it. Published pages have no bar: their phone header ends in a menu. Narrow widths shorten rather than wrap (`.top-bar` rules in globals.css): "Rank" for "Rank models", Support as its heart, and on the Data page's header below 412px no heart (the footer keeps Support). Between phone and 768px the Builder's actions take a second row, as published pages' do below 1024px. The footer leads with the wordmark beside the five places and uses the header's side padding. Search (from Faye Quepeerzade's header mockups, November 2026; merged with the assistant in December) is one bar for finding and asking (`AskHost`, mounted by the root layout; how it reads a query is in `docs/assistant.md`); the header's field (from 1024px; from 1280px on published pages; an icon below that), the phone bar's Search and ⌘K or Ctrl+K open it. Its code and data come when the pointer reaches a search field, ⌘ or Ctrl goes down or it opens; pages with a ranking fetch the code once settled. The rank page's script budget is checked in `interactions.mjs`. It searches models, labs, benchmarks, pages, people and actions. Model results use the same lab logos and theme colors as the directory. The score column keeps the published 0 to 100 scale. Narrow screens keep the number and drop the bar. Reopening retries a failed load. An exact model name comes first in its group, even for an older model. The Models directory follows the same rule unless the visitor picks another sort. "/" opens the bar where a ranking is on screen and is left to the page's own search box elsewhere. On the Builder the ranking's title is the mix name and opens the mix menu (`MixMenu`, the same mockups, which replaced the header's tab strip): the open mixes to switch between (with their top three labs when the mixes disagree about them, scored one mix at a time once the menu is on screen and kept for the next open: `src/lib/mix-leaders.ts`), a new mix (a copy of this one, named for what it holds, e.g. "AIME + CritPt", and open for renaming), rename this mix in place, close it when more than one is open or reset it to the default when it is the only one and yours, then Rank models and Change the mix. Arrow keys, Home, End and typing a letter move through the rows; Esc hands focus back to the title. Under the title one line, `SourceLine` (`source-line.css`), says whose scores these are and how old: "Artificial Analysis, updated 15 h ago" (your own mix says "3 benchmarks" instead). The age is read after hydration on a minute clock (`use-now.ts`), reads in ink instead of grey once the data is over three hours old (`freshness.ts`), and its button opens the sources behind it with each one's last fetch (a failed one is named). On phones the line shares the row with the toolbar.

## Rank models: the header button

Rank models is a blue button at the right of every header (`RankButton`, `.rank-btn`), left of the page's actions, on every page except /rank; on a phone it sits in the one top row. The footer, the Builder's "Rank models" line and the mix menu still link it. Clicks send `rank_cta_clicked`. It replaced a floating bottom-right button on 2026-12-05 (Adam's call, from a header and bottom-bar mockup); that button had tied a header link in a 50/50 test (2026-11-27 to 11-29: 3.2% against 3.0% of about 1,400 visitors per arm, p = 0.81).
