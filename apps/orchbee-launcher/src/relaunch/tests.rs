//! The relaunch decision over exit statuses, whether the store counts a failure, relaunch history
//! and the start each outcome came from.
use super::{Next, Outcome, Start, Verdict, judge, next};
use std::time::{Duration, Instant};

/// Windows exit codes as `ExitStatus::code` reports them.
fn status(code: u32) -> Outcome {
    Outcome::Exited(code.cast_signed())
}

#[test]
fn a_failed_start_or_join_is_told_from_a_normal_exit_by_status() {
    for (outcome, verdict) in [
        (Outcome::NotStarted, Verdict::Failed),
        (status(76), Verdict::Failed),
        (status(101), Verdict::Failed),
        // Access violation, missing DLL, fail-fast abort, stack overflow.
        (status(0xC000_0005), Verdict::Failed),
        (status(0xC000_0135), Verdict::Failed),
        (status(0xC000_0409), Verdict::Failed),
        (status(0xC000_00FD), Verdict::Failed),
        (status(75), Verdict::Relaunch),
        // Every CLI exit code, a TUI startup failure included, and a console exit.
        (status(0), Verdict::Normal),
        (status(1), Verdict::Normal),
        (status(6), Verdict::Normal),
        (status(8), Verdict::Normal),
        (status(130), Verdict::Normal),
        (status(0xC000_013A), Verdict::Normal),
        (status(0x8000_0003), Verdict::Normal),
    ] {
        assert_eq!(judge(outcome), verdict, "{outcome:?}");
    }
}

#[test]
fn each_start_moves_on_by_its_verdict() {
    let now = Instant::now();
    // The third column: whether the store counts the Client's failure.
    for (start, outcome, counted, step) in [
        (Start::First, status(0), false, Next::End(0)),
        (Start::First, status(3), false, Next::End(3)),
        (
            Start::First,
            status(0xC000_013A),
            false,
            Next::End(0xC000_013A_u32.cast_signed()),
        ),
        (Start::First, status(75), false, Next::Relaunch),
        // A failed first start ends with the Client's status, counted or not; a failed join
        // reads as the startup failure the Client reports without the protocol.
        (Start::First, Outcome::NotStarted, true, Next::Unavailable),
        (Start::First, status(76), true, Next::End(1)),
        (Start::First, status(101), true, Next::End(101)),
        // The new Client of a relaunch that fails to start or to join returns to the one it
        // replaced while the store counts that failure; its normal ends and its own relaunch
        // request stand.
        (Start::Relaunch, Outcome::NotStarted, true, Next::Return),
        (Start::Relaunch, status(76), true, Next::Return),
        (Start::Relaunch, status(0xC000_0005), true, Next::Return),
        (Start::Relaunch, status(1), false, Next::End(1)),
        (Start::Relaunch, status(0), false, Next::End(0)),
        (Start::Relaunch, status(75), false, Next::Relaunch),
        // A failure the store no longer counts, as a relaunched TUI that a crash or a kill ends
        // after its Client window closed, ends as after a first start.
        (
            Start::Relaunch,
            Outcome::NotStarted,
            false,
            Next::Unavailable,
        ),
        (Start::Relaunch, status(76), false, Next::End(1)),
        (
            Start::Relaunch,
            status(0xC000_0005),
            false,
            Next::End(0xC000_0005_u32.cast_signed()),
        ),
        // A return falls back no further.
        (Start::Return, Outcome::NotStarted, true, Next::Unavailable),
        (Start::Return, status(76), true, Next::End(1)),
        (Start::Return, status(0), false, Next::End(0)),
        (Start::Return, status(75), false, Next::Relaunch),
    ] {
        assert_eq!(
            next(start, outcome, counted, &[], now),
            step,
            "{start:?} {outcome:?} {counted}"
        );
    }
}

#[test]
fn a_launcher_relaunches_at_most_three_times_in_ten_seconds() {
    let now = Instant::now() + Duration::from_secs(60);
    let ago = |seconds: f64| now - Duration::from_secs_f64(seconds);
    for (history, step) in [
        (vec![ago(9.9), ago(5.0)], Next::Relaunch),
        (vec![ago(9.9), ago(5.0), ago(0.1)], Next::End(1)),
        (vec![ago(10.0), ago(5.0), ago(0.1)], Next::Relaunch),
        (vec![ago(30.0), ago(20.0), ago(12.0)], Next::Relaunch),
    ] {
        for start in [Start::First, Start::Relaunch, Start::Return] {
            assert_eq!(
                next(start, status(75), false, &history, now),
                step,
                "{history:?}"
            );
        }
    }
}
