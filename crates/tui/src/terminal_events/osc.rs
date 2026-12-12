//! Pure framing of the OSC replies this Client asks the outer terminal for, and bounded tail
//! recovery, without host admission or fallback. Each reply kind keeps its own payload grammar:
//! dynamic colors in `appearance`, clipboard packets in `clipboard`.
use orchbee_client_exchange::time::Instant;
use std::time::Duration;

use super::appearance::{ColorReply, ColorTarget};
use super::clipboard;

/// The frame's limits while its selector names no reply yet, and for a color reply.
const COLOR: Bound = Bound {
    payload: 96,
    window: Duration::from_secs(1),
    drain_bytes: 98,
    drain_idle: Duration::from_millis(50),
    drain_window: Duration::from_secs(1),
};

/// A clipboard packet carries up to 4,096 data bytes, which a slow link may still split across
/// reads; a tail it leaves behind is base64 that must never become typed input.
const CLIPBOARD: Bound = Bound {
    payload: clipboard::FRAME_LIMIT,
    window: Duration::from_secs(5),
    drain_bytes: clipboard::FRAME_LIMIT + 2,
    drain_idle: Duration::from_millis(500),
    drain_window: Duration::from_secs(5),
};

#[derive(Clone, Copy, Debug)]
struct Bound {
    payload: usize,
    window: Duration,
    drain_bytes: usize,
    drain_idle: Duration,
    drain_window: Duration,
}

/// Which reply an OSC selector named.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OscTarget {
    Color(ColorTarget),
    Clipboard,
}

impl OscTarget {
    const fn bound(self) -> Bound {
        match self {
            Self::Color(_) => COLOR,
            Self::Clipboard => CLIPBOARD,
        }
    }
}

/// One complete OSC reply.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum OscReply {
    Color(ColorReply),
    Clipboard(Box<clipboard::Reply>),
}

/// A bounded OSC prefix and reply payload collected by either host input decoder.
#[derive(Debug)]
pub struct OscReplyFrame {
    selector: Vec<u8>,
    target: Option<OscTarget>,
    payload: Vec<u8>,
    byte_count: usize,
    malformed: bool,
    escape_pending: bool,
    started: Instant,
}

/// One parser transition; `NotReply` bytes follow the introducer and must be decoded normally.
#[derive(Debug, Eq, PartialEq)]
pub enum OscStep {
    Pending,
    NotReply(Vec<u8>),
    /// A color reply passed its bound; its tail drains. A clipboard packet past its bound keeps
    /// its frame to the terminator and completes as unusable instead.
    OverBound(ColorTarget),
    Complete(OscReply),
}

/// A payload-free, bounded resynchronizer for a targeted OSC reply tail.
#[derive(Debug)]
pub struct OscDrain {
    escape_pending: bool,
    bytes_left: usize,
    idle: Duration,
    idle_deadline: Instant,
    deadline: Instant,
}

/// One bounded drain transition; `Reprocess` leaves the current byte to ordinary input.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OscDrainStep {
    Pending,
    Finished,
    Reprocess,
}

impl OscDrain {
    fn new(now: Instant, escape_pending: bool, bound: Bound) -> Self {
        Self {
            escape_pending,
            bytes_left: bound.drain_bytes,
            idle: bound.drain_idle,
            idle_deadline: now + bound.drain_idle,
            deadline: now + bound.drain_window,
        }
    }

    /// Whether this bounded recovery window has ended.
    pub fn expired(&self, now: Instant) -> bool {
        now >= self.idle_deadline || now >= self.deadline
    }

    /// Consumes a possible tail terminator and returns fresh bytes for normal decoding.
    pub fn push(&mut self, byte: u8, now: Instant) -> OscDrainStep {
        if self.expired(now) {
            return OscDrainStep::Reprocess;
        }
        if self.bytes_left == 0 {
            return OscDrainStep::Reprocess;
        }
        if self.escape_pending && byte == b'\\' {
            self.bytes_left -= 1;
            return OscDrainStep::Finished;
        }
        if byte == 0x07 || byte == 0x9c {
            self.bytes_left -= 1;
            return OscDrainStep::Finished;
        }
        self.bytes_left -= 1;
        self.escape_pending = byte == 0x1b;
        self.idle_deadline = now + self.idle;
        if self.bytes_left == 0 && !self.escape_pending {
            OscDrainStep::Finished
        } else {
            OscDrainStep::Pending
        }
    }
}

/// Where the selector bytes seen so far stand.
enum Selection {
    Partial,
    Target(OscTarget),
    Other,
}

