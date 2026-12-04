//! A Change machine list's own presentation: the columns each row ends with, what the machine has
//! free and, in a level's list, how many terminals run there, or its state word, the column names
//! its heading ends with, and what its query finds.

use crate::action_menu::{MenuAction, MenuView};
use crate::localization::{Locale, MachineColumn};
use crate::machine_capacity::{UNKNOWN, parts};
use crate::machine_change::Row;
use crate::machine_settings::{Machine, State};
use crate::terminal_text::display_width;
use crate::tui_theme::Role;
use std::borrow::Cow;

/// Blank cells between two columns.
const COLUMN_GAP: usize = 2;

/// The cells a machine's name keeps beside the columns, enough to tell machines apart. With less
/// room the list drops the columns and their names, as optional metadata goes before a label
/// truncates (docs/tui/layout.md).
pub(super) const NAME_MINIMUM: usize = 8;

/// The cells a figure takes in the range machines report: a share up to `100%`, and gigabytes
/// below a thousand, up to `999 GB`. No column is narrower, so a reading that moves a figure past
/// ten or a hundred keeps every row, and the menu, as wide as it was, and a press held across it
/// still clicks.
const SHARE_CELLS: usize = 4;
const GIGABYTE_CELLS: usize = 6;

/// One run of a row's end: its text and its role.
type Run = (Cow<'static, str>, Role);

/// The columns a list's rows end with, right-aligned under their names: free CPU, memory and disk,
/// then, in a level's list, how many of the Session's terminals run there. Each is as wide as its
/// name or its widest figure, and a state word spans them all from the first column's start.
pub(super) struct Columns {
    names: Vec<&'static str>,
    widths: Vec<usize>,
    /// All the columns with the gaps between them, or a wider state word.
    width: usize,
}

impl Columns {
    pub(super) fn of(rows: &[Row], locale: Locale) -> Self {
        let mut columns = vec![
            (MachineColumn::Cpu, SHARE_CELLS),
            (MachineColumn::Memory, GIGABYTE_CELLS),
            (MachineColumn::Disk, GIGABYTE_CELLS),
        ];
        if rows.iter().any(|row| row.terminals.is_some()) {
            columns.push((MachineColumn::Terminals, 1));
        }
        let names: Vec<_> = columns
            .iter()
            .map(|(column, _)| locale.machine_change_column(*column))
            .collect();
        let mut widths: Vec<_> = columns
            .iter()
            .zip(&names)
            .map(|((_, least), name)| display_width(name).max(*least))
            .collect();
        let mut word = 0;
        for row in rows {
            match end(row) {
                End::Figures(figures) => {
                    for (width, (text, _)) in widths.iter_mut().zip(&figures) {
                        *width = (*width).max(display_width(text));
                    }
                }
                End::State(machine) => {
                    word = word.max(display_width(locale.machine_state_word(machine)));
                }
            }
        }
        let width = spanned(&widths).max(word);
        Self {
            names,
            widths,
            width,
        }
    }

    /// The column names at the heading's end, each over the figures it names.
    pub(super) fn heading(&self) -> String {
        self.lay_out(
            self.names
                .iter()
                .map(|name| (Cow::Borrowed(*name), Role::TextSecondary))
                .collect(),
        )
        .into_iter()
        .map(|(text, _)| text)
        .collect()
    }

    /// What `row` ends with in runs of one role each, always as wide as the columns: the figures
    /// of a machine that can take a terminal, a low one in amber, or the word for its state.
    pub(super) fn cells(&self, row: &Row, locale: Locale) -> Vec<Run> {
        match end(row) {
            End::Figures(figures) => self.lay_out(
                figures
                    .into_iter()
                    .map(|(text, role)| (text.into(), role))
                    .collect(),
            ),
            End::State(machine) => {
                let word = locale.machine_state_word(machine);
                vec![
                    (
                        word.into(),
                        crate::tui_render::settings::machines::state_role(machine),
                    ),
                    blank(self.width.saturating_sub(display_width(word))),
                ]
                .into_iter()
                .filter(|(text, _)| !text.is_empty())
                .collect()
            }
        }
    }

    /// `texts`, one per column in order, each right-aligned in its column after the blank run
    /// before it; a column past the last text stays blank.
    fn lay_out(&self, texts: Vec<Run>) -> Vec<Run> {
        let mut runs = Vec::new();
        let mut gap = self.width - spanned(&self.widths);
        let mut texts = texts.into_iter();
        for (index, width) in self.widths.iter().enumerate() {
            if index > 0 {
                gap += COLUMN_GAP;
            }
            match texts.next() {
                Some((text, role)) => {
                    gap += width.saturating_sub(display_width(&text));
                    if gap > 0 {
                        runs.push(blank(gap));
                    }
                    runs.push((text, role));
                    gap = 0;
                }
                None => gap += width,
            }
        }
        if gap > 0 {
            runs.push(blank(gap));
        }
        runs
    }
}

/// What a row ends with.
enum End<'r> {
    /// While its machine can take a terminal: free CPU, memory and disk, a low one in amber and
    /// one its source could not give `—`, then how many of the Session's terminals run there.
    Figures(Vec<(String, Role)>),
    /// Otherwise the machine's state word.
    State(&'r Machine),
}

fn end(row: &Row) -> End<'_> {
    if let Some(machine) = row
        .machine
        .as_ref()
        .filter(|machine| machine.state != State::Online)
    {
        return End::State(machine);
    }
    let mut figures: Vec<_> = row.capacity().map_or_else(
        || vec![(UNKNOWN.to_owned(), Role::TextSecondary); 3],
        |capacity| {
            parts(capacity)
                .into_iter()
                .map(|part| {
                    let role = if part.low {
                        Role::StatusWarning
                    } else {
                        Role::TextSecondary
                    };
                    (part.text, role)
                })
                .collect()
        },
    );
    if let Some(count) = row.terminals {
        figures.push((count.to_string(), Role::TextSecondary));
    }
    End::Figures(figures)
}

/// The columns' widths with the gaps between them.
fn spanned(widths: &[usize]) -> usize {
    widths.iter().sum::<usize>() + COLUMN_GAP * widths.len().saturating_sub(1)
}

fn blank(width: usize) -> Run {
    (" ".repeat(width).into(), Role::TextSecondary)
}

/// The rows a query finds: a machine by any part of its name or address, without regard to case,
/// and Manage machines… by its title.
pub(super) fn results(
    menu: &MenuView<'_>,
    rows: &[Row],
    query: &str,
    locale: Locale,
) -> Vec<usize> {
    let here = locale.machine_change_here();
    let wanted = query.trim().to_lowercase();
    menu.actions
        .iter()
        .enumerate()
        .filter(|(_, action)| match action {
            MenuAction::MoveToMachine(index) => rows
                .get(usize::from(*index))
                .is_some_and(|row| row.matches(query, here)),
            action => action
                .object_title(locale, None)
                .to_lowercase()
                .contains(&wanted),
        })
        .map(|(index, _)| index)
        .collect()
}
