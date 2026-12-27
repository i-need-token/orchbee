# Frontend Settings

## Authority and scope

This standard owns the presentation and interaction contract for Orchbee-authored Settings
experiences across browser and Desktop React interfaces. It governs Settings surfaces, navigation,
search, setting rows, scope and source disclosure, control selection, commit feedback, reset, and
entry points into related management tasks.

The domain that owns a setting still owns its value semantics, supported scopes, default,
precedence, persistence, synchronization, security boundary, side effects, and compatibility. A
Settings surface presents those facts and emits semantic intent; it does not become a second owner
or infer policy from rendered controls.

Cross-client setting meaning and scope follow [`INTERFACE-DESIGN.md`](../INTERFACE-DESIGN.md).
Design the native counterpart with the GUI setting; distinguish shared value semantics from
Client-local presentation and from whether synchronization is actually supported.

Surface admission and bounded editing tasks follow
[`dialogs-and-forms.md`](dialogs-and-forms.md), visual geometry follows
[`visual-foundations.md`](visual-foundations.md), semantic effects follow
[`actions.md`](actions.md), keyboard entry points follow
[`keyboard-shortcuts.md`](keyboard-shortcuts.md), and product copy follows
[`localization.md`](localization.md). Reviewed compositions and their ownership follow
[`experience-components.md`](experience-components.md).

This document defines reusable cross-workspace rules. Package-owned references remain authoritative
for individual setting catalogs, value schemas, persistence adapters, platform capabilities, and
current product behavior. Existing surfaces receive this review when materially changed; a touched
surface must not introduce or expand a nonconforming pattern.

## Setting model

A **setting** is a durable, revisitable choice or policy that changes subsequent product behavior.
The model distinguishes:

- the **explicit value** written at one scope;
- the **effective value** that currently governs behavior after precedence and availability are
  resolved;
- the **scope** whose state may be edited, such as account, organization, project, workspace,
  device, or session; and
- the **source** that supplied the effective value, such as an explicit override, inherited policy,
  platform default, or product default.

Every new or materially changed setting has one owning record with these fields. The record may live
in types, a package reference, a manifest, or a combination of them, but it must be reviewable
without reverse-engineering the rendered page.

| Field                | Required decision                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------- |
| Identity and owner   | Stable identifier, domain owner, and allowed writers                                          |
| Placement            | Category, section, localized label, description, and search aliases                           |
| Value                | Type, valid domain, canonical default, and absence semantics                                  |
| Scope and source     | Supported write scopes, precedence, inheritance, enforcement, and effective-source projection |
| Storage and security | Persistence owner, synchronization policy, locality, sensitivity, and retention               |
| Availability         | Platform, capability, permission, plan, policy, and dependency guards                         |
| Commit               | Immediate or staged policy, validation boundary, commit point, and failure recovery           |
| Effect horizon       | Whether the result affects current work, new sessions, new resources, reload, or restart      |
| Recovery             | Per-setting reset, inherited fallback, undo when supported, and destructive consequences      |
| Evidence             | Model, deterministic tests, Stories, accessibility path, and applicable system evidence       |

Settings metadata is a shared contract, not a mandate for one schema-driven renderer. A generic
renderer must not erase domain-specific controls, explanations, validation, or management flows.

## Admission and separation

- Admit a value to Settings only when people may reasonably revisit it and expect the choice to
  persist for its declared scope. A value needed only for one foreground outcome stays in that task.
- Do not ask for values already known from authoritative context, safely derivable, or irrelevant
  until a later task.
- A command, status, diagnostic, migration, credential exchange, or collection of resources is not
  a setting merely because it is reachable from Settings. Present it as a clearly named action,
  summary, or dedicated management surface.
- A row with no available value and no current prerequisite is roadmap, not Settings. Do not use a
  disabled control or “coming soon” badge to advertise future capability.
- Hide a capability that is irrelevant in the current environment. Keep it visible only when it
  explains an effective behavior or the person can satisfy a current prerequisite; then state the
  reason and recovery beside the control.
