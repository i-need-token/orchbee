//! The questions of a removal: before the Workspace closes with its worktrees, or what a closed one
//! left is deleted, one part for each of several, and before a stopped removal goes on or is no
//! longer tracked.
use super::super::controls::ActionKind;
use super::super::modal::{
    ChoiceBox, Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, MARKER, ModalAction,
    OVERLAY_TITLE_RESERVE, dialog_layout, paint_dialog, paint_list_position,
};
use super::super::{Frame, Locale, Rect, Theme, display_width, truncate_display};
use super::{key_label, path_row, worktree_target};
use crate::action_projection::ActionTone;
use crate::client_view::KeyCode;
use crate::confirmation_control::ConfirmationControl;
use crate::terminal_text::{sanitize_terminal_text, wrap_text};
use crate::tui_hit_map::{HitMapBuilder, HitTarget, ListScrollTarget, ModalControl};
use crate::tui_theme::Role;
use crate::workbench_state::worktree_launch::{
    Removal, RemovalDecision, RemovalPart, WorktreeStage, WorktreeView,
};
use orchbee_workbench_protocol::WorktreeRemovalBranch;
use ratatui::text::{Line, Text};
use std::ops::Range;

/// Between the names of several repositories in one line.
const SEPARATOR: &str = " · ";

pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    view: &WorktreeView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let stage = view.stage();
    let removal = view.removal()?;
    let asking = view.removal_decision();
    let parts = asking
        .as_ref()
        .filter(|asking| asking.parts.len() > 1)
        .map(|asking| (asking, Parts::of(locale, asking)));
    let title = |cells: usize| match stage {
        WorktreeStage::AbandonRemove => locale.worktree_remove_abandon_title().to_owned(),
        _ if removal.closes() => locale.worktree_remove_title(removal.worktrees.len()),
        _ => locale.worktree_delete_title(
            &sanitize_terminal_text(&removal.label),
            cells,
            theme.glyphs.ellipsis,
        ),
    };
    let escape = key_label(theme, KeyCode::Esc);
    let enter = key_label(theme, KeyCode::Enter);
    let actions = actions(
        locale,
        stage,
        removal.closes(),
        asking.as_ref(),
        (&escape, &enter),
    );
    let class = DialogClass::Narrow;
    let dialog = |title, listed: usize| {
        let mut rows = match &asking {
            _ if stage == WorktreeStage::AbandonRemove => vec![DialogRow::Prose(
                locale.worktree_remove_abandon_notice().into(),
            )],
            Some(asking) => question_rows(locale, view, removal, asking),
            None => resume_rows(locale, view, removal),
        };
        rows.splice(
            0..0,
            [path_row(removal.folder().as_str()), DialogRow::Blank],
        );
        let list = parts.as_ref().map(|(_, parts)| {
            rows.push(DialogRow::Blank);
            rows.push(DialogRow::List {
                len: listed,
                width: parts.width(),
            });
            rows.len() - 1
        });
        if let Some(asking) = asking.as_ref().filter(|asking| asking.reading) {
            rows.push(DialogRow::Status(
                locale
                    .worktree_remove_reading(asking.parts.len() > 1)
                    .into(),
                Role::StatusPending,
            ));
        }
        let dialog = Dialog {
            title,
            class,
            rows,
            footer: DialogFooter::Actions(&actions),
        };
        (dialog, list)
    };
    // The widths that the title is cut to and the parts wrap at do not depend on how many lines
    // that gives.
    let whole = title(usize::MAX);
    let (title, width) = {
        let (dialog, list) = dialog(&whole, 1);
        let layout = dialog_layout(frame.area(), &dialog, theme)?;
        (
            title(usize::from(layout.area.width).saturating_sub(OVERLAY_TITLE_RESERVE)),
            list.and_then(|list| layout.row(list))
                .map_or(0, |list| list.width),
        )
    };
    let drawn = parts
        .as_ref()
        .map(|(asking, parts)| (*asking, parts.wrapped(width)));
    let listed = drawn.as_ref().map_or(0, |(_, drawn)| drawn.lines.len());
    let (dialog, list) = dialog(&title, listed);
    let layout = dialog_layout(frame.area(), &dialog, theme)?;
    let list = list.and_then(|list| layout.row(list));
    let clipped = list.is_some_and(|list| usize::from(list.height) < listed);
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: worktree_target(view, ModalControl::Close),
            actions: &[
                worktree_target(view, ModalControl::Cancel),
                worktree_target(view, ModalControl::Submit),
            ],
            // A decision stays open.
            dismiss_outside: false,
            scroll: clipped
                .then(|| HitTarget::ListScroll(ListScrollTarget::Worktree(view.token()))),
        },
        theme,
        hits,
    );
    if let Some(list) = list
        && let Some((asking, drawn)) = drawn
    {
        drawn.paint(frame, list, view, asking, theme, hits);
    }
    Some(layout.area)
}

