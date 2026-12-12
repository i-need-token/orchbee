//! The kitty clipboard protocol (OSC 5522) as the outer terminal speaks it to this Client: the
//! packets of a read's reply and of a paste event, the read requests this Client sends, and the
//! strict base64 both directions carry. The reading conversation stays with
//! `terminal_clipboard`.

/// The selector of every packet, after the OSC introducer.
pub(crate) const SELECTOR: &[u8] = b"5522;";
/// A packet carries at most 4,096 data bytes, 5,464 in base64, beside short metadata.
pub(crate) const FRAME_LIMIT: usize = 16 * 1024;
/// The type a read names to learn which types the clipboard holds, and a listing's data carries.
pub const LISTING: &str = ".";
const ID_LIMIT: usize = 64;
const PASSWORD_LIMIT: usize = 512;
const TYPE_LIMIT: usize = 127;
const TYPE_COUNT_LIMIT: usize = 64;
/// The name a read sends with a paste event's one-time password, as the protocol asks.
const PASTE_EVENT_NAME: &str = "Paste event";
/// The name a read sends with this Client's own password; a terminal that asks the person shows
/// it.
const CLIENT_NAME: &str = "Orchbee";

/// One packet the terminal sent.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Reply {
    Packet(Packet),
    /// A packet this Client cannot use: malformed, over its bound, or not a read's. `id` is the
    /// request identity it carried, where that was readable.
    Unusable {
        id: Option<String>,
    },
}

/// One well-formed packet of a read's reply or of a paste event.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Packet {
    pub status: Status,
    /// The request identity the terminal echoes on every packet of a reply; a paste event's
    /// packets carry none.
    pub id: Option<String>,
    /// A paste event's one-time password, in the base64 a read sends back.
    pub password: Option<String>,
    /// The paste came from the primary selection rather than the clipboard.
    pub primary: bool,
    /// The type whose data a data packet carries; a listing's is [`LISTING`].
    pub mime: Option<String>,
    pub data: Vec<u8>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    /// The reply begins.
    Ok,
    /// One chunk of one type's data.
    Data,
    /// The reply ends.
    Done,
    /// The terminal refused the read, said it is busy, or has no such clipboard.
    Refused,
}

#[derive(Default)]
struct Fields {
    kind: Option<Vec<u8>>,
    status: Option<Status>,
    id: Option<String>,
    password: Option<String>,
    primary: Option<bool>,
    mime: Option<String>,
}

impl Reply {
    /// Parses one packet's text after the selector. `intact` is false when the frame held a byte
    /// outside its grammar or passed its bound; the packet is then unusable, though its identity
    /// still names the read it ends.
    pub(crate) fn parse(payload: &[u8], intact: bool) -> Self {
        let (metadata, data) = match payload.iter().position(|byte| *byte == b';') {
            Some(at) => (&payload[..at], &payload[at + 1..]),
            None => (payload, &payload[payload.len()..]),
        };
        let mut fields = Fields::default();
        let mut usable = intact;
        for field in metadata.split(|byte| *byte == b':') {
            let Some(at) = field.iter().position(|byte| *byte == b'=') else {
                usable = false;
                continue;
            };
            let (key, value) = (&field[..at], &field[at + 1..]);
            let fresh = match key {
                b"type" => fields.kind.replace(value.to_vec()).is_none(),
                b"status" => {
                    let status = parse_status(value);
                    usable &= status.is_some();
                    fields
                        .status
                        .replace(status.unwrap_or(Status::Refused))
                        .is_none()
                }
                b"id" => {
                    let id = valid_id(value);
                    usable &= id.is_some();
                    fields.id.replace(id.unwrap_or_default()).is_none()
                }
                b"pw" => {
                    let password = (value.len() <= PASSWORD_LIMIT && decode(value).is_some())
                        .then(|| String::from_utf8_lossy(value).into_owned());
                    usable &= password.is_some();
                    fields
                        .password
                        .replace(password.unwrap_or_default())
                        .is_none()
                }
                b"loc" => {
                    usable &= value == b"primary";
                    fields.primary.replace(true).is_none()
                }
                b"mime" => {
                    let mime = decode(value)
                        .and_then(|bytes| String::from_utf8(bytes).ok())
                        .filter(|mime| valid_type(mime.as_bytes()));
                    usable &= mime.is_some();
                    fields.mime.replace(mime.unwrap_or_default()).is_none()
                }
                // A name, or a key a later revision adds, changes nothing this Client reads.
                _ => true,
            };
            usable &= fresh;
        }
        let id = fields.id.filter(|id| !id.is_empty());
        let data = decode(data);
        let status = fields.status;
        let usable = usable
            && fields.kind.as_deref() == Some(b"read".as_slice())
            && data.is_some()
            && match status {
                Some(Status::Data) => fields.mime.is_some(),
                Some(Status::Ok | Status::Done | Status::Refused) => {
                    data.as_ref().is_some_and(Vec::is_empty)
                }
                None => false,
            };
        let (true, Some(status), Some(data)) = (usable, status, data) else {
            return Self::Unusable { id };
        };
        Self::Packet(Packet {
            status,
            id,
            password: fields.password,
            primary: fields.primary.unwrap_or(false),
            mime: fields.mime,
            data,
        })
    }
}

