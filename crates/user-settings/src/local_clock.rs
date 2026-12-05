//! A local date and minute, as a computer's time zone gives an instant. The local runtime converts
//! instants to it and back; this module only names it.

/// A local date and minute.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct LocalClock {
    pub year: u16,
    pub month: u16,
    pub day: u16,
    pub hour: u16,
    pub minute: u16,
}