/// Cancel, and what the question is about. The decision's keys rest where it placed them, and the
/// primary carries Enter only while it holds them.
fn actions<'a>(
    locale: Locale,
    stage: WorktreeStage,
    closes: bool,
    asking: Option<&RemovalDecision<'_>>,
    (escape, enter): (&'a str, &'a str),
) -> [ModalAction<'a>; 2] {
    let focus = asking.map_or(ConfirmationControl::Confirm, |asking| asking.focus);
    let confirms = focus == ConfirmationControl::Confirm;
    let again = asking.is_some_and(|asking| asking.refused);
    let label = match (closes, again) {
        (true, true) => locale.worktree_remove_anyway(),
        (true, false) => locale.worktree_remove_submit(stage),
        (false, again) => locale.worktree_delete_submit(again),
    };
    let primary = ModalAction::new(label, ActionKind::Primary, true).focused(confirms);
    // Stop Tracking forgets only this Client's receipt, so it is not destructive.
    let primary = if stage == WorktreeStage::AbandonRemove {
        primary
    } else {
        primary.with_tone(ActionTone::Destructive)
    };
    [
        ModalAction::new(
            locale.worktree_cancel_label(stage),
            ActionKind::Secondary,
            true,
        )
        .with_shortcut(escape)
        .focused(asking.is_some() && focus == ConfirmationControl::Cancel),
        if confirms {
            primary.with_shortcut(enter)
        } else {
            primary
        },
    ]
}

/// What ends and what is deleted. Of a single worktree, what it loses and its branch too; several
/// have a part each below.
fn question_rows<'a>(
    locale: Locale,
    view: &WorktreeView<'_>,
    removal: &Removal,
    asking: &RemovalDecision<'_>,
) -> Vec<DialogRow<'a>> {
    let mut rows = vec![scope(locale, removal)];
    let [only] = asking.parts.as_slice() else {
        return rows;
    };
    // The decision says the branch stays unless its box asks about deleting it.
    rows.extend(only.kept.map(|kept| keeps(locale, kept)));
    if let Some(discarded) = only.discarded {
        rows.push(DialogRow::Whole {
            text: locale.worktree_remove_uncommitted(discarded).into(),
            role: Role::StatusWarning,
            widen: false,
        });
    }
    if let Some((branch, ticked)) = only.offered {
        rows.push(DialogRow::Blank);
        rows.push(DialogRow::Choice(Box::new(ChoiceBox {
            label: locale
                .worktree_remove_delete_branch(branch.name.as_str())
                .into(),
            ticked,
            focused: asking.focus == ConfirmationControl::Choice,
            offered: true,
            target: worktree_target(view, ModalControl::Choice(0)),
        })));
        let (text, role) = branch_state(locale, branch);
        rows.push(DialogRow::Whole {
            text: text.into(),
            role,
            widen: false,
        });
    }
    rows
}

