# @orchbee/i18n

Private package entries export only symbols consumed in this repository, enforced by Knip `includeEntryExports`. Internal contracts, generated assets and independent conformance evidence retain their owners; their presence does not automatically expand the public entry. New clients add exports for admitted uses.

Locale contracts, formatting runtime, and shipped product translations for Orchbee interfaces.

## React composition

Applications resolve their ordered platform preferences and install one provider above all product presentation:

```tsx
import { getOrchbeeTextDirection, OrchbeeI18nProvider, resolveOrchbeeLocale } from '@orchbee/i18n';
import type * as React from 'react';
import { createRoot } from 'react-dom/client';

declare const product: React.ReactNode;

const locale = resolveOrchbeeLocale(navigator.languages);
document.documentElement.lang = locale;
document.documentElement.dir = getOrchbeeTextDirection(locale);

createRoot(document.body).render(
	<OrchbeeI18nProvider locale={locale}>{product}</OrchbeeI18nProvider>,
);
```

## Non-React formatting

Non-React consumers use the same locale-aware formatter:

```ts
import { createOrchbeeIntl, type OrchbeeLocale } from '@orchbee/i18n';

declare const locale: OrchbeeLocale;

const intl = createOrchbeeIntl(locale);
const formattedNumber = intl.formatNumber(1234);
```

Applications own locale preference, detection, persistence, and document synchronization. This package owns locale normalization, formatting, message descriptors, and translations; it does not read platform globals or mutate document state.

The product website's copy is split by page so pages can change in parallel: `websiteShellMessages` (`website-shell.ts`) owns the chrome every page shares, the client names and summaries, and the 404 page; `websiteHomeMessages`, `websiteTerminalMessages`, `websiteDesktopMessages` and `websiteCliMessages` own each page's metadata and content; `websiteProductMessages` (`website-product.ts`) owns the copy of the product windows the pages draw, which more than one page shows. Each pairs mirrored locale catalogs.

## Catalog structure

Product copy is physically separated by locale and mirrored by product domain:

```text
src/locales/
├── en-US/
│   ├── application-routing.ts
│   ├── desktop-window.ts
│   ├── index.ts
│   ├── keyboard-shortcuts.ts
│   ├── messages.ts
│   ├── projected-terminal.ts
│   ├── terminal-settings.ts
│   └── workbench.ts
└── zh-CN/
	├── application-routing.ts
	├── desktop-window.ts
	├── index.ts
	├── keyboard-shortcuts.ts
	├── messages.ts
	├── projected-terminal.ts
	├── terminal-settings.ts
	└── workbench.ts
```

The application-routing domain owns unavailable-address and navigation-recovery copy. The Workbench domain owns shared navigation and layout copy. The projected-terminal domain owns the transport-independent projected terminal, find, selection, copy, and link experience. The terminal-settings domain owns the Settings page's categories, groups, rows, persistence, and Browser-access-entry copy. The keyboard-shortcuts domain owns shortcut recording, scope, source, conflict, and local-persistence copy. The Desktop-window domain owns native window-state actions and their availability guidance. The Desktop-tray domain owns the status line, tooltip, menu, and one-time notice of Desktop's icon in the Windows notification area and the macOS menu bar. The Desktop-menu domain owns the titles and standard items of Desktop's menu bar, which Electron would otherwise label in English. The Session-switcher domain owns the Session switcher's button, menu, per-Session actions and dialogs, and the window of a stopped Session. The File Bar has one domain for each of its parts, `file-bar`, `file-overlay`, `code-editor`, `file-explorer`, `file-search`, `file-timeline`, `source-control` and `markdown-preview`, whose copy follows [File Bar copy](docs/product-language.md#file-bar-copy). Add each future product domain beneath both locale directories and export the matching descriptors in the same change. Runtime English and Simplified Chinese catalog values never share an authored file. Directory names use the canonical BCP 47 identifier and casing, and catalog tests enforce message-ID and ICU-variable parity across every shipped locale.

`monaco-editor.ts` is not a runtime catalog. Monaco carries its own English and reads each message by index from the pinned `monaco-editor`'s message table; `zhCNMonacoMessageOverrides` replaces the zh-CN entries that table leaves in English or words differently from its neighbors, and the en-US file names the replaced indices. Monaco renumbers its messages between versions, so each index holds only for the pinned version.

## Product language

[`docs/product-language.md`](docs/product-language.md) owns the approved `en-US` and `zh-CN` terminology mappings and repeated interaction labels used during message authoring and review. Catalogs remain authoritative for complete runtime messages. Update the reference and every affected locale catalog together when an approved product-language decision changes.

## Development

```sh
pnpm --filter @orchbee/i18n build
pnpm --filter @orchbee/i18n typecheck
pnpm --filter @orchbee/i18n test
pnpm --filter @orchbee/i18n test:exports
```

The authoring, fallback, and verification contract is defined in [`docs/frontend/localization.md`](../../docs/frontend/localization.md).
