//! The clocks Agents and process samples write times by, as Unix milliseconds.

/// A record or session written this long before the instant it must follow still counts: Agents
/// write some times in whole seconds.
const SLACK_MILLISECONDS: u64 = 1_000;

/// A sample row creation time, 100 ns units since 1601, as Unix milliseconds.
pub fn unix_milliseconds(created: u64) -> Option<u64> {
    const UNIX_EPOCH_FILETIME: u64 = 116_444_736_000_000_000;
    Some(created.checked_sub(UNIX_EPOCH_FILETIME)? / 10_000)
}

/// Whether a time an Agent wrote, in Unix milliseconds, is not before `instant`, give or take
/// [`SLACK_MILLISECONDS`].
pub(crate) fn since(written: u64, instant: u64) -> bool {
    written.saturating_add(SLACK_MILLISECONDS) >= instant
}

/// An RFC 3339 UTC or offset time with optional fractional seconds, as Unix milliseconds.
pub fn rfc3339_milliseconds(text: &str) -> Option<u64> {
    let bytes = text.as_bytes();
    let number = |range: std::ops::Range<usize>| -> Option<i64> {
        let digits = text.get(range)?;
        digits
            .bytes()
            .all(|byte| byte.is_ascii_digit())
            .then(|| digits.parse().ok())
            .flatten()
    };
    if bytes.len() < 20
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !matches!(bytes[10], b'T' | b't')
        || bytes[13] != b':'
        || bytes[16] != b':'
    {
        return None;
    }
    let (year, month, day) = (number(0..4)?, number(5..7)?, number(8..10)?);
    let (hour, minute, second) = (number(11..13)?, number(14..16)?, number(17..19)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 {
        return None;
    }
    let mut index = 19;
    let mut milliseconds = 0;
    if bytes.get(index) == Some(&b'.') {
        let digits = bytes[index + 1..]
            .iter()
            .take_while(|byte| byte.is_ascii_digit())
            .count();
        if digits == 0 {
            return None;
        }
        let fraction = text.get(index + 1..index + 1 + digits.min(3))?;
        milliseconds = fraction.parse::<i64>().ok()? * 10_i64.pow(3 - fraction.len() as u32);
        index += 1 + digits;
    }
    let offset = match text.get(index..)? {
        "Z" | "z" => 0,
        zone if zone.len() == 6 && matches!(zone.as_bytes()[0], b'+' | b'-') => {
            let minutes = number(index + 1..index + 3)? * 60 + number(index + 4..index + 6)?;
            if zone.as_bytes()[3] != b':' {
                return None;
            }
            if zone.starts_with('-') {
                -minutes
            } else {
                minutes
            }
        }
        _ => return None,
    };
    // Days since 1970-01-01 in the proleptic Gregorian calendar.
    let shifted = if month <= 2 { year - 1 } else { year };
    let era = shifted.div_euclid(400);
    let year_of_era = shifted - era * 400;
    let day_of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    let seconds = days * 86_400 + hour * 3_600 + minute * 60 + second - offset * 60;
    u64::try_from(seconds * 1_000 + milliseconds).ok()
}