- Do not turn legal consent, irreversible deletion, or acknowledgement of a severe consequence into
  a casual toggle. Use the owning reviewed flow and confirmation boundary.
- The page shows only settings people feel in the application. A key that changes only what the
  `orchbee` command does stays in `config.toml`, where its reference and `orchbee config` describe
  it.
- An information category, such as About, states facts about the product and offers their actions;
  it holds only a setting that governs those facts, such as automatic updates under the update
  control. It comes after every settings category and has no settings-file row; Settings search
  lists its settings and leaves its facts out.

## Surface and information architecture

Settings is a large dialog over the workspace or a dedicated window. Desktop and wide browser hosts
present it as a dialog that centers over the application below the window's own controls, grows to
a large fixed maximum, and leaves the workspace mounted, inert and dimmed by a scrim behind it. It is
named and modal (`role="dialog"`, `aria-modal="true"`); its close button, Escape, and a press on the
scrim return exactly where the person was. A compact Dialog stays only for a bounded editing or setup
task admitted by the Dialog and Forms standard; it is not a container for the Settings catalog.

- Organize categories by a person's goal and vocabulary, not source folders, packages, storage
  keys, or implementation teams.
- Keep the primary hierarchy shallow: named groups may contain categories, while a category owns
  stable purpose-named sections. Do not add another permanent navigation tier merely to reduce row
  count.
- Give every category one localized heading. Under it, each group is a small muted heading and one
  card whose rows are separated by quiet hairlines; do not wrap each row in its own card. A category
  with three or fewer settings may be one unnamed card.
- Use a dedicated subpage when a domain owns a collection, history, credential lifecycle, complex
  conflict resolution, or repeated add/edit/remove tasks. Preserve a clear path back to the parent
  category.
- Do not create an “Advanced” dumping ground or fold. Name the outcome or domain. Rare and
  expert-only values stay in their governed configuration file; the page ends with one row that
  names that file and offers to open or copy its path, instead of duplicating a partial editor.
- Keep category identifiers and deep links stable when the host supports linking. Reordering for
  presentation never changes the setting's identity or owner.

## Visual composition

Desktop and wide browser Settings surfaces use the page, density, hierarchy and row treatment below,
implemented with Orchbee's semantic tokens and shared primitives.

- Divide the dialog into one navigation column at its start and one content pane. The navigation
  column owns search and category navigation; the content pane owns one category heading and its
  groups; the close button sits in the dialog's top-end corner over the content. One subtle boundary
  between the columns is enough.
- Give the navigation column a one-step semantic surface contrast from the content pane. Show the
  selected category with one restrained neutral fill; give each category a monochrome line icon
  subordinate to its label.
- Center the content in one column with a moderate maximum width. Keep the hierarchy plain: a
  compact category heading, then groups. Do not add a hero, dashboard chrome, or decorative
  illustration.
- Every row carries a name, an always-visible one-line description that wraps to two lines at most,
  and exactly one control aligned to a consistent trailing column. Avoid floating explanatory panels
  that obscure other settings.
- No action changes a row's or a group heading's height, so the page never jumps under the pointer,
  except a confirmation. An action that appears on hover or only after a change, such as Restore
  default, keeps its place reserved while hidden; a confirmation replaces the action in place, and
  the second click of the double click that asked does not answer it. Its explanation takes the
  description's place whole, past the two-line limit, so the row may grow while it asks and returns
  to its height once it ends. An editor or a longer explanation opens on a child page instead of
  expanding the list. Only a dependent setting that follows the chosen value may add or remove rows.
  A fact about one row, such as a default shortcut that a configured command holds, is a marker
  beside the row's control with the detail in its tooltip and accessible description, never an
  extra line.
- Every change applies at once; the page has no Save, Discard, or footer.
- A value people judge by eye, such as the terminal's font, size and colors, shows a preview of the
  candidate: the highlighted entry of an open picker, a valid typed draft, or a previewed theme,
  else the committed value. The preview spans the row under the name and control of the last setting
  it shows whose change alters its height, so it grows below every control it follows. Choices drawn
  as pictures of themselves, as the themes are, need none. A preview is local and reversible, as in the
  terminal interface's [commit and preview](../tui/settings.md#commit-and-preview) rule, and never
  sends a request. The terminal interface previews by repainting its whole frame, workspace
  included; the window shows the candidate over its whole area in a theme quick pick instead, and
  Enter stores it in its polarity's slot, so the window shows what the app appearance selects.
