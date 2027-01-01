//! Conservative live-tail presentation: only a proved empty suffix may reveal retained rows.

// module-layer: presentation

use crate::terminal_viewport::ViewportWindow;
use orchbee_client_exchange::time::Instant;
use orchbee_terminal_protocol::{
    MouseTracking, TerminalFrameRoute, TerminalRowWindowRoute, TerminalTextFrame, TerminalTextRow,
};
use std::time::Duration;

/// How long a terminal must draw nothing before the rows left blank at its end are trimmed.
const QUIET: Duration = Duration::from_secs(1);
/// How long rows must stand blank at the end of a terminal that keeps drawing.
const STANDING: Duration = Duration::from_secs(5);

/// How many of an Agent's trailing blank rows are trimmed now.
///
/// An Agent erases and draws the area around its input again and again, and that area grows and
/// shrinks. To trim what each frame leaves blank would move the text above it down and up as often.
/// So the text moves down only once the terminal has drawn nothing for a moment, or once rows have
/// long stood blank while a spinner turns. It moves up at once, as output at the end of any terminal
/// moves it, and a row pushed into history ends the trim, since the rows above the screen are others
/// then.
#[derive(Debug, Default)]
pub(super) struct Trim {
    rows: u32,
    followed: Option<Followed>,
    waiting: Option<Waiting>,
    /// Whether the rows above the screen stay out of sight.
    held: bool,
}

/// The last live frame followed.
#[derive(Debug)]
struct Followed {
    route: TerminalFrameRoute,
    size: (u16, u16),
    scrollback_rows: u64,
    blank_rows: u32,
}

/// Blank rows that are not trimmed yet.
#[derive(Debug)]
struct Waiting {
    /// Since when the terminal has drawn nothing.
    quiet: Instant,
    /// Since when at least `rows` rows have stood blank.
    standing: Instant,
    rows: u32,
}

impl Trim {
    /// The rows trimmed: never one that the last frame followed shows something in.
    pub(super) const fn rows(&self) -> u32 {
        if self.held { 0 } else { self.rows }
    }

    /// Trims nothing until other rows stand above the screen.
    pub(super) const fn hold(&mut self) {
        self.held = true;
    }

    /// Follows the live `frame` as it stands at `now`, whether or not it changed since.
    pub(super) fn follow(&mut self, frame: &TerminalTextFrame, now: Instant) {
        if self
            .followed
            .as_ref()
            .is_none_or(|followed| followed.route != frame.route)
        {
            self.adopt(frame, now);
        }
        let Some(blank_rows) = self.followed.as_ref().map(|followed| followed.blank_rows) else {
            return;
        };
        let Some(waiting) = &self.waiting else {
            return;
        };
        self.rows = if now.saturating_duration_since(waiting.quiet) >= QUIET {
            blank_rows
        } else if now.saturating_duration_since(waiting.standing) >= STANDING {
            waiting.rows
        } else {
            return;
        };
        self.wait(blank_rows, now, true);
    }

    fn adopt(&mut self, frame: &TerminalTextFrame, now: Instant) {
        let blank_rows = blank_rows(frame);
        let size = (frame.geometry.columns, frame.geometry.rows);
        let previous = self.followed.replace(Followed {
            route: frame.route,
            size,
            scrollback_rows: frame.scrollback_rows,
            blank_rows,
        });
        // Nobody saw another frame at this size, so this one trims all it leaves blank.
        let Some(previous) = previous.filter(|previous| previous.size == size) else {
            self.rows = blank_rows;
            self.waiting = None;
            self.held = false;
            return;
        };
        let pushed = previous.scrollback_rows != frame.scrollback_rows;
        self.held &= !pushed;
        self.rows = if pushed { 0 } else { self.rows.min(blank_rows) };
        self.wait(blank_rows, now, pushed);
    }