fn select(selector: &[u8]) -> Selection {
    for (prefix, target) in [
        (b"10;".as_slice(), OscTarget::Color(ColorTarget::Foreground)),
        (b"11;", OscTarget::Color(ColorTarget::Background)),
        (b"12;", OscTarget::Color(ColorTarget::Cursor)),
        (clipboard::SELECTOR, OscTarget::Clipboard),
    ] {
        if prefix.starts_with(selector) {
            return if selector == prefix {
                Selection::Target(target)
            } else {
                Selection::Partial
            };
        }
    }
    if selector == b"4" || selector == b"4;" {
        return Selection::Partial;
    }
    if let Some(index_bytes) = selector.strip_prefix(b"4;") {
        let complete = index_bytes.ends_with(b";");
        let digits = if complete {
            &index_bytes[..index_bytes.len() - 1]
        } else {
            index_bytes
        };
        if digits.len() <= 2 && !digits.is_empty() && digits.iter().all(u8::is_ascii_digit) {
            let index = digits
                .iter()
                .fold(0_u16, |value, byte| value * 10 + u16::from(byte - b'0'));
            if let Ok(index) = u8::try_from(index)
                && index < 16
            {
                return if complete {
                    Selection::Target(OscTarget::Color(ColorTarget::Palette(index)))
                } else {
                    Selection::Partial
                };
            }
        }
    }
    Selection::Other
}

impl OscReplyFrame {
    /// Starts one input string. Until its selector names a reply it has the color bound's
    /// one-second absolute framing deadline; a clipboard packet then has its own longer one.
    pub fn new(now: Instant) -> Self {
        Self {
            selector: Vec::with_capacity(5),
            target: None,
            payload: Vec::with_capacity(24),
            byte_count: 0,
            malformed: false,
            escape_pending: false,
            started: now,
        }
    }

    /// Whether the exact OSC selector has identified a reply this Client asks for.
    pub const fn target(&self) -> Option<OscTarget> {
        self.target
    }

    fn bound(&self) -> Bound {
        self.target.map_or(COLOR, OscTarget::bound)
    }

    /// Transfers the targeted frame's terminator prefix into bounded recovery.
    pub fn drain(&self, now: Instant) -> OscDrain {
        OscDrain::new(now, self.escape_pending, self.bound())
    }

    /// Advances one OSC byte; replies are capped before payload retention.
    pub fn push(&mut self, byte: u8) -> OscStep {
        let Some(target) = self.target else {
            self.selector.push(byte);
            return match select(&self.selector) {
                Selection::Partial => OscStep::Pending,
                Selection::Target(target) => {
                    self.target = Some(target);
                    OscStep::Pending
                }
                Selection::Other => OscStep::NotReply(std::mem::take(&mut self.selector)),
            };
        };

        if byte == 0x07 || byte == 0x9c {
            return self.finish();
        }
        if self.escape_pending {
            self.escape_pending = false;
            if byte == b'\\' {
                return self.finish();
            }
            self.malformed = true;
        }
        if byte == 0x1b {
            self.escape_pending = true;
            return OscStep::Pending;
        }
        self.byte_count += 1;
        if self.byte_count > target.bound().payload {
            match target {
                OscTarget::Color(target) => return OscStep::OverBound(target),
                OscTarget::Clipboard => self.malformed = true,
            }
        } else {
            self.payload.push(byte);
        }
        if !byte.is_ascii_graphic() {
            self.malformed = true;
        }
        OscStep::Pending
    }

    /// Expires incomplete targeted strings while preserving an input-drain owner.
    pub fn expired(&self, now: Instant) -> bool {
        now >= self.started + self.bound().window
    }

    /// Finishes a target reply; malformed, over-bound and unsupported payloads stay unusable.
    pub(crate) fn finish(&self) -> OscStep {
        match self.target {
            None => OscStep::NotReply(self.selector.clone()),
            Some(OscTarget::Color(target)) => {
                let rgb = (!self.malformed)
                    .then(|| super::appearance::parse_rgb(&self.payload))
                    .flatten();
                OscStep::Complete(OscReply::Color(ColorReply { target, rgb }))
            }
            Some(OscTarget::Clipboard) => OscStep::Complete(OscReply::Clipboard(Box::new(
                clipboard::Reply::parse(&self.payload, !self.malformed),
            ))),
        }
    }

    /// Bytes buffered before the selector was recognized as a reply.
    pub fn selector_bytes(&self) -> &[u8] {
        &self.selector
    }
}

#[cfg(test)]
mod tests;