- A long list is one card with one entry per line. When it holds more than eight entries, its first
  line is a filter box with the shown count.
- A page-wide notice, such as a persistence failure or a missing permission, is a dismissible banner
  above the category heading when it holds from the moment the page opens. A notice that an action
  causes, such as a refused value or a failed save, is a dismissible line that floats at the content
  pane's foot, in the place of the terminal interface's Settings status line; it never pushes rows
  down.
- A setting that only matters under another setting's value, such as custom colors under a Custom
  color mode, appears only while that value is chosen.
- Group cards take a moderate surface radius; shadow stays reserved for transient anchored surfaces.
  Accent color identifies interaction or selection, not decoration.
- Keep the navigation column stable while the content pane scrolls. The navigation column scrolls
  independently only when its categories overflow; avoid nested content scrollers.
- Open a complex management destination, one entry's editor, or a diagnosis as a child page in the
  content pane with a Back action above its title. The child page replaces the category's content,
  Escape goes back before it clears search or closes Settings, and going back restores the list's
  scroll offset and focus. Do not stack another catalog-sized modal over Settings.
- At narrow widths, stack the navigation above the content instead of squeezing two columns, and
  preserve the same hierarchy and back path.

## Search and discovery

A Settings surface with more than one category provides global search. Search is navigation, never
mutation.

- Match localized setting names, descriptions, and reviewed aliases for currently available
  settings and management entry points. Never index secret values, user-entered content,
  hidden roadmap, or diagnostic output.
- Normalize case and whitespace, require every entered term to match, and make ranking and
  tie-breaking deterministic. Rebuild the index when locale or availability changes.
- A result names the setting and its category. Show scope, source, platform, or status only when the
  exception helps distinguish the result; do not decorate every result with redundant metadata.
- Typing filters every available category in place: the content pane shows only matching rows,
  grouped under their category names, and each match keeps its working control. Clearing the query
  returns to the selected category.
- Escape first clears a nonempty query. Provide an explicit plain-words empty state without
  replacing the stable navigation model.
- Search aliases are product copy and ship in every supported locale. A locale switch does not
  require people to know labels from the previous locale.

## Scope, source, and inheritance

- When more than one write scope is supported, identify the active scope before the controls and
  never silently write to a scope inferred from the last page visit. A scope switch must resolve any
  staged draft before displaying another scope.
- Project the effective value and its source from the owning domain model. The UI never reimplements
  precedence by comparing optional values or storage records.
- Distinguish “Reset to inherited” from “Reset to default.” Removing an explicit override reveals
  the next valid source; it does not manufacture a new explicit value equal to today's default.
- When organization, permission, or platform policy enforces a value, show the effective value with
  a lock or source explanation and make the unavailable edit affordance programmatically clear.
  Disabled styling alone is not an explanation.
- Mark a setting local-only, unsynced, or platform-specific when that exception affects expectation.
  Do not badge the ordinary synchronized case on every row.
- If a source disappears or becomes invalid, resolve the next effective source through the domain
  owner and disclose any degraded state. Never retain a visually selected value that no longer
  governs behavior.

## Row composition

The standard row has a persistent visible label, optional supporting text, current state, and the
smallest semantic control that can express the value. On wider surfaces, copy and control may align
in stable columns; on narrow surfaces they stack without changing reading, focus, or announcement
order.

- The description says in one line what the setting changes, or a non-obvious consequence, scope,
  dependency, privacy boundary, effect horizon, or recovery rule. Do not repeat the label or narrate
  how to operate a standard control.
- Keep frequently scanned values visible. A tooltip cannot be the only place that explains a
  consequence, lock, error, or reset behavior.
- Use typography, grouped surfaces, separators, spacing, and control geometry from Visual
  Foundations. Do not create hierarchy through arbitrary bold text, nested cards, or one-off widths.