/// What a stopped removal goes on with.
fn resume_rows<'a>(
    locale: Locale,
    view: &WorktreeView<'_>,
    removal: &Removal,
) -> Vec<DialogRow<'a>> {
    let mut rows = vec![scope(locale, removal)];
    if removal.several() {
        let names: Vec<_> = removal
            .worktrees
            .iter()
            .map(|worktree| worktree.repository.as_str())
            .collect();
        rows.push(DialogRow::Prose(names.join(SEPARATOR).into()));
    }
    let kept = view.kept_branches();
    // Worktrees of one branch say it once.
    if let Some(first) = kept.first()
        && kept.iter().all(|branch| branch == first)
    {
        rows.push(keeps(locale, *first));
    }
    rows
}

fn scope<'a>(locale: Locale, removal: &Removal) -> DialogRow<'a> {
    DialogRow::Prose(if removal.closes() {
        locale
            .worktree_remove_scope(removal.terminals, removal.several())
            .into()
    } else {
        locale.worktree_delete_scope(removal.several()).into()
    })
}

fn keeps<'a>(locale: Locale, branch: Option<&str>) -> DialogRow<'a> {
    DialogRow::Prose(
        locale
            .worktree_remove_branch(branch.map(sanitize_terminal_text).as_deref())
            .into(),
    )
}

/// What deleting the branch would lose. One whose work is elsewhere loses nothing.
fn branch_state(locale: Locale, branch: &WorktreeRemovalBranch) -> (String, Role) {
    let target = branch
        .target
        .as_ref()
        .map(|target| sanitize_terminal_text(target.as_str()));
    (
        locale.worktree_remove_branch_state(
            branch.merged,
            target.as_deref(),
            branch.unique_commits,
        ),
        if branch.merged {
            Role::TextSecondary
        } else {
            Role::StatusWarning
        },
    )
}

/// The parts of the question, one for each of several worktrees.
struct Parts<'a> {
    parts: Vec<Vec<Words<'a>>>,
}

/// One text of a part, before it is wrapped.
enum Words<'a> {
    /// The repository it is of.
    Name(&'a str),
    Text(String, Role),
    /// The box that deletes its branch too, and whether it is ticked.
    Branch(String, bool),
    /// What that would lose, under the box's label.
    State(String, Role),
}

impl<'a> Parts<'a> {
    fn of(locale: Locale, asking: &RemovalDecision<'a>) -> Self {
        Self {
            parts: asking
                .parts
                .iter()
                .map(|part| part_words(locale, part))
                .collect(),
        }
    }

    /// The cells of the widest line that is cut rather than wrapped.
    fn width(&self) -> u16 {
        let widest = self
            .parts
            .iter()
            .flatten()
            .map(|words| match words {
                Words::Name(name) => display_width(&sanitize_terminal_text(name)),
                Words::Branch(label, _) => {
                    usize::from(MARKER) + display_width(&sanitize_terminal_text(label))
                }
                Words::Text(..) | Words::State(..) => 0,
            })
            .max()
            .unwrap_or(0);
        u16::try_from(widest).unwrap_or(u16::MAX)
    }

    /// The lines of all parts at `width`, a blank one between two.
    fn wrapped(&self, width: u16) -> Drawn<'_> {
        let mut lines = Vec::new();
        let mut spans = Vec::new();
        for part in &self.parts {
            if !lines.is_empty() {
                lines.push(PartLine::Blank);
            }
            let start = lines.len();
            for words in part {
                match words {
                    Words::Name(name) => lines.push(PartLine::Name(name)),
                    Words::Text(text, role) => lines.extend(
                        wrapped(text, width)
                            .into_iter()
                            .map(|line| PartLine::Text(line, *role, 0)),
                    ),
                    Words::Branch(label, ticked) => lines.push(PartLine::Branch(label, *ticked)),
                    Words::State(text, role) => lines.extend(
                        wrapped(text, width.saturating_sub(MARKER))
                            .into_iter()
                            .map(|line| PartLine::Text(line, *role, MARKER)),
                    ),
                }
            }
            spans.push(start..lines.len());
        }
        Drawn { lines, spans }
    }
}

