//! The page writes its amounts and days as the GUI does, which takes them from `Intl`. The expected
//! texts here are what `Intl` writes.

use super::*;
use crate::usage_page::count::{Date, MINUTES_A_DAY, MINUTES_AN_HOUR, Span, minute_of};
use crate::usage_page::marks::{Mark, Says};

/// 14:02 on Wednesday, 23 December 2026.
const NOW: i64 = minute_of(2026, 12, 23) + 14 * MINUTES_AN_HOUR + 2;

#[test]
fn amounts_round_as_the_gui_rounds_them() {
    for (amount, english, chinese) in [
        (0.0, "0", "0"),
        (999.0, "999", "999"),
        (999.5, "1K", "1000"),
        (1_234.0, "1.23K", "1230"),
        (9_995.0, "10K", "1万"),
        (12_345.0, "12.3K", "1.23万"),
        (123_456.0, "123K", "12.3万"),
        (999_500.0, "1M", "100万"),
        (12_300_000.0, "12.3M", "1230万"),
        (99_950_000.0, "100M", "1亿"),
        (1_234_000_000.0, "1.23B", "12.3亿"),
        (12_340_000_000_000.0, "12.3T", "12.3万亿"),
        (1_000_000_000_000_000.0, "1000T", "1000万亿"),
    ] {
        for (locale, expected) in [(Locale::EnUs, english), (Locale::ZhCn, chinese)] {
            let written = locale.usage_amount(Metric::Tokens, amount, amount);
            assert_eq!(written, expected, "{amount}");
        }
    }
    // Amounts that stand together have cents only while the largest is small.
    for (amount, beside, expected) in [
        (0.0, 5.0, "$0.00"),
        (0.004, 5.0, "<$0.01"),
        (0.005, 5.0, "$0.01"),
        (1.005, 5.0, "$1.01"),
        (99.995, 99.995, "$100.00"),
        (1_234.5, 1.0, "$1,234.50"),
        (1_234.5, 1_234.5, "$1,235"),
        (0.4, 1_234.5, "<$1"),
        (0.0, 1_234.5, "$0"),
        (1_234_567.0, 1_234_567.0, "$1,234,567"),
    ] {
        let written = Locale::EnUs.usage_amount(Metric::Cost, amount, beside);
        assert_eq!(written, expected, "{amount} beside {beside}");
    }
    for (share, expected) in [
        (0.0, "0%"),
        (0.004, "<1%"),
        (0.005, "1%"),
        (0.025, "3%"),
        (0.5, "50%"),
        (0.999, "100%"),
        (12.34, "1,234%"),
    ] {
        assert_eq!(Locale::EnUs.usage_share(share), expected, "{share}");
    }
    for (share, expected) in [(0.0, "0.0%"), (0.98149, "98.1%"), (0.9995, "100.0%")] {
        let written = Locale::EnUs.usage_amount(Metric::CacheRate, share, share);
        assert_eq!(written, expected, "{share}");
    }
    for (amount, english, chinese) in [
        (0.1, "$0.1", "$0.1"),
        (500.0, "$500", "$500"),
        (5_000.0, "$5K", "$5000"),
        (500_000.0, "$500K", "$50万"),
        (100_000_000.0, "$100M", "$1亿"),
    ] {
        assert_eq!(Locale::EnUs.usage_tick(Metric::Cost, amount), english);
        assert_eq!(Locale::ZhCn.usage_tick(Metric::Cost, amount), chinese);
    }
}

