//! Reads one field out of a protocol buffer message, as an Agent's database holds them, without its
//! schema (<https://protobuf.dev/programming-guides/encoding/>).

/// The first field `number` of `message` that holds bytes: a text, a blob or a message of its own.
/// None where it has none, or is damaged before that.
pub(super) fn field(message: &[u8], number: u64) -> Option<&[u8]> {
    let (.., bytes) = fields(message).find(|(tag, ..)| *tag == number << 3 | 2)?;
    Some(bytes)
}

/// The first field `number` of `message` that holds a variable-length number; zero where it has none,
/// as a message leaves a zero out, or is damaged before that.
pub(super) fn integer(message: &[u8], number: u64) -> u64 {
    fields(message)
        .find(|(tag, ..)| *tag == number << 3)
        .map_or(0, |(_, integer, _)| integer)
}

/// The fields of `message` in their order up to where it ends or is damaged: the tag of each, and
/// its variable-length number or its bytes.
fn fields(mut message: &[u8]) -> impl Iterator<Item = (u64, u64, &[u8])> {
    std::iter::from_fn(move || {
        if message.is_empty() {
            return None;
        }
        let tag = varint(&mut message)?;
        let (integer, length) = match tag & 7 {
            0 => (varint(&mut message)?, 0),
            1 => (0, 8),
            2 => (0, usize::try_from(varint(&mut message)?).ok()?),
            5 => (0, 4),
            _ => return None,
        };
        let (bytes, rest) = message.split_at_checked(length)?;
        message = rest;
        Some((tag, integer, bytes))
    })
}

/// Takes a variable-length number off the front of `message`.
fn varint(message: &mut &[u8]) -> Option<u64> {
    let mut number = 0;
    for shift in (0..64).step_by(7) {
        let (byte, rest) = message.split_first()?;
        *message = rest;
        number |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(number);
        }
    }
    None
}
