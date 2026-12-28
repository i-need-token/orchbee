# Orchbee Website

## Commands

Run from the repository root:

```sh
pnpm website
pnpm website:build
pnpm website:preview
```

Development and static preview use `http://127.0.0.1:3100`. Development resolves shared workspace exports to source, so editing translations and tokens requires no library rebuild. The build command prepares the workspace packages the application declares before building it.

## Static delivery

The site is static files in `apps/website/dist/`. There is no request-time rendering, server process, account, analytics service, or reporting endpoint. React renders HTML during the build, and the build renderer is removed from the output. The pages' JavaScript only activates that markup in place and carries no React; every page is complete and readable before activation and without JavaScript. The published script has a budget of 128 kB: `scripts/generate-pages.mjs` fails the build when the JavaScript under `dist/static/js/` exceeds it, which almost always means an activation imported a build-time-only package or the renderer.

The site is one page, home at `/`, which every other language the product ships repeats under its locale, such as `/zh-CN/`. Each language's page contains complete HTML, localized metadata, a canonical link and reciprocal language links, Open Graph and Twitter metadata with `/og.png`, and structured data, all naming `https://orchbee.com`. The build also emits `robots.txt`, a `sitemap.xml` that lists them all, and an unindexed `404.html` in each language directory. `public/_headers` sets security and caching headers for Cloudflare. `public/_redirects` sends `/terminal/`, `/desktop/`, `/cli/` and `/demo/`, addresses of earlier pages that links and search results still carry, to the home page in their language with status 301. Neither file is served itself.

