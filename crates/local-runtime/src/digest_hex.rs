//! The lowercase hexadecimal spelling of a digest, the form every recorded SHA-256 takes, and of
//! the identities a root records: its installation ID and each Session's ID.

pub(crate) fn lower_hex(digest: &[u8]) -> String {
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Whether `text` is a recorded identity: 32 lowercase hexadecimal digits.
pub(crate) fn is_identity(text: &str) -> bool {
    text.len() == 32
        && text
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}
