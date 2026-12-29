//! The clock, and short names that every process of the machine gives the same thing.

use std::time::SystemTime;

use orchbee_agent_records::system_milliseconds;
use sha2::{Digest, Sha256};

/// The time in Unix milliseconds.
pub(super) fn now() -> u64 {
    system_milliseconds(Ok(SystemTime::now())).unwrap_or(0)
}

/// A name of `bytes`.
pub(super) fn digest(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