    /// Waits for the `blank_rows` rows that are not trimmed yet, `anew` from now on.
    fn wait(&mut self, blank_rows: u32, now: Instant, anew: bool) {
        let standing = self.waiting.take().filter(|_| !anew);
        if blank_rows == self.rows {
            return;
        }
        self.waiting = Some(match standing {
            Some(waiting) => Waiting {
                quiet: now,
                standing: waiting.standing,
                rows: waiting.rows.min(blank_rows),
            },
            None => Waiting {
                quiet: now,
                standing: now,
                rows: blank_rows,
            },
        });
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Target {
    pub(super) frame: TerminalFrameRoute,
    pub(super) rows_before: u32,
}

impl Target {
    pub(super) fn trimming(frame: &TerminalTextFrame, rows_before: u32) -> Option<Self> {
        (rows_before > 0).then_some(Self {
            frame: frame.route,
            rows_before,
        })
    }

    pub(super) fn admits(self, live: &TerminalTextFrame, window: &ViewportWindow) -> bool {
        self.frame == live.route
            && !window.graphics_present
            && window.route.attachment_id == live.route.attachment_id
            && window.route.host_epoch == live.route.host_epoch
            && window.route.generation == live.route.generation
            && window.route.revision == live.route.revision
            && window.route.columns == live.geometry.columns
            && window.route.row_count == live.geometry.rows
            && window.route.total_rows
                == live
                    .scrollback_rows
                    .saturating_add(u64::from(live.geometry.rows))
            && window.route.start_row
                == live
                    .scrollback_rows
                    .saturating_sub(u64::from(self.rows_before))
    }
}

/// The retained rows above the seam of the last acknowledged tail window. A later live frame is
/// painted below them at once while they still describe the same history; the exact read that
/// frame starts replaces them when its window is acknowledged.
#[derive(Debug)]
pub(super) struct RetainedTail {
    route: TerminalRowWindowRoute,
    foreground: u32,
    background: u32,
    rows_before: u16,
    rows: Vec<TerminalTextRow>,
}

impl RetainedTail {
    /// Copy the rows above the seam of `target`'s window; `None` for a window with fewer of them, or
    /// one that is not a graphics-free tail.
    pub(super) fn capture(window: &ViewportWindow, target: Target) -> Option<Self> {
        let rows_before = window
            .route
            .total_rows
            .checked_sub(u64::from(window.route.row_count))?
            .checked_sub(window.route.start_row)?;
        let rows_before = u16::try_from(rows_before).ok()?;
        if window.graphics_present
            || u32::from(rows_before) < target.rows_before
            || rows_before >= window.route.row_count
        {
            return None;
        }
        Some(Self {
            route: window.route,
            foreground: window.foreground,
            background: window.background,
            rows_before,
            rows: window
                .rows
                .iter()
                .filter(|row| row.index < rows_before)
                .cloned()
                .collect(),
        })
    }

    pub(super) const fn route(&self) -> &TerminalRowWindowRoute {
        &self.route
    }

    /// Admit `live` below the last `trimmed` of these rows at most: same attachment, generation,
    /// geometry, default colors and scrollback count, and never more of them than rows `live` leaves
    /// blank, so only rows the live grid no longer shows stay hidden.
    pub(super) fn presents(
        &self,
        live: &TerminalTextFrame,
        trimmed: u32,
    ) -> Option<TailPresentation<'_>> {
        let rows_before = trimmed
            .min(u32::from(self.rows_before))
            .min(blank_rows(live));
        let first_row = self.rows_before - u16::try_from(rows_before).ok()?;
        (rows_before > 0
            && self.route.attachment_id == live.route.attachment_id
            && self.route.host_epoch == live.route.host_epoch
            && self.route.generation == live.route.generation
            && self.route.columns == live.geometry.columns
            && self.route.row_count == live.geometry.rows
            && self.foreground == live.foreground
            && self.background == live.background
            && self.route.total_rows
                == live
                    .scrollback_rows
                    .saturating_add(u64::from(live.geometry.rows)))
        .then(|| TailPresentation {
            retained: &self.rows,
            first_row,
            foreground: self.foreground,
            background: self.background,
            rows_before,
            start_row: self.route.start_row + u64::from(first_row),
        })
    }
}

/// What an automatic tail paints: retained rows above the seam, live rows below it.
#[derive(Clone, Copy, Debug)]
pub struct TailPresentation<'a> {
    pub(crate) retained: &'a [TerminalTextRow],
    /// The index in `retained`'s window of the row painted first.
    pub(crate) first_row: u16,
    pub(crate) foreground: u32,
    pub(crate) background: u32,
    pub(crate) rows_before: u32,
    /// The absolute row painted first, for selection and find coordinates.
    pub(crate) start_row: u64,
}

/// The rows at the end of the live grid that show nothing and may give way to retained ones.
pub(super) fn blank_rows(frame: &TerminalTextFrame) -> u32 {
    if frame.alternate_screen
        || frame.interaction.mouse_tracking() != MouseTracking::None
        || frame.geometry.rows < 2
        || frame.geometry.columns == 0
        || frame.rows.len() != usize::from(frame.geometry.rows)
        || frame.scrollback_rows == 0
        || frame.graphics_present == Some(true)
    {
        return 0;
    }
    let blank = frame
        .rows
        .iter()
        .rev()
        .take(frame.rows.len() - 1)
        .take_while(|row| {
            row.flags == 0
                && row.prompt_class == 0
                && row.cells.len() == usize::from(frame.geometry.columns)
                && !(frame.cursor.visible && frame.cursor.row == row.index)
                && row.cells.iter().all(|cell| {
                    cell.text.trim().is_empty()
                        && cell.style.flags == 0
                        && cell.style.background == 0x1000000
                        && cell.style.underline == 0
                        && cell.style.underline_color == 0x2000000
                })
        })
        .count();
    u32::try_from(blank.min(usize::try_from(frame.scrollback_rows).unwrap_or(usize::MAX)))
        .unwrap_or(0)
}
