//! When a terminal that stopped inside an escape sequence has that sequence cancelled. A Host of an
//! earlier version exports a terminal only between two sequences, and a program may stop inside one
//! for good: it was suspended or killed there, or its last output ended inside a character. A
//! terminal found inside one at every try for two minutes gets no more of it, so what the cancel
//! cuts off is lost already.

use super::held::Hold;
use crate::session_keeper::Refused;

/// The refusals in a row after which the next try cancels the sequence, which the growing waits
/// spread over two minutes.
const REFUSALS: u32 = 6;

/// Whether the next try of a move held back by `hold` first cancels the sequence its terminal is
/// in.
pub(super) fn due(hold: &Hold) -> bool {
    hold.refused == Refused::Passing("mid-sequence") && hold.refusals >= REFUSALS
}