/// Whole days are named, and of a part of one its hours. A day that goes on is a whole one, and the
/// year is there only where a person could take it for another.
#[test]
fn a_time_says_which_days_or_hours_it_is() {
    let days = |from: (i64, i64, i64), to: (i64, i64, i64)| Span {
        from: minute_of(from.0, from.1, from.2),
        to: minute_of(to.0, to.1, to.2) + MINUTES_A_DAY,
    };
    let hours = |day: i64, from: i64, to: i64| Span {
        from: minute_of(2026, 12, day) + from * MINUTES_AN_HOUR,
        to: minute_of(2026, 12, day) + to * MINUTES_AN_HOUR,
    };
    for (span, english, chinese) in [
        (hours(23, 0, 24), "Wed, Dec 23", "12月23日周三"),
        (
            days((2026, 12, 17), (2026, 12, 23)),
            "Dec 17 – 23",
            "12/17 – 12/23",
        ),
        (
            days((2026, 11, 24), (2026, 12, 23)),
            "Nov 24 – Dec 23",
            "11/24 – 12/23",
        ),
        (
            days((2025, 3, 2), (2026, 12, 23)),
            "Mar 2, 2025 – Dec 23, 2026",
            "2025/3/2 – 2026/12/23",
        ),
        (
            days((2025, 3, 2), (2025, 3, 9)),
            "Mar 2 – 9, 2025",
            "2025/3/2 – 2025/3/9",
        ),
        (
            days((2025, 12, 23), (2025, 12, 23)),
            "Tue, Dec 23, 2025",
            "2025年12月23日周二",
        ),
        (
            hours(23, 9, 12),
            "Dec 23, 09:00 – 12:00",
            "12/23 09:00 – 12:00",
        ),
        (
            hours(22, 21, 27),
            "Dec 22, 21:00 – Dec 23, 03:00",
            "12/22 21:00 – 12/23 03:00",
        ),
        (
            hours(22, 21, 24),
            "Dec 22, 21:00 – 24:00",
            "12/22 21:00 – 24:00",
        ),
    ] {
        assert_eq!(Locale::EnUs.usage_span(span, NOW), english);
        assert_eq!(Locale::ZhCn.usage_span(span, NOW), chinese);
    }
}

/// Every day of eight centuries has the date after the one before, and its minute is the way back.
#[test]
fn the_calendar_goes_from_day_to_day() {
    let mut before = Date::of(minute_of(1970, 1, 1));
    assert_eq!((before.year, before.month, before.day), (1970, 1, 1));
    for day in 1..300_000 {
        let minute = day * MINUTES_A_DAY;
        let date = Date::of(minute);
        let leap = date.year % 4 == 0 && (date.year % 100 != 0 || date.year % 400 == 0);
        let length = match before.month {
            2 => 28 + i64::from(leap),
            4 | 6 | 9 | 11 => 30,
            _ => 31,
        };
        let expected = if before.day < length {
            (before.year, before.month, before.day + 1)
        } else if before.month < 12 {
            (before.year, before.month + 1, 1)
        } else {
            (before.year + 1, 1, 1)
        };
        assert_eq!((date.year, date.month, date.day), expected);
        assert_eq!(date.weekday, (before.weekday + 1) % 7);
        assert_eq!(minute_of(date.year, date.month, date.day), minute);
        before = date;
    }
}

/// A mark says what is new at it, and an instant has its day only when that is not today.
#[test]
fn marks_and_instants_say_no_more_than_is_needed() {
    let minute = minute_of(2026, 12, 21) + 9 * MINUTES_AN_HOUR;
    for (says, english, chinese) in [
        (Says::Time, "09:00", "09:00"),
        (Says::Day, "Dec 21", "12月21日"),
        (Says::Month, "Dec", "12月"),
        (Says::Year, "2026", "2026年"),
    ] {
        let mark = Mark {
            point: 0,
            minute,
            says,
        };
        assert_eq!(Locale::EnUs.usage_mark(mark), english);
        assert_eq!(Locale::ZhCn.usage_mark(mark), chinese);
    }
    for (after, english, chinese) in [
        (12, "in 12m", "12 分钟后"),
        (120, "in 2h", "2 小时后"),
        (243, "in 4h 3m", "4 小时 3 分后"),
        // Wednesday a week later is another Wednesday.
        (MINUTES_A_DAY + 118, "Thu 16:00", "周四 16:00"),
        (7 * MINUTES_A_DAY, "Dec 30", "12月30日"),
    ] {
        assert_eq!(Locale::EnUs.usage_reset(NOW + after, NOW), english);
        assert_eq!(Locale::ZhCn.usage_reset(NOW + after, NOW), chinese);
    }
    for (ago, english, chinese) in [
        (15, "15m ago", "15 分钟前"),
        (297, "09:05", "09:05"),
        (2 * MINUTES_A_DAY, "Dec 21", "12月21日"),
    ] {
        assert_eq!(Locale::EnUs.usage_told(NOW - ago, NOW), english);
        assert_eq!(Locale::ZhCn.usage_told(NOW - ago, NOW), chinese);
    }
}
