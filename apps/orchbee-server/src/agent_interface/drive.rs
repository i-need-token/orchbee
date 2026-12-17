//! The loop that carries one script out against one terminal: read the screen, recognize it,
//! decide, type at most one gated key, and read again until the script ends.
use std::ops::Range;

use super::{Next, Open, Outcome, Recognizers, Screen, Script, StepKey, Stop};
use crate::agent_screen::Version;

/// One fresh read of the terminal's visible screen.
#[derive(Clone, Debug)]
pub(crate) struct Capture {
    pub(crate) generation: u64,
    pub(crate) revision: u64,
    pub(crate) columns: u16,
    /// Each visible row's text exactly as the Host draws it.
    pub(crate) rows: Vec<String>,
    pub(crate) cursor: Option<(u16, u16)>,
}

/// What became of one gated key.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Typed {
    Written,
    /// The rows the key was decided on changed, or other input was still on its way: nothing
    /// was typed.
    Changed,
    /// A person typed or moved the pointer into the terminal: nothing was typed.
    Person,
    /// The Host cannot gate a key on rows: nothing was typed.
    Unsupported,
    /// The terminal or its process is gone: nothing was typed.
    Gone,
    /// The key did not leave the Server: nothing was typed.
    NotSent,
    /// The key may or may not have been typed.
    Uncertain,
}

/// The terminal a script acts on.
pub(crate) trait Terminal {
    /// A fresh read of the screen, or why there is none.
    fn read(&mut self) -> Result<Capture, Stop>;
    /// Types `key` only while `rows` of `capture` still hold, the process is the one `capture`
    /// was read from, and no person has typed since the intent began or shortly before it.
    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed;
    /// Which conversation agy has open now.
    fn open(&mut self) -> Open;
    /// Waits before the next read: false once the current step has had its time.
    fn pause(&mut self) -> bool;
}

/// How often one step is decided again after the Host found its rows changed.
const RETRIES: usize = 3;

/// Carries `script` out on `terminal`, reading screens with `recognizers` for an agy of
/// `version`.
pub(crate) fn drive(
    script: &mut Script,
    recognizers: &Recognizers,
    version: Option<&Version>,
    terminal: &mut impl Terminal,
) -> Outcome {
    let mut capture = match terminal.read() {
        Ok(capture) => capture,
        Err(reason) => return script.stopped(reason),
    };
    let mut retries = 0;
    loop {
        let screen = Screen {
            rows: &capture.rows,
            columns: capture.columns,
            cursor: capture.cursor,
        };
        let reading = recognizers.read(&screen, version);
        if script.moves() {
            script.opened(terminal.open());
        }
        match script.next(reading.as_ref().map(|reading| &reading.surface)) {
            Next::Done(outcome) => return outcome,
            Next::Wait => {
                if !terminal.pause() {
                    return script.stopped(match reading {
                        Some(_) => Stop::NoEffect,
                        None => Stop::UnknownScreen,
                    });
                }
            }
            Next::Press { key, anchor } => {
                let Some(rows) = reading.as_ref().and_then(|reading| reading.region(anchor)) else {
                    return script.stopped(Stop::StateChanged);
                };
                match terminal.press(&key, &capture, rows) {
                    Typed::Written | Typed::Uncertain => {
                        script.typed();
                        retries = 0;
                    }
                    Typed::Changed if retries < RETRIES => {
                        retries += 1;
                        if !terminal.pause() {
                            return script.stopped(Stop::StateChanged);
                        }
                    }
                    Typed::Changed => return script.stopped(Stop::StateChanged),
                    Typed::Person => return script.stopped(Stop::PersonTyped),
                    Typed::Unsupported => return script.stopped(Stop::Unsupported),
                    Typed::Gone => return script.stopped(Stop::AgentGone),
                    Typed::NotSent => return script.stopped(Stop::NotDelivered),
                }
            }
        }
        capture = match terminal.read() {
            Ok(capture) => capture,
            Err(reason) => return script.stopped(reason),
        };
    }
}
