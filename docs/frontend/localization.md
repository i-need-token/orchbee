# Frontend Localization

## Authority and locales

| Responsibility                                                                             | Owner                                                                                      |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| User preference, platform detection, persistence, effective locale, and document metadata  | The composition application                                                                |
| Supported locales, normalization, direction, formatting, descriptors, and shipped catalogs | `@orchbee/i18n`                                                                            |
| Product terminology and repeated interaction copy                                          | [`@orchbee/i18n` product language reference](../../packages/i18n/docs/product-language.md) |
| Visual adaptation to translated content                                                    | [`visual-foundations.md`](visual-foundations.md)                                           |
| Package placement                                                                          | [`package-boundaries.md`](package-boundaries.md)                                           |

| Locale  | Language             | Role                          |
| ------- | -------------------- | ----------------------------- |
| `en-US` | English              | Source locale and fallback    |
| `zh-CN` | Simplified Chinese   | Required in every change      |
| `zh-TW` | Traditional Chinese  | Translated before the release |
| `ja-JP` | Japanese             | Translated before the release |
| `ko-KR` | Korean               | Translated before the release |
| `de-DE` | German               | Translated before the release |
| `es-ES` | Spanish              | Translated before the release |
| `fr-FR` | French               | Translated before the release |
| `pt-BR` | Brazilian Portuguese | Translated before the release |
| `pt-PT` | European Portuguese  | Translated before the release |

Use these canonical BCP 47 identifiers exactly.

