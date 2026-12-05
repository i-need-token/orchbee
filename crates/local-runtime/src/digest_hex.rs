//! The lowercase hexadecimal spelling of a digest, the form every recorded SHA-256 takes, and of
//! the identities a root records: its installation ID and each Session's ID, whose grammar User
//! Settings states with the remote node's name they make.

pub(crate) use orchbee_user_settings::node_name::is_identity;

pub(crate) fn lower_hex(digest: &[u8]) -> String {
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}
