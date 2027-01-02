# Frontend Dialogs and Forms

## Authority and scope

This standard owns surface selection and interaction behavior for Orchbee-authored product flows
that ask a person to decide, confirm, or enter data. It governs inline editors, anchored
disclosures, persistent panels, Dialogs, forms, Alert Dialogs, and dedicated task surfaces across
browser and Desktop React interfaces.

Visual geometry follows [`visual-foundations.md`](visual-foundations.md), reviewed compositions
follow [`experience-components.md`](experience-components.md), semantic effects follow
[`actions.md`](actions.md), and product copy follows [`localization.md`](localization.md). A `Dialog`,
`Sheet`, `Popover`, or `Form` primitive provides mechanics; its name never proves that the surface
is appropriate for the task.

## Interruption budget

- Start with no new surface and no question. Invoke a reversible action directly when authoritative
  context or a safe default already determines the result; provide contextual feedback or undo when
  needed.
- Ask only for information required by the current outcome. Reuse authoritative values already
  supplied in the journey, derive safe values, and defer editable metadata.
- Preserve the person's current context. Background status, education, optional setup, success, and
  recoverable background failure never open a modal or steal focus.
- Open an interrupting surface only from the action or event that needs the response. Do not present
  recurring prompts merely because a capability is available.
- Choose the lowest-interruption surface that can preserve the task's state, consequence, and
  accessibility requirements. Implementation convenience is not an admission reason.

Independent reversible settings apply at their owning control and expose reset or undo. Use an
explicit submit boundary only when several values form one atomic configuration, validation must
consider them together, or submission starts an external effect.

## Surface selection