The site also serves the signed update feed that `orchbee update` reads: `/update/<channel>/<platform>/feed.json` and `feed.json.sig`, with `Cache-Control: no-cache`, so a channel move or a withdrawal is seen at once. The tracked source is `public/update/<channel>/<platform>/feed.json.signed` and `feed.json.sig`: the signature covers the exact bytes, so the document keeps a name the formatter leaves alone, and `scripts/generate-pages.mjs` renames it to `feed.json` in `dist/`, byte for byte, and fails the build when a folder holds anything but the pair. A channel or platform without files answers 404. Nothing is tracked before the first update-capable release; the address and the format are frozen from then on, see [Release feed](../../proposals/platform/release-distribution.md#release-feed). A deploy switches both files together; a client that catches one old and one new file is refused and succeeds on its next try.

The site serves the install script `public/install.sh` at `/install.sh`, run as `curl -fsSL https://orchbee.com/install.sh | sh` on macOS and Linux; its header states what it does, its options, and its two test variables. It reads the `stable` feed of its platform from `/update/`, so a platform without a tracked pair gets one sentence and nothing installed. On a Mac older than macOS 13 it stops before downloading anything. Its messages follow `LC_ALL`, `LC_MESSAGES` or `LANG` in `en-US` and `zh-CN`, as the native launchers do, because a piped script cannot reach the localization package. `scripts/release-smoke-macos.mjs install-script` runs it in every macOS release smoke against the row's own files.

The Windows counterpart `public/install.ps1` is served at `/install.ps1` and runs in Windows PowerShell 5.1 and PowerShell 7, as `irm https://orchbee.com/install.ps1 | iex`, or as `& ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) -Version <version> -NoPath` to pass options; its header states what it does, its options, its exit codes, and its test variable. It reads the `stable` feed of `windows-x86_64` the same way and installs the terminal interface and CLI, without the desktop application, through the release's own `orchbee install`, so `orchbee update` keeps that installation current. Keep the file printable ASCII; its header says why. `scripts/release-smoke-windows.mjs install-script` runs it in Windows PowerShell 5.1 and PowerShell 7 in every Windows release smoke against the row's own files.

`wrangler.jsonc` publishes `dist/` as a Cloudflare Worker with static assets only. Deploying it takes these steps:

1. Build the site with `pnpm website:build` from the repository root.
2. Sign in to the Cloudflare account that holds the active `orchbee.com` zone with `pnpm --filter @orchbee/website exec wrangler login`.
3. Deploy with `pnpm --filter @orchbee/website run deploy`. On the first deploy, Wrangler attaches `orchbee.com` and `www.orchbee.com` as custom domains and creates their DNS records and certificates.
4. Check that `https://orchbee.com/zh-CN` redirects to `/zh-CN/`, that `https://orchbee.com/terminal` and `https://orchbee.com/zh-CN/cli/` redirect to the home page in their language, that the page of every language answers, and that an unknown address under `/zh-CN/` returns status 404 with the Chinese page.

Both host names serve the same files; canonical links send search engines to `https://orchbee.com`. The Worker has no `workers.dev` address and no preview addresses.

## Pages and components

`src/website/pages.ts` names the pages and their addresses; `scripts/generate-pages.mjs` renders
every page in every language through `src/composition/prerender.tsx`, and the development server
routes an address through the same table.

A page component only lists its sections in order.

The home page's column is `homeColumn` of `PageShell.module.css`, a container as wide as the screen allows up to 1320 pixels, which every home section composes.

### Adding a section

1. Create the section's directory under `home-page/components/`, with its `.tsx` and `.module.css`.
2. Add it to `HomePage.tsx` in page order.
3. Keep the heading outline whole: the page head is the only `h1`, a section title is an `h2`, and a title inside a section is an `h3`, whatever its size. A message inside a figure is a paragraph, not a heading.
4. Put its copy in the home page's message domain (below) and its tokens in the website block of the token file (below).
5. If it needs script, add an activation module beside it and list it in `home-page/activations.ts`.

### Activation

`src/composition/entry.tsx` runs in the document head before the body renders. It marks the document with `data-js`, and with `data-motion` unless the visitor asked for reduced motion, so styles can show script-only states and leave out motion from the first paint. After the document loads it runs the list in `src/website/activations.ts`: the chrome's activations, then the home page's own list from `components/home-page/activations.ts`.

An activation module is an `activate<Name>.ts` file beside its component that exports one function taking an `ActivationContext` (`src/website/activation.ts`). It finds its component by a data attribute and does nothing on a page without one. A control that only works with script renders `hidden` and is shown by its activation; one that also carries content the page needs renders `disabled` and is enabled by it. Under reduced motion nothing glides, turns or fades. The package declares only its stylesheets as side effects, so the browser bundle keeps the activations and drops every component the entry does not run; no website module may do work when it is imported, and no module an activation imports may import a message catalog, which would bring every catalog into the production script.

Every list runs on every page, so the activation of a component that the 404 page renders too goes in the global list in `src/website/activations.ts` instead of the home page's list, as `activateDownloadOptions` and `activateDownloadDialog` do; it then binds once on whichever page renders the component.

### The first screen and the demos

Most visitors have never heard of Orchbee and give the page a few seconds. Someone who already uses Claude Code or Codex has to be able to say from the first screen alone, without scrolling, what Orchbee is and why they would want it. The head says what it is, and the demos under it (`home-page/components/demo/`) say why: three lines that can all be read at once, each with a window of its own that shows it happen in ten to fifteen seconds. The demos follow one another once and come to rest; pressing a line plays its demo again, and a button stops and starts them.

They are the only part of the page that moves by itself. Every picture below them stands still and shows one thing at a size one can read, because a page that moves everywhere tires the eye and hides which motion matters. Give another part motion only where a still picture cannot make its point.

The page never holds a visitor who scrolls: the demos play by time, not by scroll position, and only while they are on the screen.

After changing the first screen, show a picture of it, and nothing else, to a reader who does not know Orchbee, such as an Agent started outside this repository, and ask what the product is, who it is for and why they would want it.

### Stories

Each demo's window is a `Figure` (`components/figure/`), which tells a story. `tellStory` lists the story's moments, each by the milliseconds after the one before, and the component that draws the picture says at which of them a part shows, a value changes, a text types itself or a counter runs. The build writes those times into the markup, so a new story adds no script: `createFigurePlayer` plays them all and wakes only when the picture changes.

- The markup holds the story at one telling moment, `still`, which is the whole picture for a visitor without script. Choose one that makes the section's point alone.
- Under reduced motion a story plays as well, but its picture changes at once.
- Between two changes the page does no work. Animate only `opacity`, `translate` and `scale`, and mark what turns by itself with `data-turns`, so that it turns only while it can be seen; for one outside its picture's edge the browser works on every frame.

### Screenshots of the client

The home page shows the product in two ways. What a feature looks like is a screenshot of the real client: a few drawn parts on an empty field look put together, while the client with its own content around them looks like the product it is. What moves, compares or lets a visitor try something is drawn (see below). `ClientPicture` (`features/components/client-picture/`) shows a screenshot by its name; `client-pictures.ts` says what each holds and how a narrow page cuts it.

- Each shows one thing, in the state where the client itself puts that thing in front: a dialog, a menu, a floating window, a lit place for a dragged Tab. A light veil in the card's ground color lies over the rest, in place of the client's own dark one.
- The client is a Mac's window and wears another light theme and theme color in each card. The card takes that theme's ground mixed half with white, so eight colors side by side stay quiet and the window begins where the card's words end. The conversation wears the default theme, as most people see it.
- A file holds two pixels for each of the window's, as WebP. Text stays readable: where a page is too narrow for that, it cuts the picture off instead of shrinking it further.
- Every language has a folder of its own in `pictures/`, with the client's words in that language and titles, code and terminal contents in English; a page in a language without them shows the English ones.
- Nothing keeps them in step with the product. After a change to something they show, take them again in every language at once, from the client over a simulated Session as `pnpm web:demo` shows it.

### Drawn product windows

The windows of the demos, of the cards that compare, of the section about sub-agents, of the one about closing the window and of the themes are drawn from the product's real interface as HTML. A window is built from parts that each work alone, so a later picture composes the parts it needs:

- A window keeps its real pixel size and zooms to the width of its nearest container with
  `zoom: min(tan(atan2(var(--ob-comp-website-window-room), <width>)), 1.3)`, which needs no script; a
  holder that is a container as wide as the window keeps it at scale 1. A picture that a narrow
  screen would shrink past reading keeps its size and runs off its field's right edge; a demo's
  window moves over to the column its story has come to (`column`).
- The window's root measures that width, `--ob-comp-website-window-room`, in its `data-drawn-window`
  attribute's rule. Write no container unit in its `zoom` or inside it: before version 27 Safari
  reads one there as another length.
- Safari scales a window with `scale` instead of zooming it, because before version 27 its `zoom`
  leaves lengths in `rem`, as the product's tokens are, at their full size. Every other browser
  zooms, because scaling blurs a window's hairlines. A rule that sizes or moves a window exists in
  both forms.
- The desktop application's drawn parts copy the product's metrics and use the product's own tokens (`--ob-sys-color-*`,
  `--ob-comp-workbench-*`, the product type roles) rather than website tokens, and the product's own
  icons, whose drawings `@orchbee/ui/product-icon-drawings` holds.
