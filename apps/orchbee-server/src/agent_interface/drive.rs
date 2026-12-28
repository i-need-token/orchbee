//! The loop that carries one script out against one terminal: read the screen, recognize it,
//! decide, type at most one gated key, and read again until the script ends.
use std::ops::Range;

use orchbee_terminal_protocol::TerminalTextFrame;

use super::{
    Anchor, Next, Open, Outcome, Reading, Recognizers, Runs, Screen, Script, StepKey, Stop, looks,
};
use crate::agent_screen::Version;

/// One fresh read of the terminal's visible screen.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Capture {
    pub(crate) generation: u64,
    pub(crate) revision: u64,
    pub(crate) columns: u16,
    /// Each visible row's text exactly as the Host draws it.
    pub(crate) rows: Vec<String>,
    pub(crate) looks: Vec<Runs>,
    pub(crate) cursor: Option<(u16, u16)>,
}

impl Capture {
    /// What `frame` shows, whose visible rows have the text `rows`.
    pub(crate) fn new(frame: &TerminalTextFrame, rows: Vec<String>) -> Self {
        let cursor = frame.cursor;
        Self {
            generation: frame.route.generation.get(),
            revision: frame.route.revision,
            columns: frame.geometry.columns,
            rows,
            looks: looks(frame),
            cursor: cursor.visible.then_some((cursor.column, cursor.row)),
        }
    }

    pub(crate) fn screen(&self) -> Screen<'_> {
        Screen {
            rows: &self.rows,
            looks: &self.looks,
            columns: self.columns,
            cursor: self.cursor,
        }
    }
}

/// What became of one gated key.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Typed {
    Written,
    /// The rows the key was decided on changed, or other input was still on its way: nothing
    /// was typed.
    Changed,
    /// The Agent has drawn nothing since the last gated key: nothing was typed.
    Early,
    /// A person typed or moved the pointer into the terminal: nothing was typed.
    Person,
    /// The terminal's Host or Worker is an older one that gates no key on rows: nothing was typed.
    TooOld,
    /// The Host did not find the process, which may be gone: nothing was typed.
    Gone,
    /// The key did not leave the Server: nothing was typed.
    NotSent,
    /// The key may or may not have been typed.
    Uncertain,
}

/// The terminal a script acts on.
pub(crate) trait Terminal {
    /// A fresh read of the screen, none where this one failed, or why there is none any more.
    fn read(&mut self) -> Result<Option<Capture>, Stop>;
    /// Types `key` only while `rows` of `capture` still hold, the process is the one `capture`
    /// was read from, and no person has typed since the last quiet moment or shortly before it.
    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed;
    /// How many inputs of a person reached the terminal since the intent began.
    fn inputs(&self) -> usize;
    /// Waits for a person who types in the terminal to pause, so that a key decided on what they
    /// left there may go in: false where the intent ends for them instead.
    fn quiet(&mut self) -> bool;
    /// Which conversation agy has open now, for a script that takes it to `wanted`.
    fn open(&mut self, wanted: Option<&str>) -> Open;
    /// Waits before the next read: false once the current step has had its time.
    fn pause(&mut self) -> bool;
}

/// Carries `script` out on `terminal`, reading screens with `recognizers` for an agy of
/// `version`. A key the Host refuses because its rows changed, or because a person types, is
/// decided again on the next screen, as long as its step has time.
pub(crate) fn drive(
    script: &mut Script,
    recognizers: &Recognizers,
    version: Option<&Version>,
    terminal: &mut impl Terminal,
) -> Outcome {
    let mut last: Option<(Capture, Option<Reading>)> = None;
    loop {
        let capture = match terminal.read() {
            Ok(Some(capture)) => capture,
            _ if script.ended() => return Outcome::Confirmed,
            // A read fails while the Agent's process changes, and where the computer has no time for
            // it, which says nothing of whether the Agent still runs.
            Ok(None) if terminal.pause() => continue,
            Ok(None) => return script.stopped(Stop::UnknownScreen),
            Err(reason) => return script.stopped(reason),
        };
        // A screen that stands still reads as it did.
        let (capture, reading) = match &mut last {
            Some(last) if last.0 == capture => last,
            last => {
                let reading = recognizers.read(&capture.screen(), version);
                last.insert((capture, reading))
            }
        };
        if script.moves() {
            let open = terminal.open(script.wanted());
            script.opened(open);
        }
        script.inputs(terminal.inputs());
        let next = match reading {
            Some(reading) => script.next(reading),
            None => script.unread(&capture.rows),
        };
        let late = match next {
            Next::Done(outcome) => return outcome,
            Next::Wait if reading.is_some() => Stop::NoEffect,
            Next::Wait => Stop::UnknownScreen,
            Next::Press { key, anchor } => {
                let rows = match reading {
                    Some(reading) => reading.region(anchor),
                    None => (anchor == Anchor::Screen).then_some(0..capture.rows.len()),
                };
                let Some(rows) = rows else {
                    return script.stopped(Stop::StateChanged);
                };
                match terminal.press(&key, capture, rows) {
                    Typed::Written | Typed::Uncertain => {
                        script.typed();
                        continue;
                    }
                    Typed::Changed | Typed::Early => Stop::StateChanged,
                    Typed::Person if terminal.quiet() => Stop::PersonTyped,
                    Typed::Person => return script.stopped(Stop::PersonTyped),
                    Typed::TooOld => return script.stopped(Stop::TerminalTooOld),
                    // The next read tells whether it is gone, or the computer had no time to look.
                    Typed::Gone => Stop::UnknownScreen,
                    Typed::NotSent => return script.stopped(Stop::NotDelivered),
                }
            }
        };
        if !terminal.pause() {
            return script.stopped(late);
        }
    }
}
