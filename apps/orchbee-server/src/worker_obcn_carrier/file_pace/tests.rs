//! Runs the pace against simulated links, on which a piece takes its size over the link's rate, one
//! after another, and then the round trip. Nothing here waits for real time.
use super::*;
use std::collections::VecDeque;

/// What sending files over a link came to.
struct Sent {
    took: Duration,
    /// How long input typed right behind each written piece would wait for the link, sorted.
    held: Vec<Duration>,
}

impl Sent {
    fn held_at_most(&self) -> Duration {
        self.held.last().copied().unwrap_or_default()
    }

    fn held_on_average(&self) -> Duration {
        let count = u32::try_from(self.held.len()).unwrap();
        self.held.iter().sum::<Duration>() / count
    }
}

/// Sends `chunks` full chunks, each once the one before it was answered, as a Client does. The
/// round trip of the piece with each index is `round_trip` of it; no answer overtakes another.
fn send(
    pace: &mut FilePace,
    chunks: usize,
    bytes_per_second: f64,
    round_trip: impl Fn(usize) -> Duration,
) -> Sent {
    let crossing = Duration::from_secs_f64(FILE_PIECE_BYTES as f64 / bytes_per_second);
    let (mut now, mut link_free, mut last_answer) =
        (Duration::ZERO, Duration::ZERO, Duration::ZERO);
    let mut held = Vec::new();
    for _chunk in 0..chunks {
        let mut written = VecDeque::new();
        let (mut unwritten, mut unanswered) = (CHUNK_PIECES, CHUNK_PIECES);
        while unanswered > 0 {
            while unwritten > 0 && written.len() < pace.ahead() {
                link_free = link_free.max(now) + crossing;
                last_answer = last_answer.max(link_free + round_trip(held.len()));
                held.push(link_free - now);
                written.push_back((now, last_answer, pace.written(written.len())));
                unwritten -= 1;
            }
            let (wrote, answered, piece) = written.pop_front().unwrap();
            now = answered;
            pace.answered(piece, answered - wrote);
            unanswered -= 1;
        }
    }
    held.sort();
    Sent { took: now, held }
}

/// How long one full chunk keeps a link of this rate.
fn chunk(bytes_per_second: f64) -> Duration {
    Duration::from_secs_f64(MAXIMUM_FILE_STAGE_CHUNK_BYTES as f64 / bytes_per_second)
}

#[test]
fn a_slow_link_holds_input_back_by_a_fraction_of_a_chunk_and_stays_busy() {
    let rate = 200_000.0;
    for round_trip in [20, 100, 250].map(Duration::from_millis) {
        let sent = send(&mut FilePace::new(), 8, rate, |_| round_trip);
        assert!(
            sent.held_at_most() < chunk(rate) / 3,
            "{:?}",
            sent.held_at_most()
        );
        assert!(
            sent.held_on_average() < chunk(rate) / 8,
            "{:?}",
            sent.held_on_average()
        );
        let as_whole_chunks = (chunk(rate) + round_trip) * 8;
        assert!(sent.took < as_whole_chunks * 11 / 10, "{:?}", sent.took);
    }
}

#[test]
fn a_fast_link_to_a_distant_machine_carries_a_chunk_in_little_more_than_two_round_trips() {
    let rate = 20_000_000.0;
    let steady = Duration::from_millis(200);
    let sent = send(&mut FilePace::new(), 20, rate, |_| steady);
    assert!(sent.took < (chunk(rate) + steady) * 46, "{:?}", sent.took);
    // Round trips between 50 and 250 milliseconds, the longest in every run of a few pieces.
    let longest = Duration::from_millis(250);
    let sent = send(&mut FilePace::new(), 20, rate, |piece| {
        Duration::from_millis([250, 50, 90, 170, 130, 210][piece % 6])
    });
    assert!(sent.took < (chunk(rate) + longest) * 46, "{:?}", sent.took);
}

#[test]
fn a_link_that_got_slower_is_learned_within_two_chunks() {
    let round_trip = |_| Duration::from_millis(100);
    let mut pace = FilePace::new();
    let _ = send(&mut pace, 4, 20_000_000.0, round_trip);
    assert_eq!(pace.ahead(), MOST_AHEAD);
    let rate = 200_000.0;
    let _ = send(&mut pace, 2, rate, round_trip);
    let sent = send(&mut pace, 4, rate, round_trip);
    assert!(
        sent.held_at_most() < chunk(rate) / 3,
        "{:?}",
        sent.held_at_most()
    );
}