- A window shows the product's light look, or the color theme its `theme` names: its root sets
  `data-theme` and `data-color-theme` as the product's does. A token that refers to a theme's colors
  is worked out where it is declared, so one declared on the page's root keeps the page's colors in
  every window; the token file declares those the windows use again under `[data-theme]` or
  `[data-drawn-window]`.
- A drawn terminal takes the `--ob-sys-color-website-terminal-*` tokens: the Orchbee Light terminal
  theme and the terminal interface's own roles under it, and in a window whose `data-theme` is `dark`
  those of Orchbee Dark. The window of the terminal interface (`TuiWindow`) is the one dark window.
- Nothing keeps the drawings in step with the product. After adding or changing a drawn part, and
  after the product changes one, compare it with the product's own interface, which `pnpm web:demo`
  shows over a simulated Session: every difference is a fault of the drawing.
- A drawn terminal draws the signs `⏺` and `⏸` as shapes (`TerminalText`): outside a Mac a font
  shows them as emoji or wider than their cell.
- An Agent shows as the product shows it by default: one that supports the conversation in a
  conversation (`DesktopConversation`), the others in their terminals.
- Terminal contents, and what a person and an Agent write in a conversation, are English in every
  language; the chrome around them takes its words from the product's own message descriptors
  (`workbenchMessages`, `agentConversationMessages`) or from `websiteHomeMessages`.
- Windows are pictures: the root has `role='img'` and a page-language `aria-label`, and nothing inside takes focus.

### Messages