fn parse_status(value: &[u8]) -> Option<Status> {
    match value {
        b"OK" => Some(Status::Ok),
        b"DATA" => Some(Status::Data),
        b"DONE" => Some(Status::Done),
        [b'E', code @ ..] if !code.is_empty() && code.iter().all(u8::is_ascii_uppercase) => {
            Some(Status::Refused)
        }
        _ => None,
    }
}

/// An identity of only the characters the protocol lets a terminal echo.
fn valid_id(value: &[u8]) -> Option<String> {
    (!value.is_empty()
        && value.len() <= ID_LIMIT
        && value
            .iter()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'+' | b'.')))
    .then(|| String::from_utf8_lossy(value).into_owned())
}

fn valid_type(value: &[u8]) -> bool {
    !value.is_empty() && value.len() <= TYPE_LIMIT && value.iter().all(u8::is_ascii_graphic)
}

/// The types a listing's data names: separated by ASCII whitespace, each printable and bounded,
/// at most 64 of them.
pub fn listed_types(data: &[u8]) -> Vec<String> {
    data.split(u8::is_ascii_whitespace)
        .filter(|name| valid_type(name))
        .take(TYPE_COUNT_LIMIT)
        .map(|name| String::from_utf8_lossy(name).into_owned())
        .collect()
}

/// Text types in preference order.
const TEXT_TYPES: &[&str] = &[
    "text/plain;charset=utf-8",
    "text/plain",
    "UTF8_STRING",
    "STRING",
    "TEXT",
];
/// Image types in preference order.
pub(crate) const IMAGE_TYPES: &[&str] = &["image/png", "image/jpeg", "image/gif", "image/webp"];

/// The first type of `order` that `types` holds, compared without case.
pub(crate) fn preferred(order: &[&'static str], types: &[String]) -> Option<&'static str> {
    order
        .iter()
        .copied()
        .find(|wanted| types.iter().any(|held| held.eq_ignore_ascii_case(wanted)))
}

/// One paste the terminal announced: the types its clipboard holds and the one-time password
/// that reads them.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasteEvent {
    pub(crate) types: Vec<String>,
    /// The paste's one-time password, in the base64 the terminal sent.
    pub(crate) password: Option<String>,
    pub(crate) primary: bool,
}

impl PasteEvent {
    /// The type the paste's text reads as, the most precise first.
    pub fn text_type(&self) -> Option<&'static str> {
        preferred(TEXT_TYPES, &self.types)
    }

    /// The type the paste's image reads as.
    pub fn image_type(&self) -> Option<&'static str> {
        preferred(IMAGE_TYPES, &self.types)
    }
}

