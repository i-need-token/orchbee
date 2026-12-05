//! This build's product version.

// module-layer: values

/// This build's product version: every Client offer and refusal names it, About shows it, and the
/// Update control offers it only to move an older Session onto it.
pub const CLIENT_VERSION: &str = env!("CARGO_PKG_VERSION");