`@orchbee/i18n` owns the website copy in two domains, each with a catalog for every locale: `websiteShellMessages` for the chrome, the download dialog and the 404 page, and `websiteHomeMessages` for the home page's metadata and content. Words the product itself shows come from the product's own descriptors instead, as the drawn windows' Session switcher takes its words from `sessionSwitcherMessages`. A section adds its messages to the home page's domain, in `packages/i18n/src/locales/{en-US,zh-CN}/website-home.ts` and `packages/i18n/src/descriptors/website-home.ts`. Messages mark a command with `<code>` and emphasis with `<b>`; pass `richText` from `src/website/rich-text.tsx` as the values to render them. Each language is phrased independently; commands stay in English in all of them. As for the product's other messages, a change ships its copy in `en-US` and `zh-CN`, and the [other locales](../../docs/frontend/localization.md#authority-and-locales) are translated before a release. Locale addresses are explicit language choices, so the bar's language menu and the footer hold ordinary links that work without JavaScript; with JavaScript they also keep the section the visitor is reading. The site's languages are `ORCHBEE_LOCALES`: a locale added there gets its pages, metadata, language links, 404 page and sitemap entries from the build, and needs its name in `src/website/language-link/useLanguageLinks.ts` and its catalogs.

A message that shows `{` or `}` quotes it (`'{'`), since braces start a placeholder.

### Tokens

The website's colors, type, shadows, motion, layers, and lengths live in the website block of `packages/design-tokens/src/tokens.css`, whose colors are the dark look's; the `:root[data-theme='light']` block after it gives the home page's bright look its own semantic colors and shadows. Component styles use only these tokens; `pnpm lint:styles` enforces the style contract. A section adds the tokens it needs to the block, keeping each group sorted, then runs `pnpm generate:design-token-inventory`. When two branches both add tokens, keep both insertions and regenerate the inventory. A tracked type role registers `--ob-sys-typography-website-<role>-tracking` right after its role, in `em`, and the component sets it on `letter-spacing` beside the `font` shorthand. Media queries use the shared breakpoints of `@orchbee/design-tokens` (`64rem`, `48rem`, `40rem`).

## Release state