- Every product-message addition or change updates `en-US` and `zh-CN` in the same change. A removed or renamed message leaves every catalog, which the type check enforces.
- The other locales may lack messages between releases and show those in English. A change that rewords an English message also removes its translations there, so none says something else.
- No release ships an incomplete catalog: `scripts/check-locale-catalogs.mjs` stops the release workflow, and [Releasing](../RELEASING.md#each-release) translates what it lists first. The script names the domains it leaves out: that of a development page, and the website demo's.
- Release notes are content, not messages: [their package](../../packages/release-notes/README.md) holds the words of every version in the same locales, and the release workflow holds them to the same rule.

These locales cover the GUI clients, the website and their shared catalogs. The TUI, CLI and server authored copy ships in `en-US` and `zh-CN` only; there, every other locale falls back to `en-US`.

English remains canonical for identifiers, comments, and engineering documentation. Localized message values are product assets.

## Locale resolution

Resolve the effective locale in order:

1. Explicit user preference when supported by the application.
2. Ordered operating-system or browser language preferences.
3. `en-US`.

- Normalize each language's variants to its one shipped locale, such as `ja` and `ja-JP` to `ja-JP`.
- Map Chinese by script first: `Hant` selects `zh-TW` and `Hans` selects `zh-CN`. Without a script, the regions `TW`, `HK` and `MO` select `zh-TW`, `CN`, `SG` or no region select `zh-CN`, and any other region is unsupported; never silently map Traditional Chinese to Simplified Chinese.
- Map Portuguese without a region, or with `BR`, to `pt-BR`, and with any other region to `pt-PT`.
- Fall back to `en-US` for invalid and unsupported identifiers.
- Pass the validated locale from the application composition boundary to `@orchbee/i18n`; feature packages never inspect host locale.
- Update rendered messages and the document `lang` and derived `dir` without a page reload.
- Do not rewrite externally produced transcripts or historical external content after a locale change.
- `@orchbee/i18n` never reads host globals, stores preferences, mutates the document, or chooses a locale for an application.

## Catalog and provider contract

Install exactly one localization provider above each product-semantic application interface. Feature packages consume it; they do not create providers, choose locales, or pass translated strings through unrelated layers. Non-React adapters use the same validated locale and catalogs.

`@orchbee/i18n` is the only product localization system; no other workspace imports `react-intl` or owns a product catalog.

| Artifact            | Contract                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Locale catalog      | `packages/i18n/src/locales/<canonical-locale>/<product-domain>.ts`; locale directories mirror domain filenames             |
| English values      | Only under `locales/en-US/`                                                                                                |
| Other locales       | Only under `locales/<canonical-locale>/`, one directory per shipped locale                                                 |
| Descriptor group    | `packages/i18n/src/descriptors/<product-domain>.ts` under `packages/i18n/src/descriptors/`, exported as `<domain>Messages` |
| Descriptor default  | `defaultMessage` references the matching `en-US` catalog value instead of duplicating English copy                         |
| Runtime catalog     | One catalog per locale; `en-US` and `zh-CN` hold identical stable IDs, and the others a subset until a release             |
| Public API guidance | Exported names and consumer examples live in the owning package `README.md`                                                |

Stable IDs and English translator descriptions are source metadata. The package build leaves the descriptions out, and the package tests fail when a built descriptor keeps one. Adding a domain never creates another provider or locale contract.

## Product-message boundary

| Localize                                                                                 | Do not translate                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Headings, descriptions, labels, buttons, menus, tooltips, placeholders, and empty states | User values, item names, file paths, commands, source code, protocol identifiers, logs, or tool output |
| Loading, validation, confirmation, error, status, and notification messages              | Product names and approved technical terms                                                             |
| `aria-label`, `title`, `alt`, and visually hidden product text                           | Raw internal exceptions or boundary diagnostics                                                        |
| Product-authored onboarding and guidance                                                 | Externally produced content                                                                            |

- Internal failures carry stable codes and structured values; the UI maps expected codes to localized messages and unexpected failures to a localized generic message.
- Raw exception text may enter an owned diagnostic channel but never product copy. A tool's own failure line may stand as data in a localized sentence.
- Generic UI primitives receive consumer-visible and accessibility text from their product-semantic consumer.
- Adapt any registry primitive with a fixed-language default before using it in a product surface.

## Terminology and interaction copy

Use the [`@orchbee/i18n` product language reference](../../packages/i18n/docs/product-language.md) as the authority for approved product-term mappings and repeated interaction labels in every shipped locale.

- Consult the reference before adding or changing product copy. If a recurring product concept or ambiguous interaction has no entry, add a concrete decision when the affected product messages are implemented.
- Update the reference and every affected locale catalog in the same change when an approved term or interaction label changes.
- Prefer action-specific labels based on the result: creating, saving, submitting for processing, applying, confirming, acknowledging, canceling, closing, deleting, and removing are distinct actions.
- Do not force identical wording across different meanings or reuse an unrelated message ID merely to obtain consistent text.
- Runtime catalogs own complete context-specific messages. The reference owns stable word choice; it is not a second catalog.

## Message identifiers and syntax

Use stable semantic IDs that name the owning domain and purpose:

```text
navigation.actions.open
navigation.emptyState.title
```

- Never use an English sentence as an ID, encode a locale in an ID, or reuse an unrelated ID because the current English copy matches.
- Add English translator context when placement, tone, or variable meaning is not self-evident.
- Author one complete translatable thought; never concatenate fragments or assume English word order.
- Use named variables such as `{itemTitle}` and ICU MessageFormat `plural`, `select`, number, date, and time arguments.
- Rich text uses named application-controlled placeholders; translations contain no arbitrary HTML and never use `dangerouslySetInnerHTML`.

## Runtime and layout

- Feature code formats exported descriptors instead of rendering product-facing string literals.
- Fallback follows one path: negotiation to `en-US`, missing translation to the English descriptor default, and invalid or missing descriptor to a development error.
- Use locale-aware number, list, date, time, relative-time, and display-name formatters.
- Store and transport locale-neutral values; format them at presentation with the effective locale and an explicit time zone when required.
- Size layouts intrinsically or with `min-height` so translated content can wrap without smaller typography.
- Do not derive fixed widths from English, put required instructions only in placeholders, encode text in images, or truncate required actions, errors, and instructions.
- User data may truncate only when the full value remains accessible.
- Review wrapping, zoom, focus order, keyboard access, and accessible names in every shipped locale.

## Verification

| Check             | Required result                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Catalog parity    | Source descriptors, `en-US` and `zh-CN` contain identical IDs, and no other catalog holds an unknown one           |
| ICU compatibility | Every message parses and corresponding locale values use compatible variables                                      |
| Resolution        | Exact matches, supported variants, invalid input, unsupported languages, and Chinese script and region are covered |
| Rendering         | Representative interfaces render under every shipped locale                                                        |
| Raw strings       | Changed product code contains no unowned visible or accessibility-only product strings                             |
| Language review   | Changed copy follows approved terminology and repeated interaction labels                                          |
| Layout            | Translated text fits under expansion, wrapping, zoom, and narrow layouts                                           |
| Repository gate   | The [applicable root gate](../VERIFICATION.md#merge-gate) passes                                                   |

Assert behavior and message identity by default; assert exact translated output only when locale selection, interpolation, or copy is the behavior under test.

Primary references: [React Intl](https://formatjs.github.io/docs/react-intl/), [message descriptors](https://formatjs.github.io/docs/react-intl/api/#message-descriptor), and [ICU syntax](https://formatjs.github.io/docs/core-concepts/icu-syntax/).
