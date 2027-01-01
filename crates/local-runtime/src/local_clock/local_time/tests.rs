//! America/Los_Angeles in 2026: daylight time runs from 8 March 10:00 UTC to 1 November 09:00 UTC.
//! The expected instants are Unix milliseconds computed outside this crate.
use super::*;

const SPRING: u64 = 1_772_964_000_000;
const AUTUMN: u64 = 1_793_523_600_000;
const STANDARD: i32 = -28_800;
const DAYLIGHT: i32 = -25_200;

fn pacific(now: u64) -> LocalTime {
    LocalTime::read(now, |at| {
        let daylight = (SPRING..AUTUMN).contains(&at);
        let offset = if daylight { DAYLIGHT } else { STANDARD };
        wall_clock(i64::try_from(at / 1000).unwrap(), offset)
    })
    .unwrap()
}

fn clock(month: u16, day: u16, hour: u16, minute: u16) -> LocalClock {
    LocalClock {
        year: 2026,
        month,
        day,
        hour,
        minute,
    }
}

#[test]
fn a_local_time_after_a_daylight_saving_change_takes_the_offset_of_its_own_day() {
    // 30 October 12:00 UTC.
    let friday = pacific(1_793_361_600_000);
    assert_eq!(
        (friday.offset, friday.change),
        (DAYLIGHT, Some((AUTUMN, STANDARD)))
    );
    let at = |clock| friday.unix_milliseconds_at(clock);
    assert_eq!(at(clock(10, 31, 6, 9)), Some(1_793_452_140_000));
    assert_eq!(at(clock(11, 2, 6, 9)), Some(1_793_628_540_000));
    // Shown twice on 1 November, and too far ahead to know the zone.
    assert_eq!(at(clock(11, 1, 1, 30)), None);
    assert_eq!(at(clock(11, 20, 6, 9)), None);
    // An hour after the change, the hour before it still reads as it was shown.
    let sunday = pacific(AUTUMN + 60 * MINUTE_MS);
    let before = sunday.clock_at(AUTUMN - MINUTE_MS);
    assert_eq!(before, Some(clock(11, 1, 1, 59)));
    assert_eq!(sunday.clock_at(AUTUMN), Some(clock(11, 1, 1, 0)));
}

#[test]
fn a_minute_that_daylight_saving_time_skips_has_no_instant() {
    // 7 March 12:00 UTC.
    let saturday = pacific(1_772_884_800_000);
    assert_eq!(saturday.unix_milliseconds_at(clock(3, 8, 2, 30)), None);
    assert_eq!(
        saturday.unix_milliseconds_at(clock(3, 8, 3, 0)),
        Some(SPRING)
    );
}