- Present known context as text or metadata, not as a disabled text field. A disabled setting
  control is reserved for a real value whose edit is currently prevented and whose reason is shown.

Choose controls by value semantics:

| Value or intent                    | Preferred control and boundary                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| Independent reversible boolean     | Switch with a positive label describing the on state; commit at activation                        |
| Several independent selections     | Checkbox group; never use one checkbox as a generic substitute for a standalone switch            |
| Two to five comparable choices     | Radio group; use a segmented control only for short, familiar, equal-weight choices               |
| Longer or space-constrained choice | The shared Select or a searchable combobox with stable option identifiers; never a native select  |
| Exact text or bounded number       | Semantic input with units, limits, format, and validation; do not use an untyped generic field    |
| Approximate continuous value       | Slider, with an exact input or displayed value when precision matters                             |
| Color, theme, font, or path        | Domain picker with preview and an explicit canonical value when expert entry is useful            |
| Keyboard binding                   | Dedicated recorder with conflicts, platform rendering, removal, and reset                         |
| Resource collection or account     | Summary plus a “Manage” action into a dedicated surface                                           |
| Secret or external credential      | Bounded secure setup with explicit verification; never a persisted ordinary Settings draft        |
| Command or destructive operation   | Outcome-named button with the action, cancellation, and confirmation contract appropriate to risk |

## Commit and effect lifecycle

Every setting declares one commit policy. Do not make people guess from the presence or absence of a
footer.

- Commit an independent, reversible setting at its owning control. A switch or finite selection
  commits on activation; text and numeric editors commit only at their declared valid boundary,
  such as blur or Enter. Do not add a page-wide Save button to otherwise immediate settings.
- Use a staged draft only when several values form one atomic configuration, validation must inspect
  them together, or commitment starts an expensive or external effect. Keep that draft in one
  bounded section or dedicated task surface with one outcome-named primary action and visible dirty
  state.
- Never mix immediate rows and an undisclosed page-wide draft. If both policies are necessary, make
  their boundaries visually and semantically separate.
- State the effect horizon before commitment when a change applies only to new terminals, future
  conversations, newly created resources, reload, or application restart. “Saved” never implies
  “already applied.”
- Show pending state at the setting and scope that owns the operation. Deduplicate by semantic
  identity, ignore stale completion, and keep unrelated controls available unless the domain
  requires an atomic lock.
- Do not toast routine success. Reflect the committed effective value and any exceptional source or
  horizon in place.
- A persistence or external-apply failure never masquerades as success. Preserve or restore the
  last authoritative effective value, retain a non-secret staged draft when retry is valid, and
  show a localized inline recovery path. A session-only result is valid only when the model names
  and visibly labels that state.

## Dependencies, validation, and conflicts

- Keep a dependent setting visible and disabled when a nearby prerequisite can enable it. State the
  dependency beside the row and associate it programmatically with the control.
- Hide a permanently inapplicable platform or capability branch unless its enforced effective value
  must be explained. Plan, permission, or administrator restrictions remain visible only when the
  information helps the person understand current behavior or a concrete recovery path.
- Validate after meaningful interaction. Preserve the last valid effective value while a draft is
  incomplete or invalid, show the error next to the editor, and never expose a raw exception.
- Do not disable an explicit Save action as the only validation explanation. Accept a reasonable
  submission attempt, reveal every relevant error, and focus the first invalid editor.
- Detect conflicts at the owning model. Show the conflicting setting or binding, its scope and
  source, and concrete replace, remove, or cancel outcomes; never silently win by render order.
- Async verification names pending, verified, rejected, expired, and retryable-failure states. A
  verification result is bound to the exact draft and scope that produced it.

## Reset, recovery, and destructive actions

- Offer per-setting reset when an explicit value differs from its fallback: the row shows a small
  changed dot after its name, centered on the name's line, and a Restore default action that
  affects only that setting. Name whether reset
  reveals an inherited value or restores the canonical product default.
- A section or page reset is allowed only for one coherent owner and scope. Preview the affected
  values, exclude unrelated resources and data, and use an Alert Dialog when the breadth or effect
  is difficult to reverse.
