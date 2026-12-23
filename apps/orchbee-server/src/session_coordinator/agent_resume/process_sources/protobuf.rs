//! Reads one field out of a protocol buffer message, as an Agent's database holds them, without its
//! schema (<https://protobuf.dev/programming-guides/encoding/>).

/// The first field `number` of `message` that holds bytes: a text, a blob or a message of its own.
/// None where it has none, or is damaged before that.
pub(super) fn field(mut message: &[u8], number: u64) -> Option<&[u8]> {
    while !message.is_empty() {
        let tag = varint(&mut message)?;
        let length = match tag & 7 {
            0 => {
                varint(&mut message)?;
                0
            }
            1 => 8,
            2 => usize::try_from(varint(&mut message)?).ok()?,
            5 => 4,
            _ => return None,
        };
        let (value, rest) = message.split_at_checked(length)?;
        if tag == number << 3 | 2 {
            return Some(value);
        }
        message = rest;
    }
    None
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
