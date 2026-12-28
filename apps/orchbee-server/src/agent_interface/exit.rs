//! How agy ends by the person's Ctrl+C. One that stops no turn has the next one end it, however much
//! later that comes, until any other key goes in. agy says so in its footer, but nowhere while a
//! status line of the person's stands in its place, nor over some of agy's own lists. As agy ends, it
//! leaves under its last screen how to go on with the conversation, and its process runs on for up to
//! a second.
use std::ops::Range;

use super::{Ended, Reading, Surface};

/// How agy says that in its footer. It names the key the person has bound to it, and only this one is
/// what their conversation view types.
const NEXT: &str = "press ctrl+c again to exit";
/// What agy leaves as it ends: this row, and then the command that opens the conversation again.
const RESUME: &str = "Resume with -c (or command below):";
const COMMAND: &str = "agy --conversation=";

/// The foot of a screen of agy's, where its footer stands.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Foot {
    /// The rows that say that the next Ctrl+C ends agy, or would.
    pub(super) rows: Range<usize>,
    /// The next Ctrl+C ends agy.
    pub(super) armed: bool,
    /// agy's footer would say so.
    pub(super) tells: bool,
    /// agy names on the screen what the right arrow does.
    pub(super) arrows: bool,
}

/// Whether `row` says it, after what agy's Vim editing puts before the footer's words.
fn says(row: &str) -> bool {
    let row = row.trim_start();
    let badge = (row.strip_prefix("-- ")).and_then(|row| row.split_once(" --"));
    let row = badge.map_or(row, |(_, said)| said.trim_start());
    row.strip_prefix(NEXT)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
}

/// Which of the rows `foot` of `rows` says it.
fn said(rows: &[impl AsRef<str>], foot: Range<usize>) -> Option<usize> {
    foot.rev().find(|&row| says(rows[row].as_ref()))
}

impl Foot {
    /// The foot of a screen of `rows` that reads as `reading`, which knows whether agy's footer would
    /// say so. The row over it may say what the next key does.
    pub(super) fn read(reading: &Reading, rows: &[&str]) -> Self {
        let block = reading.block.clone();
        let boxed = reading.composer.clone().unwrap_or(block.start..block.start);
        let last = block.end.saturating_sub(2).max(block.start)..block.end;
        let said = said(rows, last.start.max(boxed.end)..block.end);
        let mut around = (block.start..boxed.start).chain(boxed.end..block.end);
        Self {
            rows: said.map_or(last, |row| row..row + 1),
            armed: said.is_some(),
            tells: reading.foot.tells,
            arrows: around.any(|row| rows[row].contains('→')),
        }
    }

    /// The foot of a screen of `rows` that no recognizer reads. One row of the person's status line may
    /// stand under agy's footer there.
    pub(super) fn unread(rows: &[String]) -> Self {
        let last = (rows.iter()).rposition(|row| !row.trim().is_empty());
        let last = last.unwrap_or_default();
        let last = last.saturating_sub(1)..last + 1;
        let said = said(rows, last.clone());
        Self {
            rows: said.map_or(last, |row| row..row + 1),
            armed: said.is_some(),
            tells: false,
            arrows: rows.iter().any(|row| row.contains('→')),
        }
    }
}

/// What a Ctrl+C meets in agy.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Meets {
    /// A turn that it stops, one that asks for leave too.
    Work,
    /// Nothing that it stops, so that the next one ends agy.
    Rest,
    /// Nobody can tell.
    Untold,
}

impl Meets {
    /// On a screen that reads as `reading`, none where no recognizer reads it.
    pub(super) fn on(reading: Option<&Reading>) -> Self {
        match reading.map(|reading| &reading.surface) {
            Some(Surface::Main(main)) if main.busy() => Self::Work,
            Some(Surface::Dialog(_)) => Self::Work,
            // It leaves alone the turn that runs under one of these.
            Some(
                Surface::Main(_)
                | Surface::Question(_)
                | Surface::Models(_)
                | Surface::AgentPage(_),
            ) => Self::Rest,
            Some(
                Surface::Page(_)
                | Surface::Survey(_)
                | Surface::Transcript(_)
                | Surface::AgentView(_),
            )
            | None => Self::Untold,
        }
    }
}

/// Whether the next Ctrl+C ends agy, by the keys that went in. agy's footer tells it better, where it
/// does.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum Exit {
    /// Nobody can tell.
    #[default]
    Unsure,
    /// It does not: another key went in after the last one, or agy's footer says nothing of it.
    Far,
    /// The last one met something to stop, which may just have ended by itself.
    Stopping,
    /// It does: the last one met agy at rest, and no other key went in since.
    Armed,
}

impl Exit {
    /// Where another Ctrl+C leaves agy, which `meets` this there.
    pub(super) const fn after(self, meets: Meets) -> Self {
        match (self, meets) {
            (_, Meets::Rest) => Self::Armed,
            (Self::Far, Meets::Work) => Self::Stopping,
            // The one before may have stopped already what agy still showed at work.
            (_, Meets::Work | Meets::Untold) => Self::Unsure,
        }
    }

    /// Takes the next `reading` of agy's screen.
    pub(super) fn follow(&mut self, reading: &Reading) {
        let foot = &reading.foot;
        let stopped = matches!(&reading.surface, Surface::Main(main)
            if main.ended == Some(Ended::Interrupted));
        *self = match (*self, Meets::on(Some(reading))) {
            (Self::Far, _) => Self::Far,
            // From now on the footer tells.
            _ if foot.armed => Self::Unsure,
            (Self::Unsure, _) if foot.tells => Self::Far,
            (Self::Stopping, Meets::Rest) if foot.tells || stopped => Self::Far,
            // A turn has begun by itself.
            (Self::Armed, Meets::Work) => Self::Unsure,
            (exit, _) => exit,
        };
    }

    /// Takes the next `reading` of agy's screen, and says there that the next Ctrl+C ends agy where
    /// nothing on it would.
    pub(crate) fn tell(&mut self, reading: &mut Reading) {
        self.follow(reading);
        let rests = Meets::on(Some(reading)) == Meets::Rest;
        reading.foot.armed |= *self == Self::Armed && rests && !reading.foot.tells;
    }
}

/// Whether agy has ended on a screen of `rows`, though its process may still run: they end in what it
/// leaves then.
pub(crate) fn ended(rows: &[String]) -> bool {
    let Some(resume) = rows.iter().rposition(|row| row.trim_end() == RESUME) else {
        return false;
    };
    let mut below = (rows[resume + 1..].iter()).filter(|row| !row.trim().is_empty());
    // A narrow window wraps the command.
    below.next().is_none_or(|row| row.starts_with(COMMAND)) && below.count() <= 1
}