- Reset is a semantic action, not a second default writer. It removes or replaces state through the
  owning domain operation and reports partial or failed outcomes honestly.
- Separate account deletion, credential revocation, history clearing, and other destructive data
  actions from ordinary preferences in a purpose-named danger section or dedicated task surface.
  Confirmation follows the Dialog and Forms standard and states scope, consequence, and recovery.

## Management, credentials, and tools

Collections such as accounts, profiles, integrations, providers, and bindings need management state,
not an oversized setting row.

- The parent row summarizes the effective state and opens a dedicated subpage or task surface. The
  management surface owns empty, loading, populated, degraded, pending, and failed states plus
  add/edit/remove recovery.
- Adding or editing one bounded resource may use a Dialog when it independently satisfies modal
  admission. Long setup, comparison, history, or repeated management remains persistent.
- Separate an integration's enablement preference from its credential or resource lifecycle. A
  toggle never silently launches authentication, creates remote resources, or accepts legal terms.
- Secrets go directly to an approved secure capability and are cleared from UI memory after their
  bounded operation. Masking a value does not make browser storage, logs, search indexes, analytics,
  or ordinary settings files safe for it.
- Diagnostics and migration are named tools with explicit read/write boundaries. Opening or
  searching Settings never starts a remote mutation, credential prompt, destructive scan, or
  migration. Results state provenance, freshness, limitations, and the action required to change
  behavior.

## Navigation, focus, and accessibility

- Register opening Settings as a semantic action. Desktop hosts normally expose the platform
  settings shortcut unless an owned compatibility contract selects another binding.
- When opening the top-level surface without a deep link, initial focus may enter global search so
  long as the page title is already programmatically named. A deep link moves focus to the
  destination heading or row, not directly into a value-changing control.
- Category navigation exposes the current category programmatically and supports ordinary Tab
  navigation plus the native arrow-key behavior of its chosen semantic pattern. Changing category
  never changes a setting.
- Resolve Escape from the innermost owned state outward: dismiss a picker or editor, clear a nonempty
  search, return from a management subpage, then close the dialog. A dedicated window follows its
  host navigation contract.
- The dialog has a visible close button and returns focus to its invoker when it closes; the
  workspace behind it is inert. A dedicated window must not use `aria-modal`.
- Associate labels, descriptions, dependencies, errors, pending status, and source explanations with
  their controls. Announce exceptional async results politely and preserve a visible focus indicator.
- At narrow widths, stack or replace the navigation column with an explicit category control and
  back path.
  Preserve semantic order, touch targets, zoom behavior, and access to reset or recovery without
  horizontal scrolling.

## Modeling and evidence

A new or materially changed Settings surface or setting keeps these outcomes;
[`TESTING.md`](../TESTING.md) decides the tests and Stories.

- **One owner.** The setting has one domain owner, a stable identity, and the complete
  [setting model](#setting-model) fields, and its row reuses or extends the existing setting-row,
  category, search-result, or management-surface composition where one fits.
- **Effective value.** The effective value and its source follow the declared precedence at every
  supported scope, and a write changes only the scope the user chose.
- **Named states.** Reset, unavailable and enforced values, validation, failure, and a scope switch
  each leave the row in a state the model names; a stale completion cannot overwrite a newer value.
- **Navigation is not mutation.** Search and navigation never change a value.
- **Both locales and themes.** Every control family and commit policy the surface uses renders in
  both shipped locales, light and dark themes, and narrow and wide layouts.
- **Keyboard and focus.** The keyboard alone reaches and commits every control, and focus returns
  to a valid target.

Follow [`../MODELING-AND-CORRECTNESS.md`](../MODELING-AND-CORRECTNESS.md) for every applicable
correctness trigger. Existing settings are not exempt when touched. Review the complete affected
row or management flow, remove any newly exposed duplicate owner, and do not broaden hidden commit,
roadmap, disabled-only, or scope-ambiguous behavior.

## References

This standard defines the composition, behavior and architecture of Orchbee Settings.

- [WAI-ARIA Authoring Practices: Switch Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/switch/)
