//! The form of a new branch, and the one that gives a Workspace one more repository: the name, the
//! repositories that take part or the only one's base, and where their worktrees go. Editing keys
//! live in Help.
use super::super::controls::{ActionKind, Availability, ControlSurface, paint_pointer_target};
use super::super::modal::{
    AddRow, ChoiceBox, Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, FieldTone,
    ModalAction, dialog_layout, field_value_area, paint_dialog, paint_field, paint_list_position,
    pointer_presentation,
};
use super::super::{Frame, Locale, Rect, Theme, display_width, truncate_display};
use super::{key_label, notice_role, path_row, worktree_target};
use crate::client_view::KeyCode;
use crate::localization::{WorktreeStage, WorktreeSubmit};
use crate::terminal_text::{sanitize_terminal_text, truncate_display_middle};
use crate::tui_hit_map::{
    HitLayer, HitMapBuilder, HitTarget, InteractionAvailability, ListScrollTarget, ModalControl,
};
use crate::tui_theme::Role;
use crate::workbench_state::worktree_launch::{
    ANOTHER_FIELD, FIRST_BASE_FIELD, FormFocus, FormView, NAME_FIELD, RepositoryLine,
    WorktreeLocationPreview, WorktreeNotice, WorktreeView,
};
use std::borrow::Cow;

/// The form shows paths, so it is as wide as its class allows.
const CLASS: DialogClass = DialogClass::Medium;
/// The cells of a listed repository's base while it is a field.
const BASE_WIDTH: u16 = 24;
/// The blank cells between a repository's name and its base.
const GAP: u16 = 2;

/// What a frame showed of the form.
pub(super) struct FormDraw {
    /// None where the window has no room for even its smallest shape.
    pub(super) area: Option<Rect>,
    pub(super) box_cut: bool,
}

/// How much of the form a window has room for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Shown {
    /// All of it, with the box that keeps the typed bases.
    Boxed,
    /// All but that box.
    Whole,
    /// The control with the keys, its label and what the Server said.
    Control,
    /// The control with the keys and its error.
    Bare,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    view: &WorktreeView<'_>,
    form: FormView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> FormDraw {
    let offered = !view.new_defaults().is_empty();
    for shown in [Shown::Boxed, Shown::Whole, Shown::Control, Shown::Bare] {
        let boxed = shown == Shown::Boxed;
        if boxed && !offered {
            continue;
        }
        let drawn = Form {
            locale,
            view,
            form,
            theme,
            focus: form.focus(boxed),
            boxed,
        };
        if let Some(area) = drawn.paint(frame, shown, hits) {
            return FormDraw {
                area: Some(area),
                box_cut: offered && !boxed,
            };
        }
    }
    FormDraw {
        area: None,
        box_cut: offered,
    }
}

/// The form's rows, with the places of those that it paints itself.
#[derive(Default)]
struct Rows<'a> {
    rows: Vec<DialogRow<'a>>,
    name: Option<usize>,
    base: Option<usize>,
    folder: Option<usize>,
    repositories: Option<usize>,
}

impl<'a> Rows<'a> {
    fn push(&mut self, row: DialogRow<'a>) -> usize {
        self.rows.push(row);
        self.rows.len() - 1
    }

    fn field(&mut self) -> Option<usize> {
        Some(self.push(DialogRow::Field {
            minimum: CLASS.path_width(),
        }))
    }
}

/// A field as the form paints it.
struct Field<'t> {
    focus: FormFocus,
    /// Its place among the form's fields, which a press names.
    place: usize,
    text: &'t str,
    /// What an empty one stands for.
    blank: &'t str,
    path: bool,
}

struct Form<'a> {
    locale: Locale,
    view: &'a WorktreeView<'a>,
    form: FormView<'a>,
    theme: &'a Theme,
    /// What holds the keys, as far as this window shows it.
    focus: FormFocus,
    /// The box that keeps the typed bases shows.
    boxed: bool,
}