| Surface                     | Use when                                                                                       | Avoid when                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| No added surface            | Existing context and a safe default determine a reversible result                              | The outcome is ambiguous or has a consequence that must be reviewed                            |
| Inline editor or disclosure | One contextual value can be changed without hiding the object being edited                     | The task needs an atomic multi-value draft or exclusive attention                              |
| Menu or anchored Popover    | A small finite choice or one short contextual input belongs to a visible trigger               | Content is long, high-risk, multistep, or must survive interaction elsewhere                   |
| Persistent panel or page    | People need to compare context, tune optional settings, revisit values, or continue other work | The parent must remain inert until one bounded decision completes                              |
| Modal Dialog                | One explicit task meets the [modal admission](#modal-admission) contract                       | The surface merely reports information, collects convenience metadata, or contains a long flow |
| Dedicated task surface      | The task is long, multistep, navigable, or needs substantial context and recovery              | One brief decision can safely return to the current context                                    |

A quick input is the command surface's request-driven form: one top-center pick or one short input
that a feature requests and awaits. It holds at most one session; a new request cancels the current
one, and every request settles exactly once as accepted or cancelled. Escape cancels, a blur
cancels unless the request asks to survive it, as a credential prompt does, and a value check shows
only the current value's answer. Use it for a brief choice or entry that a feature needs before it
continues, not for a multi-value draft or a decision that needs its own explanation.

A notification card reports an outcome that needs no immediate answer, or offers up to three
follow-up actions for it, without taking focus or making anything inert. Cards stack in the status
notice region; a card that is not an error and has no actions closes on its own, and every other
card stays until answered or closed. A card that offers to call off a running operation goes when the
operation ends. Use one for a background result the person may act on later,
never for a question that must be answered before work continues.

Any surface that makes the rest of the application inert is modal, regardless of whether its
component is named Dialog, Sheet, Drawer, or Popover. Responsive presentation may change geometry,
but it preserves modality, commit, cancellation, and focus behavior.

## Dialog and form composition

A Dialog and a form are independent responsibilities that may be composed but never inferred from
one another:

| Responsibility   | Owns                                                                                               | Does not own                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Dialog shell     | Modal mechanics, geometry, title hierarchy, optional description, close control, footer, focus     | Field semantics or an assumption that the task body is a form                                       |
| Dialog task body | The current task representation, such as a form, picker, list, prompt, progress, or recovery state | A second shell hierarchy or permission to restyle the shell according to its content type           |
| Form             | Questions, values, labels, controls, help, validation, draft state, and submission semantics       | Surface admission, modality, enclosing title, close behavior, geometry, or an enclosing task footer |

The Dialog shell contract applies to every Dialog, including one whose task body contains no form.
The form contract applies wherever a form appears, including an inline editor, Popover, Dialog,
persistent panel, or page. A primitive composition may connect their submit and cancellation
actions, but it does not merge their ownership.

## Direct manipulation and expert entry

When one semantic value supports both direct selection and precise text entry, keep both paths in
one stable task surface:

- Default to the lower-effort direct representation, such as breadcrumbs and a folder list. Reveal
  text entry only when the person requests it.
- Replace the direct representation in place with its editor. Do not append a second form row, open
  another overlay, or move the surrounding content and actions merely to expose expert input.
- Preserve the replaced region's block size and the task body's stable viewport across direct,
  editing, filtered, and loading projections. State changes must not resize or recenter the Dialog
  merely because a label, status, or result row appears or disappears.
- During bounded in-place navigation, keep the last valid view legible, block stale decisions, and
  layer a non-resizing progress indicator inside the stable task viewport. Do not communicate
  loading by fading the complete task or inserting a status row that moves surrounding content.
- Reveal the edit affordance on both hover and keyboard focus. Its button has a localized accessible
  name; a Tooltip may reinforce that name but never provides the only discovery path.
- Keep the last canonical value separate from the text draft. Typing may filter or suggest bounded
  candidates, but it does not commit, navigate, or erase the last valid view by itself.
- Treat candidate results as live validation. A partial or invalid draft keeps the last valid
  context visible and explains why the primary action is unavailable; disabled styling alone is not
  an explanation.
- Enter accepts an exact or explicitly highlighted candidate only when the outcome is unambiguous.
  Escape leaves text-entry mode and restores the canonical representation; the task's Cancel action
  still cancels its explicitly declared task boundary.
- Coalesce asynchronous candidate requests and bind results to the latest draft and source scope. A
  stale response never replaces newer candidates, selection, or canonical context.

## Modal admission

A modal requires at least one of these reasons:

- the parent must not change while one atomic draft is reviewed and committed;
- an explicit foreground operation cannot continue without an immediate response, and ignoring or
  postponing that response is not a valid outcome; or
- a brief decision protects against a severe consequence that is not readily reversible.

Every admitted modal also has one bounded semantic outcome, a short path to completion, an explicit
safe exit before commit, and enough context inside the surface to make the decision. Move a task to
a persistent panel or dedicated surface when people must inspect or manipulate the obscured parent,
compare substantial information, navigate a hierarchy, or return repeatedly.

Do not use a modal for passive information, success acknowledgement, ordinary validation errors,
optional onboarding, reminders, routine single-value edits, or progress that can safely continue in
the background. Do not stack modals. A temporary subtask replaces the current modal body and actions
under the same owner, or the first modal closes before another opens.

A large view of something the page already shows, such as a picture, a diagram, or everything an
Agent's turn changed, opens over the page for one look and needs none of the reasons above. Its one
control of its own closes it, as Escape and a press beside it do; it holds no draft, is not kept, and
gives the keyboard back to where it was. What leads on from it, such as opening a file, closes it
first. A picture of the page that a person takes along, such as the one of their usage, is such a
view too: it also holds the few choices of how the picture looks and, at its foot, what copies and
saves it, after which it stays open.

Prefer direct execution with undo for readily reversible actions. Use an Alert Dialog only when a
brief important message requires a decision, typically before an irreversible or difficult-to-
reverse effect. An Alert Dialog contains no ordinary form, progress workflow, or informational
acknowledgement. A close confirmation, which asks before closing a Panel, Tab, Tab set, Workspace,
or Project, a Worktree removal confirmation, which asks before removing a checkout or resuming a
stopped removal, and a Workspace move confirmation, which asks before a Workspace goes to another
machine with what is open in it, give initial focus to their primary action so Enter performs it, as
in the TUI. A removal confirmation that would discard uncommitted changes, or opens before it knows
whether it would, gives it to Cancel instead, and its focus never moves once it is open.

Three Alert Dialogs admit options, each a checkbox with lines that say what it does. A Worktree
removal confirmation may hold one for each worktree it removes, which also deletes that checkout's
branch, with what that loses. A Workspace move confirmation holds one, checked at first, that takes
along its idle terminals and web pages, with what becomes of them, by name, and what stays where it
is. The close confirmation of a Panel, Tab, or Tab set, which a setting turns off, holds one,
unchecked at first, that turns it off with the close it is accepted with, and says where to turn it
on again. Any other Alert Dialog admits none, and gives initial focus to its least destructive
action when accidental confirmation would be costly.

## Compact Desktop Dialog shell

Use this shell composition consistently across every state of a compact Desktop Dialog, whether the
task body is a form, picker, list, prompt, progress view, or recoverable failure. The primitives of
`@orchbee/ui` are set in these roles, so a Dialog built from them names a role only for its own text:

| Shell part                                    | Typography role                  | Presentation rule                                                             |
| --------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| One state-specific title                      | `--ob-sys-typography-heading-xs` | Normal weight; position and spacing establish hierarchy                       |
| Description, status, error, and ordinary body | `--ob-sys-typography-body-sm`    | Normal weight; semantic color establishes priority or status                  |
| Footer actions and terse task controls        | `--ob-sys-typography-control-sm` | Normal weight; control geometry and primary surface establish emphasis        |
| Exact command, path, identifier, or prompt    | `--ob-sys-typography-code-sm`    | Use only when the value is genuinely code-like                                |
| Supplemental key hint                         | `--ob-sys-typography-label-xs`   | Subordinate to the localized action label and hidden from its accessible name |

Do not increase weight merely because text is a title, field label, or primary action. Reserve
stronger label and heading roles for a concrete hierarchy that remains ambiguous after position,
spacing, semantic color, and control surface are applied. A nested step changes the copy and
actions, not this shell hierarchy. Task-body content never selects a different shell title or
footer typography merely because it is not a form.

## Form contract scope

The question budget, field contract, validation, draft, and submission rules below apply to every
product form independently of its enclosing surface. A form inherits the enclosing surface's task
boundary and shell; it does not create or redefine modality, geometry, title hierarchy, outer close
behavior, or focus containment.

## Question budget

Classify every proposed value before designing controls:

| Classification | Treatment                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------- |
| Required now   | Ask only when the current outcome cannot be validly produced without a person-supplied value      |
| Derived        | Compute from authoritative context and do not ask the person to repeat or confirm it              |
| Defaulted      | Apply a safe, unsurprising default; expose it only when changing it affects the current decision  |
| Deferred       | Omit from the flow and let the owning resource or Settings surface edit it later                  |
| Optional now   | Show only when it materially changes the immediate result and a reasonable person may need it now |

If an optional value can be changed later without loss, cost, or a materially different result, it
is deferred rather than displayed. Group remaining optional-now values after the primary path under
a purpose-named disclosure that starts closed. Do not use “Advanced” as a substitute for explaining
the effect. A disclosure preserves its draft while open and collapsed during one interaction;
cancel discards the complete draft.

Do not render known context as a disabled or read-only form control. Present it as text, metadata,
or a summary, with a separate copy action when copying is useful. An empty value may represent an
intentional restore-to-default operation only when the label and supporting text make that outcome
clear.

## Field contract

- In compact Desktop forms, field labels and terse controls use
  `--ob-sys-typography-control-sm`, supporting and error text uses
  `--ob-sys-typography-body-sm`, and genuinely code-like input uses
  `--ob-sys-typography-code-sm`. Moving the form between admitted surfaces does not change those
  roles.
- Give every control a persistent visible label. Append a localized “(optional)” to an individually
  visible optional field unless an enclosing titled group already states that the complete group is
  optional. Never mark required fields with an asterisk.
- A single-field Dialog whose title already names the value, such as “Rename Tab”, uses that title
  as the field's visible label through `aria-labelledby` and adds no second label.
- Write labels as the shortest unambiguous question or value name. Supporting text explains only a
  non-obvious reason, consequence, format, privacy boundary, or recovery rule.
- A placeholder is optional. It never replaces a label, carries persistent instructions, or exists
  merely to fill an empty control; prefer a visible example when the example remains useful after
  entry.
- Prepopulate authoritative current values. Do not ask a person to re-enter information Orchbee
  already knows unless security requires fresh proof.
- Choose the semantic control and attributes for the value, including `type`, `autocomplete`,
  `inputmode`, and `spellcheck` where applicable. Required state and validation relationships are
  programmatically exposed.
- Secret responses state where they are sent and whether they are stored. They remain only in the
  input until direct submission and are cleared on submission, cancellation, failure, and unmount.
- Place an exact bounded authentication prompt beside the privacy explanation and secret field.
  Do not repeat it in a separate visual panel unless structured content such as a host fingerprint
  must remain independently inspectable.

## Validation and actions

- Keep one primary action in the current task. Its localized label names the outcome, such as
  “Connect” or “Save”; use “Continue” only when it advances to another visible step.
- End-align the footer and place the non-destructive cancel action before the primary action, so
  the primary action is last. A Dialog keeps its header close button when its footer has a cancel
  or close action. Scope every exit path to a named task boundary. In a single-step surface, Close,
  Escape, and Cancel have the same no-commit outcome whenever enabled. In a multistep surface before
  commit, Cancel and Escape cancel the innermost foreground step and restore the preceding stable
  step, while the outer close control exits the complete surface. Never wire a step-local Cancel
  action to full dismissal or present an outer Close action as step-local cancellation.
- A press beside a surface never closes one that holds typed text or running work: a form, a
  question with a field, or a task whose work goes on. A surface that only shows something may close
  so, with the outcome of Close. Where Settings holds unsaved values, a press beside it closes
  nothing either. A press that closes nothing leaves the keyboard where it was.
- Work that outlasts its surface offers two named exits while it runs: the action that ends it, and
  one that leaves it running in the background, which Escape and Close take. The background work
  stays visible where its subject is listed, with a way back to the surface, and says how it ended.
- Do not disable submit as the only validation explanation. When a person can reasonably attempt
  submission, accept the attempt, reveal localized field errors, and focus the first invalid field.
  Disable only for an active duplicate submission or an unmet prerequisite already explained in the
  surface.
- Validate after a meaningful interaction such as blur or submit. Do not show an error before the
  person can answer, clear an error while its condition is repaired, or expose raw exceptions.
- Preserve non-secret input after a recoverable failure. Submission commits the complete validated
  draft once; cancellation before commit produces no semantic mutation.
- A recoverable failure identifies the exact bounded, non-secret subject or submitted value needed
  to distinguish it from the person's other active, saved, or configured items. Do not make people
  infer which connection, path, account, or command failed, and never repeat a secret response.
- Preserve native form behavior. Enter submits only when the focused control, input method editor,
  and current step make submission unambiguous; it never submits from a multiline response.
- In a compact Desktop Dialog, show `Kbd` hints inside the corresponding footer buttons when
  Escape always cancels the current task and unmodified Enter always invokes the current unambiguous
  primary action: the single-line form submission, a deliberately default-focused recovery action
  such as Retry, or the primary action of a close, Worktree removal or Workspace move confirmation.
  The hints are supplemental and hidden from the accessible name because the localized action label
  already names the outcome.
- A visible key hint is a claim about the step's default editing context, not an override of native
  control activation. Omit it when composition, multiline input, confirmation safety, or workflow
  state can make the key invoke a different action or no action from the initial or editable focus
  target. An explicitly focused button continues to receive native Enter activation.
- When a Dialog transitions in place to a default-action state, establish focus after the new state
  renders or provide scoped unmodified-key handling. Primary styling and a `Kbd` hint alone do not
  create keyboard ownership.

## Cancellation and asynchronous work

Classify submitted work as foreground, background, or external under
[`actions.md`](actions.md#asynchronous-lifecycle). A modal remains open for foreground work only
when leaving would make the outcome unsafe or unobservable. If accepted work can continue safely,
close the modal and report progress through the owning nonintrusive activity surface.

- While foreground work is waiting, keep the exact bounded, non-secret operation subject visible
  whenever it could be confused with another active, saved, or configured item. Carry that context
  through intervening prompts and recovery without asking the person to remember an earlier screen.
- Define the commit point. Before it, every enabled dismissal requests cancellation and releases
  operation-owned resources; after it, the UI never relabels committed work as cancelled.
- Prevent duplicate work by semantic operation identity and scope, not by a process-wide or
  component-global “dialog busy” flag.
- Cancellation, close, failure, transport loss, and unmount are idempotent cleanup paths. None may
  leave a lease or lock that blocks a fresh invocation.
- Returning from a foreground substep is a cancellation boundary, not visual-only navigation. It
  revokes the current prompt or selection, aborts pre-commit work, invalidates the old interaction
  identity, clears secret input, preserves the outer non-secret draft, and fences every late
  completion before restoring the preceding step.
- A late completion cannot reopen a surface, steal focus, overwrite a newer draft, or navigate away
  from later work. Publish it only through the still-owning interaction token or a nonintrusive result
  channel.
- Reopening after cancellation starts from current authoritative state unless the feature explicitly
  owns a resumable draft. Never restore a secret response.
- Do not add discard confirmation for a cheap, easily recreated draft. When closing would lose
  substantial user-authored content, explain that consequence and offer explicit continue-editing
  and discard outcomes.

## Focus, keyboard, and accessibility

- Use the shared primitives for modal semantics, inert background, focus containment, and accessible
  naming. Do not hand-roll a focus trap or mark a surface modal when pointer or keyboard interaction
  can still reach the parent.
- Place initial focus deliberately: the first unresolved required control for a short form, a static
  heading or introduction when structured content must be read first, the primary action of a close,
  Worktree removal or Workspace move confirmation, Cancel in a removal confirmation that would
  discard uncommitted changes or does not yet know, or the least destructive action for any other
  costly irreversible decision.
- Tab and Shift+Tab remain inside a modal. Escape cancels the innermost cancellable task, either
  returning to its preceding stable step or closing the complete surface according to the declared
  task boundary. Full closure restores focus to the invoker or to the logical result created by the
  completed action when the invoker no longer exists.
- Keep a visible close or cancel control in the tab order. A Dialog has a visible localized title;
  associate a concise description only when it can be announced as one understandable unit.
- Connect hint and error text to its control. Announce asynchronous progress politely and use an
  alert only for a failure that requires immediate attention.
- Verify pointer, keyboard, assistive-technology, coarse-pointer, narrow-viewport, zoom, and both
  shipped-locale behavior without changing the semantic order.

## Modeling and evidence

A new or materially changed form or interrupting surface keeps these outcomes;
[`TESTING.md`](../TESTING.md) decides the tests and Stories.

- **Least interruption.** The surface is the least interrupting one that serves the user intent, and
  it reuses or extends an existing composition where one fits. A reusable Dialog composition does not
  itself satisfy modal admission.
- **Question budget.** The primary path asks only for values inside the budget; derived, defaulted,
  and deferred values are not asked.
- **Both locales.** The surface renders in both shipped locales.
- **Cancellation.** Every cancellation path leaves canonical values unchanged. A duplicate
  submission, a stale candidate result, and a late completion cannot commit twice or change a
  reopened surface.
- **Input parity.** Direct selection and text entry reach the same value where both exist, and the
  keyboard alone completes the flow.
- **Focus.** Focus starts where the owner declares and returns to a valid target on every close
  path.

Model the transitions, the commit point, and the effect owner when
[`MODELING-AND-CORRECTNESS.md`](../MODELING-AND-CORRECTNESS.md) requires it. Existing surfaces
receive this review when they are materially changed; a touched surface must not expand a
nonconforming interruption or field pattern.

## References

- [WAI-ARIA Authoring Practices: Dialog (Modal) Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
- [Apple Human Interface Guidelines: Modality](https://developer.apple.com/design/human-interface-guidelines/modality)
- [GOV.UK Design System: Question pages](https://design-system.service.gov.uk/patterns/question-pages/)
- [GOV.UK Design System: Text input](https://design-system.service.gov.uk/components/text-input/)