/// One image read from the terminal's clipboard, with the type it was read as.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Image {
    pub bytes: Vec<u8>,
    pub media_type: &'static str,
}

/// The permission a read carries.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Grant<'a> {
    /// No password: the terminal applies its own policy.
    None,
    /// A paste event's one-time password, in the base64 the terminal sent.
    PasteEvent(&'a str),
    /// This Client's own password for this run, in base64; a terminal may let the person allow
    /// every later read that carries it.
    Client(&'a str),
}

/// One read this Client asks the terminal for.
#[derive(Clone, Copy, Debug)]
pub struct ReadRequest<'a> {
    pub id: &'a str,
    /// The types to read, or [`LISTING`] alone.
    pub types: &'a [&'a str],
    pub grant: Grant<'a>,
    /// Read the primary selection, where the paste came from.
    pub primary: bool,
}

impl ReadRequest<'_> {
    /// The escape sequence that asks for this read.
    pub fn sequence(&self) -> String {
        let mut sequence = format!("\x1b]5522;type=read:id={}", self.id);
        if self.primary {
            sequence.push_str(":loc=primary");
        }
        let grant = match self.grant {
            Grant::None => None,
            Grant::PasteEvent(password) => Some((password, PASTE_EVENT_NAME)),
            Grant::Client(password) => Some((password, CLIENT_NAME)),
        };
        if let Some((password, name)) = grant {
            sequence.push_str(":pw=");
            sequence.push_str(password);
            sequence.push_str(":name=");
            sequence.push_str(&encode(name.as_bytes()));
        }
        sequence.push(';');
        sequence.push_str(&encode(self.types.join(" ").as_bytes()));
        sequence.push_str("\x1b\\");
        sequence
    }
}

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64 with padding.
pub fn encode(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let [first, second, third] = [0, 1, 2].map(|at| chunk.get(at).copied().unwrap_or(0));
        let group = (u32::from(first) << 16) | (u32::from(second) << 8) | u32::from(third);
        for (index, shift) in [18_u32, 12, 6, 0].into_iter().enumerate() {
            if index <= chunk.len() {
                let sextet = usize::try_from((group >> shift) & 0x3f).unwrap_or(0);
                text.push(char::from(ALPHABET[sextet]));
            } else {
                text.push('=');
            }
        }
    }
    text
}

const fn sextet(byte: u8) -> Option<u32> {
    match byte {
        b'A'..=b'Z' => Some((byte - b'A') as u32),
        b'a'..=b'z' => Some((byte - b'a') as u32 + 26),
        b'0'..=b'9' => Some((byte - b'0') as u32 + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

/// Strict standard base64, as the protocol requires: padded to a multiple of four, only the
/// standard alphabet, padding only at the end, and no stray bits in the last group.
pub fn decode(text: &[u8]) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(4) {
        return None;
    }
    let groups = text.len() / 4;
    let mut bytes = Vec::with_capacity(groups * 3);
    for (index, group) in text.chunks_exact(4).enumerate() {
        let padding = group.iter().rev().take_while(|byte| **byte == b'=').count();
        if padding > 2 || (padding > 0 && index + 1 != groups) {
            return None;
        }
        let mut value = 0_u32;
        for byte in &group[..4 - padding] {
            value = (value << 6) | sextet(*byte)?;
        }
        value <<= 6 * u32::try_from(padding).ok()?;
        let [_, first, second, third] = value.to_be_bytes();
        match padding {
            0 => bytes.extend_from_slice(&[first, second, third]),
            1 if third == 0 => bytes.extend_from_slice(&[first, second]),
            2 if second == 0 && third == 0 => bytes.push(first),
            _ => return None,
        }
    }
    Some(bytes)
}

#[cfg(test)]
mod tests;