impl<'a> Form<'a> {
    fn rows(&self, shown: Shown) -> Rows<'a> {
        let form = self.form;
        let mut rows = Rows::default();
        if shown == Shown::Bare {
            self.control(&mut rows);
            return bare(rows);
        }
        if shown == Shown::Control {
            self.control(&mut rows);
            self.status(&mut rows);
            return rows;
        }
        if !form.adds() {
            self.name(&mut rows);
        }
        if form.listed() {
            if !form.adds() {
                rows.push(DialogRow::Blank);
            }
            self.repositories(&mut rows);
            self.another(&mut rows);
            rows.push(self.base_note());
        } else {
            if form.takes_another() {
                rows.push(DialogRow::Blank);
                self.another(&mut rows);
            }
            rows.push(DialogRow::Blank);
            self.base(&mut rows);
        }
        self.location(&mut rows);
        self.status(&mut rows);
        rows
    }

    /// Only the group of the control with the keys.
    fn control(&self, rows: &mut Rows<'a>) {
        match self.focus {
            FormFocus::Name => self.name(rows),
            FormFocus::Another | FormFocus::Folder => self.another(rows),
            FormFocus::Tick(_) | FormFocus::Base(_) | FormFocus::KeepBases => {
                if self.form.listed() {
                    self.repositories(rows);
                    rows.push(self.base_note());
                } else {
                    self.base(rows);
                }
            }
        }
    }

    fn name(&self, rows: &mut Rows<'a>) {
        rows.push(DialogRow::Label(
            self.locale.worktree_name_label().into(),
            self.focus == FormFocus::Name,
        ));
        rows.name = rows.field();
        rows.push(self.name_note());
    }

    /// What the name stands for. It keeps to one line, so that typing never moves the rows below;
    /// only a path may need a second one.
    fn name_note(&self) -> DialogRow<'a> {
        let (locale, form) = (self.locale, self.form);
        if let Some(error) = form.field_error(FormFocus::Name) {
            return DialogRow::Error(locale.worktree_field_error(error, false).into());
        }
        if let Some(path) = form.elsewhere() {
            let text = locale.worktree_open_in(Some(&form.branch()), path.as_str());
            return if form.elsewhere_blocks() {
                DialogRow::PathStatus(text, Role::StatusError)
            } else {
                DialogRow::Whole {
                    text: text.whole().into(),
                    role: Role::TextSecondary,
                    widen: false,
                }
            };
        }
        if form.exists() {
            return DialogRow::Item(locale.worktree_branch_exists().into(), Role::TextSecondary);
        }
        match form.becomes() {
            Some(branch) => DialogRow::Item(
                locale
                    .worktree_name_becomes(&sanitize_terminal_text(&branch))
                    .into(),
                Role::TextSecondary,
            ),
            None => DialogRow::Help(Some(locale.worktree_name_help().into())),
        }
    }

    fn repositories(&self, rows: &mut Rows<'a>) {
        rows.push(DialogRow::Label(
            self.locale.worktree_repositories_label().into(),
            matches!(self.focus, FormFocus::Tick(_) | FormFocus::Base(_)),
        ));
        rows.repositories = Some(rows.push(DialogRow::List {
            len: self.form.repositories().count(),
            width: CLASS.path_width(),
        }));
    }

    /// The base of the only repository, which a branch that exists already takes none of.
    fn base(&self, rows: &mut Rows<'a>) {
        let label = self.locale.worktree_base_label().into();
        let applies = !self.form.opens();
        rows.push(if applies {
            DialogRow::Label(label, self.focus == FormFocus::Base(0))
        } else {
            DialogRow::Item(label, Role::TextDisabled)
        });
        rows.base = rows.field();
        rows.push(if applies {
            self.base_note()
        } else {
            DialogRow::Help(None)
        });
    }

    /// Under the bases: what is wrong with one of them, or the box that makes the typed ones their
    /// repositories' defaults.
    fn base_note(&self) -> DialogRow<'a> {
        let (locale, form) = (self.locale, self.form);
        let places = form.repositories().count();
        let focused = matches!(self.focus, FormFocus::Base(_)).then_some(self.focus);
        let error = focused
            .into_iter()
            .chain((0..places).map(FormFocus::Base))
            .find_map(|base| form.field_error(base));
        if let Some(error) = error {
            return DialogRow::Error(locale.worktree_field_error(error, true).into());
        }
        if !self.boxed {
            return DialogRow::Help(None);
        }
        DialogRow::Choice(Box::new(ChoiceBox {
            label: locale.worktree_keep_bases(form.listed()).into(),
            ticked: form.keeps_bases(),
            focused: self.focus == FormFocus::KeepBases,
            offered: true,
            target: self.target(ModalControl::Choice(places)),
        }))
    }

    /// The link that asks for another repository, or the folder it asks for.
    fn another(&self, rows: &mut Rows<'a>) {
        let locale = self.locale;
        let Some((_, refusal)) = self.form.lookup() else {
            rows.push(DialogRow::Add(Box::new(AddRow {
                label: locale.worktree_another_repository().into(),
                focused: self.focus == FormFocus::Another,
                target: self.target(ModalControl::Field(ANOTHER_FIELD)),
            })));
            return;
        };
        rows.push(DialogRow::Label(
            locale.worktree_folder_label().into(),
            self.focus == FormFocus::Folder,
        ));
        rows.folder = rows.field();
        rows.push(match refusal {
            Some(refusal) => {
                DialogRow::PathStatus(locale.worktree_folder_refusal(refusal), Role::StatusError)
            }
            None if self.form.looking() => {
                DialogRow::Status(locale.worktree_folder_reading().into(), Role::StatusPending)
            }
            None => DialogRow::Help(None),
        });
    }

    /// Where the worktrees go by the Server's rule, once the Server published it.
    fn location(&self, rows: &mut Rows<'a>) {
        let Some(location) = self.view.location() else {
            return;
        };
        rows.push(DialogRow::Blank);
        rows.push(DialogRow::Label(
            self.locale.worktree_location_label().into(),
            false,
        ));
        rows.push(match location {
            WorktreeLocationPreview::At(path) => path_row(&path),
            WorktreeLocationPreview::Unusable => {
                DialogRow::Error(self.locale.worktree_location_unavailable().into())
            }
        });
    }

    /// What the Server said against the last submission, or what stands against this one and names
    /// no field of its own.
    fn status(&self, rows: &mut Rows<'a>) {
        let (locale, form) = (self.locale, self.form);
        let status = if let Some((failure, attempt)) = form.refused() {
            let text = locale
                .worktree_refused(failure, attempt)
                .unwrap_or_else(|| locale.worktree_notice(WorktreeNotice::Failed).into());
            Some((text, Role::StatusError))
        } else if form.adds()
            && let Some(path) = form.elsewhere()
        {
            let text = locale.worktree_open_in(Some(&form.branch()), path.as_str());
            Some((text, Role::StatusError))
        } else {
            let places = form.repositories().count();
            let named = std::iter::once(FormFocus::Name)
                .chain((0..places).map(FormFocus::Base))
                .any(|field| form.field_error(field).is_some());
            self.view
                .stated_notice()
                .filter(|_| !named)
                .map(|notice| (locale.worktree_notice(notice).into(), notice_role(notice)))
        };
        if let Some((text, role)) = status {
            rows.push(DialogRow::Blank);
            rows.push(DialogRow::PathStatus(text, role));
        }
    }

    /// Paints this much of the form, or nothing where the window has no room for it.
    fn paint(&self, frame: &mut Frame<'_>, shown: Shown, hits: &mut HitMapBuilder) -> Option<Rect> {
        let (locale, form, theme) = (self.locale, self.form, self.theme);
        let escape = key_label(theme, KeyCode::Esc);
        let enter = key_label(theme, KeyCode::Enter);
        // In the folder's field the buttons are about that folder alone; out of a listed
        // repository's base the keys go back to its line.
        let (cancel, submit, enabled) = if self.focus == FormFocus::Folder {
            let add = locale.worktree_submit_label(WorktreeSubmit::Add);
            (locale.worktree_back_label(), add, !form.looking())
        } else {
            let cancel = if matches!(self.focus, FormFocus::Base(_)) && form.listed() {
                locale.worktree_back_label()
            } else {
                locale.worktree_cancel_label(WorktreeStage::Form)
            };
            let submit = locale.worktree_submit_label(form.submits());
            (cancel, submit, form.submittable())
        };
        let primary = ModalAction::new(submit, ActionKind::Primary, enabled);
        let actions = [
            ModalAction::new(cancel, ActionKind::Secondary, true).with_shortcut(&escape),
            // On the link, Enter asks for the folder.
            if self.focus == FormFocus::Another {
                primary
            } else {
                primary.with_shortcut(&enter)
            },
        ];
        let Rows {
            rows,
            name,
            base,
            folder,
            repositories,
        } = self.rows(shown);
        let title = locale.worktree_title(self.view.subject());
        let dialog = Dialog {
            title: &sanitize_terminal_text(&title),
            class: CLASS,
            rows,
            footer: DialogFooter::Actions(&actions),
        };
        let layout = dialog_layout(frame.area(), &dialog, theme)?;
        let row = |place: Option<usize>| place.and_then(|place| layout.row(place));
        let list = row(repositories);
        let count = form.repositories().count();
        let clipped = list.is_some_and(|list| usize::from(list.height) < count);
        paint_dialog(
            frame,
            &dialog,
            &layout,
            &DialogTargets {
                close: self.target(ModalControl::Close),
                actions: &[
                    self.target(ModalControl::Cancel),
                    self.target(ModalControl::Submit),
                ],
                dismiss_outside: form.untouched(),
                scroll: clipped
                    .then(|| HitTarget::ListScroll(ListScrollTarget::Worktree(self.view.token()))),
            },
            theme,
            hits,
        );
        if let Some(row) = row(name) {
            let field = Field {
                focus: FormFocus::Name,
                place: NAME_FIELD,
                text: form.name(),
                blank: form.proposal(),
                path: false,
            };
            self.field(frame, row, &field, hits);
        }
        if let Some(row) = row(base) {
            self.single_base(frame, row, hits);
        }
        if let Some(row) = row(folder)
            && let Some((text, _)) = form.lookup()
        {
            let field = Field {
                focus: FormFocus::Folder,
                place: ANOTHER_FIELD,
                text,
                blank: "",
                path: true,
            };
            self.field(frame, row, &field, hits);
        }
        if let Some(list) = list {
            self.lines(frame, list, count, hits);
        }
        Some(layout.area)
    }

    fn target(&self, control: ModalControl) -> HitTarget {
        worktree_target(self.view, control)
    }

    /// Paints a field. The one with the keys scrolls with its caret; at rest a name is cut at its
    /// end and a path in its middle, and a press moves the caret there.
    fn field(&self, frame: &mut Frame<'_>, row: Rect, field: &Field<'_>, hits: &mut HitMapBuilder) {
        let value = field_value_area(row, self.theme);
        let cells = usize::from(value.width);
        let ellipsis = self.theme.glyphs.ellipsis;
        let focused = self.focus == field.focus;
        let window = focused
            .then(|| self.form.window(field.focus, cells))
            .flatten();
        let (text, tone): (Cow<'_, str>, _) = if field.text.is_empty() {
            let blank = truncate_display(&sanitize_terminal_text(field.blank), cells, ellipsis);
            (blank.into(), FieldTone::Placeholder)
        } else if let Some(window) = &window {
            let tone = if window.selected() {
                FieldTone::Selected
            } else {
                FieldTone::Value
            };
            (window.display().into(), tone)
        } else {
            let text = sanitize_terminal_text(field.text);
            let cut = if field.path {
                truncate_display_middle(&text, cells, ellipsis)
            } else {
                truncate_display(&text, cells, ellipsis)
            };
            (cut.into(), FieldTone::Value)
        };
        paint_field(frame, row, &text, tone, self.theme);
        if focused {
            let column = window.map_or(0, |window| window.cursor_column());
            let column = u16::try_from(column)
                .unwrap_or(u16::MAX)
                .min(value.width.saturating_sub(1));
            frame.set_cursor_position((value.x.saturating_add(column), value.y));
        } else {
            hits.record_modal_control(
                HitLayer::Overlay,
                row,
                self.target(ModalControl::Field(field.place)),
                InteractionAvailability::Enabled,
            );
        }
    }

    fn single_base(&self, frame: &mut Frame<'_>, row: Rect, hits: &mut HitMapBuilder) {
        let Some(line) = self.form.repositories().next() else {
            return;
        };
        if self.form.opens() {
            let cells = usize::from(field_value_area(row, self.theme).width);
            let text = truncate_display(
                &sanitize_terminal_text(line.typed),
                cells,
                self.theme.glyphs.ellipsis,
            );
            paint_field(frame, row, &text, FieldTone::Disabled, self.theme);
            return;
        }
        let blank = self
            .locale
            .worktree_base_placeholder(&self.view.default_base(0));
        let field = Field {
            focus: FormFocus::Base(0),
            place: FIRST_BASE_FIELD,
            text: line.typed,
            blank: &blank,
            path: false,
        };
        self.field(frame, row, &field, hits);
    }

    /// Paints the repositories that `list` has room for, around the one last walked to.
    fn lines(&self, frame: &mut Frame<'_>, list: Rect, count: usize, hits: &mut HitMapBuilder) {
        let capacity = usize::from(list.height);
        let start = self
            .form
            .line()
            .saturating_sub(capacity / 2)
            .min(count.saturating_sub(capacity));
        let shown = self.form.repositories().enumerate().skip(start);
        for (y, (place, line)) in (list.y..list.bottom()).zip(shown) {
            let row = Rect::new(list.x, y, list.width, 1);
            self.line(frame, row, place, &line, hits);
        }
        paint_list_position(frame, list, count, start, self.theme);
    }

    /// One repository: its box with its name, and at the end where the branch starts there, which
    /// is a field while the keys are on it.
    fn line(
        &self,
        frame: &mut Frame<'_>,
        row: Rect,
        place: usize,
        line: &RepositoryLine<'_>,
        hits: &mut HitMapBuilder,
    ) {
        let room = row.width / 2;
        let base = FormFocus::Base(place);
        let end = if self.focus == base {
            let end = at_end(row, room.min(BASE_WIDTH));
            let field = Field {
                focus: base,
                place: FIRST_BASE_FIELD + place,
                text: line.typed,
                blank: line.base,
                path: false,
            };
            self.field(frame, end, &field, hits);
            end
        } else {
            self.line_end(frame, row, room, place, line, hits)
        };
        let named = row.width.saturating_sub(end.width + GAP);
        ChoiceBox {
            label: line.name.into(),
            ticked: line.ticked,
            focused: self.focus == FormFocus::Tick(place),
            offered: !line.present,
            target: self.target(ModalControl::Choice(place)),
        }
        .paint(frame, Rect::new(row.x, row.y, named, 1), self.theme, hits);
    }

    /// The words at a repository's end, in at most `room` cells. Those of one that takes part open
    /// its base.
    fn line_end(
        &self,
        frame: &mut Frame<'_>,
        row: Rect,
        room: u16,
        place: usize,
        line: &RepositoryLine<'_>,
        hits: &mut HitMapBuilder,
    ) -> Rect {
        let (locale, theme) = (self.locale, self.theme);
        let (text, opens) = if line.present {
            (locale.worktree_already_here().into(), false)
        } else if line.has_branch {
            (locale.worktree_has_branch().into(), false)
        } else {
            let base = if line.typed.is_empty() {
                line.base
            } else {
                line.typed
            };
            let base = sanitize_terminal_text(base);
            (Cow::Owned(locale.worktree_from(&base)), line.ticked)
        };
        let role = if opens && !line.typed.is_empty() {
            Role::TextPrimary
        } else {
            Role::TextSecondary
        };
        let text = truncate_display(&text, usize::from(room), theme.glyphs.ellipsis);
        let width = u16::try_from(display_width(&text))
            .unwrap_or(room)
            .min(room);
        let end = at_end(row, width);
        frame
            .buffer_mut()
            .set_string(end.x, end.y, &text, theme.style(role));
        if opens {
            let target = self.target(ModalControl::Field(FIRST_BASE_FIELD + place));
            let availability = InteractionAvailability::Enabled;
            let pointer = pointer_presentation(hits.projected_modal_pointer(
                HitLayer::Overlay,
                end,
                &target,
                availability,
            ));
            let painted = paint_pointer_target(
                frame,
                end,
                ControlSurface::Overlay,
                pointer,
                Role::TextPrimary,
                Availability::Enabled,
                theme,
            );
            if painted.is_some() {
                hits.record_modal_control(HitLayer::Overlay, end, target, availability);
            }
        }
        end
    }
}

/// The last `width` cells of `row`.
fn at_end(row: Rect, width: u16) -> Rect {
    Rect::new(row.right().saturating_sub(width), row.y, width, 1)
}

/// `rows` without labels and help.
fn bare(rows: Rows<'_>) -> Rows<'_> {
    let Rows {
        rows,
        name,
        base,
        folder,
        repositories,
    } = rows;
    let mut kept = Rows::default();
    for (place, row) in rows.into_iter().enumerate() {
        if matches!(
            row,
            DialogRow::Label(..)
                | DialogRow::Help(_)
                | DialogRow::Item(..)
                | DialogRow::Whole { .. }
        ) {
            continue;
        }
        let at = Some(kept.push(row));
        for (from, to) in [
            (name, &mut kept.name),
            (base, &mut kept.base),
            (folder, &mut kept.folder),
            (repositories, &mut kept.repositories),
        ] {
            if from == Some(place) {
                *to = at;
            }
        }
    }
    kept
}