`src/website/release.ts` is the only release switch. While `release` is `{ published: false }`, every call to action leads to the source build in the [GitHub repository](https://github.com/i-need-token/orchbee), and the install section shows the source commands. Once a release is published, its value names the version and, in `downloads`, the download of each platform the release published. The `PLATFORMS` catalog in the same file describes each platform: its choice, its installers, its install commands and its copy keys. The install section and the download dialog both show the download options (`components/download-options/`), built from that catalog in the order a visitor decides: the choice of platform, every catalog platform in catalog order; the chosen platform's desktop application, its first published installer the main button, or a line that says the platform is not out yet; then one command line block, the npm package first and then the install commands of every published platform. Without script every platform shows, one under another; after hydration the choice opens on the visitor's platform. The Download buttons in the home page's bar and head, and the 404 page's navigation bar, open the download dialog, and lead to the install section without script. The home page's line of facts and the install section's lead test `offeredPlatforms`, which reads the same catalog, so they name macOS and Linux only while each is published. A command that several published platforms offer, such as the install script of macOS and Linux, shows once under its `sharedLabel`.

To add a platform, in this order:

1. In `release.ts`, add the platform's download keys to `ReleaseDownloads`, one per installer. In `scripts/website-release.mjs`, add the platform to the `downloads` table with each of those keys and its file name; the release script refuses a release that publishes a platform missing from that table. `pnpm website:release <version>` then writes its download into the `release` block under that key, once a release publishes that installer.
2. In `release.ts`, add a `PLATFORMS` entry with `id`, `name` (its copy key), `icon`, the browser `visitor` pattern, `variants`, `commands` and `install`. The pattern must not match Android, whose platform string also starts with "Linux". Each variant has its `download` key and `label`, the copy key of its button; the first published variant is the platform's main button. `commands` lists the platform's install commands, if any, each with `sharedLabel` when another platform offers the same command. `install` holds the copy of the platform's desktop application: `title`, `detail` and, for what a user will find unusual, `note`.
3. Add the platform's icon to `PATHS` in `components/icon/Icon.tsx`, under the name the entry's `icon` gives.
4. Add every copy key the entry references to `packages/i18n/src/descriptors/website-shell.ts`, each with a description for translators, and to the locales a change needs, `en-US` and `zh-CN`. Run `pnpm --filter @orchbee/i18n build`; the typecheck names a key that a locale lacks or the catalog does not know.
5. Update the sentences that name platforms. They are copy, not generated: the install section's lead (`installLead*` in `website-home`) and the home page's line of facts (`facts*` in `website-home`), both chosen by `offeredPlatforms`. Each needs the new platform in `en-US` and `zh-CN`, and its translations in the other locales are removed until they name it too.
6. Run `pnpm --filter @orchbee/website typecheck` and `pnpm --filter @orchbee/website test`. Then check the install section and the download dialog at 400 and 1440 pixels in `en-US` and `zh-CN`, with a visitor of each platform.

Nothing else needs a change: the platform choices, the desktop applications, the command line block and the visitor's opening choice all read the catalog.

`pnpm website:release <version>` (`scripts/website-release.mjs`) moves the download buttons and the update channel together, so they always name the same version. It reads the platform rows the release published from the feed documents its `SHA256SUMS` lists; Windows must be among them, and each must be a platform the website offers a download for. For each row it fetches the feed pair anonymously with the system curl, verifies the signature with `RELEASE_KEYS` before reading the feed, checks the feed against the reader's rules and the version, confirms the row's download is public, and downloads the archive the feed names to check its size and SHA-256. Only then does it write every row's tracked pair and the `release` block, and remove the pair of any platform of the channel the release did not publish; any failed check writes nothing. A draft or a missing asset answers 404 and is refused with what to do. Running it with an older version withdraws a bad release. `pnpm --filter @orchbee/website test` refuses a tracked pair that no release key signed or whose version differs from `release.version`.

## Type, brand, and look

Geist and Geist Mono set the pages; JetBrains Mono is reserved for the text of drawn terminals. Chinese, Japanese and Korean text uses the visitor's system fonts. All three come from Fontsource packages and are served from the site itself; the build never inlines them, because the Content Security Policy loads fonts only from the site. The windows the pages draw show a Mac to every visitor, so their interface text is set in a Mac's fonts; where the visitor's system lacks them, Inter and DejaVu Sans Mono stand in for their Latin text, which the build copies from `resources/fonts/` to `/fonts/` and only a system that needs them fetches. Their notices are in the repository `THIRD_PARTY_NOTICES.md`.

The 404 page has the site's dark look. The home page has a bright one, which `pageTheme` in `src/website/pages.ts` sets as `data-theme='light'` on its root. Agent states use the product's fixed status colors. The three text colors keep a contrast of at least 4.5:1 on the page and on the raised surface, the quietest one included; text inside a drawn window keeps the product's colors instead.

The navigation bar, the home page's bar and the favicon use `resources/icon.svg`; `favicon.ico` and `apple-touch-icon.png` are copied from `resources/brand/`. The mark carries its own tile and corner radius, so do not crop, recolor, or round it again in page styles.

`public/og.png`, 1200 × 630 pixels, is what a shared link to any page shows: the slogan beside a [screenshot of the client](#screenshots-of-the-client), in English for every language. The repository's social preview on GitHub is the same picture at 2560 × 1280; replace both together.

## Privacy

The site stores nothing in the browser. Production has no cookies, third-party fonts, scripts, or pictures, analytics, beacons, or telemetry. The pages' Content Security Policy forbids inline styles, connections, forms, plugins, frames, and external resources. Hosting access logs are outside the website code.

## Verification

Run the applicable root gate in [Verification](../../docs/VERIFICATION.md), plus `pnpm website:build` when changing pages, static generation, fonts, or delivery. `pnpm --filter @orchbee/website test` checks the server-free rendering rules for every page in every language and both release states: one headline, no `style` attribute, same-origin resources only, each release state's calls to action, and the canonical and language links of each page.

Review the generated site through `pnpm website:preview` in a real browser: full-page pictures at desktop and narrow widths in every language whose copy or layout changed, the published and unpublished states, and the 404 pages. Look at them in Chrome, Firefox and Safari's engine, and in that engine's older versions too, where drawn windows and Chinese line ends have gone wrong while every other browser was right; Playwright brings the engine to every system, and an older Playwright release brings an older one. Also check keyboard focus, the menu at narrow widths, copy buttons, the language menu, reduced motion, disabled JavaScript, and the absence of requests to other origins. On the home page, watch the three demos play one after the other and come to rest, press their lines and the pause button, scroll past them while they play, and dress the window in several themes with the pointer and from the keyboard, at desktop and phone sizes. A computer whose animation effects are off, as in Windows' accessibility settings, asks every page for reduced motion, so check there that the browser does not before judging how the page moves. These browser checks are manual evidence, not covered by the unit suite.
