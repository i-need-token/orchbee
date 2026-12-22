//! How many pieces of files a node's wire holds written before their answers. A written piece
//! waits in the link's buffers, where a key typed later cannot go ahead of it, so their number is
//! what the link carries in one round trip, learned from the answers, and little more. A slow link
//! then holds input back by some pieces instead of a whole chunk, and a fast link to a distant
//! machine still carries half a chunk in each round trip.

use std::time::Duration;

use orchbee_capability_node_protocol::MAXIMUM_FILE_STAGE_CHUNK_BYTES;
use orchbee_machine_protocol::{CREDIT_REGRANT_THRESHOLD, INITIAL_CREDIT};

/// The most content of a file one request carries: about 40 milliseconds of a link that takes
/// 200 KB a second, which input cannot go ahead of once it is written.
pub(crate) const FILE_PIECE_BYTES: usize = 8 * 1024;
/// The pieces of one full chunk.
pub(super) const CHUNK_PIECES: usize = MAXIMUM_FILE_STAGE_CHUNK_BYTES / FILE_PIECE_BYTES;
/// The most pieces ahead on any link. The machine hub lets a node's channel have `INITIAL_CREDIT`
/// bytes on their way and may owe it almost `CREDIT_REGRANT_THRESHOLD` of them, so with more pieces
/// ahead a key would wait one more round trip for the hub to let it go.
const MOST_AHEAD: usize = (INITIAL_CREDIT - CREDIT_REGRANT_THRESHOLD) as usize / FILE_PIECE_BYTES;
/// The pieces ahead on a wire that has not learned yet how its link takes them.
const FIRST_AHEAD: usize = 4;
/// How long input may wait behind the pieces a link has not carried yet. Without some that wait, the
/// link would stand idle whenever an answer comes late.
const INPUT_MAY_WAIT: Duration = Duration::from_millis(100);

/// How many pieces one wire writes before their answers, as its link takes them.
#[derive(Debug)]
pub(super) struct FilePace {
    ahead: usize,
    /// How many pieces were answered so far.
    answered: u64,
    /// The shortest round trip since a piece was last written with none ahead.
    round_trip: Duration,
    /// The least time the link took for one piece, among this chunk's worth of answers and among
    /// the one before.
    apiece: [Duration; 2],
}

/// What the wire keeps of a written piece for its answer.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct WrittenPiece {
    /// How many pieces had been answered.
    answered: u64,
    /// Whether no other piece was unanswered.
    alone: bool,
}

impl FilePace {
    pub(super) const fn new() -> Self {
        Self {
            ahead: FIRST_AHEAD,
            answered: 0,
            round_trip: Duration::MAX,
            apiece: [Duration::MAX; 2],
        }
    }

    /// How many pieces may be written and not yet answered.
    pub(super) const fn ahead(&self) -> usize {
        self.ahead
    }

    /// A piece that is written now, while `unanswered` others are ahead.
    pub(super) const fn written(&self, unanswered: usize) -> WrittenPiece {
        WrittenPiece {
            answered: self.answered,
            alone: unanswered == 0,
        }
    }

    /// Learns from the answer to `piece`, which came `round_trip` after it was written.
    pub(super) fn answered(&mut self, piece: WrittenPiece, round_trip: Duration) {
        self.answered += 1;
        if piece.alone {
            self.round_trip = round_trip;
        }
        self.round_trip = self.round_trip.min(round_trip);
        // The link carried each piece answered meanwhile, this one included.
        let carried = u32::try_from(self.answered - piece.answered).unwrap_or(u32::MAX);
        let [latest, before] = self.apiece;
        let latest = latest.min(round_trip / carried);
        let apiece = latest.min(before).max(Duration::from_nanos(1));
        let ahead = (self.round_trip + INPUT_MAY_WAIT).as_nanos() / apiece.as_nanos();
        self.ahead = usize::try_from(ahead)
            .unwrap_or(MOST_AHEAD)
            .clamp(1, MOST_AHEAD);
        self.apiece = if self.answered.is_multiple_of(CHUNK_PIECES as u64) {
            [Duration::MAX, latest]
        } else {
            [latest, before]
        };
    }
}

#[cfg(test)]
mod tests;