fn part_words<'a>(locale: Locale, part: &RemovalPart<'a>) -> Vec<Words<'a>> {
    let mut words = vec![Words::Name(part.worktree.repository.as_str())];
    if let Some(discarded) = part.discarded {
        words.push(Words::Text(
            locale.worktree_part_uncommitted(discarded),
            Role::StatusWarning,
        ));
    }
    if let Some((branch, ticked)) = part.offered {
        words.push(Words::Branch(
            locale.worktree_remove_delete_branch(branch.name.as_str()),
            ticked,
        ));
        let (text, role) = branch_state(locale, branch);
        words.push(Words::State(text, role));
    }
    if let Some(kept) = part.kept {
        words.push(Words::Text(
            locale.worktree_remove_branch(kept.map(sanitize_terminal_text).as_deref()),
            Role::TextSecondary,
        ));
    }
    words
}

fn wrapped(text: &str, width: u16) -> Vec<String> {
    let line = |line: &Line<'_>| {
        line.spans
            .iter()
            .map(|span| span.content.as_ref())
            .collect::<String>()
    };
    wrap_text(
        &Text::from(sanitize_terminal_text(text).into_owned()),
        width,
    )
    .lines
    .iter()
    .map(line)
    .collect()
}

/// The parts' lines as a dialog of some width shows them.
struct Drawn<'a> {
    lines: Vec<PartLine<'a>>,
    /// The lines of each part.
    spans: Vec<Range<usize>>,
}

enum PartLine<'a> {
    Blank,
    Name(&'a str),
    /// A wrapped line, this many cells in.
    Text(String, Role, u16),
    Branch(&'a str, bool),
}

impl Drawn<'_> {
    /// The first line in sight where `capacity` lines are shown: the part last walked to stands in
    /// the middle, from its first line on where it does not fit, except that its box always shows
    /// while it holds the keys.
    fn start(&self, asking: &RemovalDecision<'_>, capacity: usize) -> usize {
        let Some(span) = self.spans.get(asking.seen) else {
            return 0;
        };
        let over = capacity.saturating_sub(span.len()) / 2;
        let mut start = span
            .start
            .saturating_sub(over)
            .min(self.lines.len().saturating_sub(capacity));
        if asking.place.is_some()
            && asking.focus == ConfirmationControl::Choice
            && let Some(held) =
                (span.clone()).find(|line| matches!(self.lines[*line], PartLine::Branch(..)))
            && held >= start + capacity
        {
            start = held + 1 - capacity;
        }
        start
    }

    fn paint(
        &self,
        frame: &mut Frame<'_>,
        list: Rect,
        view: &WorktreeView<'_>,
        asking: &RemovalDecision<'_>,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let start = self.start(asking, usize::from(list.height));
        let cells = usize::from(list.width);
        let ellipsis = theme.glyphs.ellipsis;
        for (y, (index, line)) in
            (list.y..list.bottom()).zip(self.lines.iter().enumerate().skip(start))
        {
            let mut write = |text: &str, role: Role, indent: u16| {
                frame
                    .buffer_mut()
                    .set_string(list.x + indent, y, text, theme.style(role));
            };
            match line {
                PartLine::Blank => {}
                PartLine::Name(name) => write(
                    &truncate_display(&sanitize_terminal_text(name), cells, ellipsis),
                    Role::TextPrimary,
                    0,
                ),
                PartLine::Text(text, role, indent) => write(text, *role, *indent),
                PartLine::Branch(label, ticked) => {
                    let Some(place) = self.spans.iter().position(|span| span.contains(&index))
                    else {
                        continue;
                    };
                    let choice = ChoiceBox {
                        label: (*label).into(),
                        ticked: *ticked,
                        focused: asking.focus == ConfirmationControl::Choice
                            && asking.place == Some(place),
                        offered: true,
                        target: worktree_target(view, ModalControl::Choice(place)),
                    };
                    choice.paint(frame, Rect::new(list.x, y, list.width, 1), theme, hits);
                }
            }
        }
        paint_list_position(frame, list, self.lines.len(), start, theme);
    }
}
