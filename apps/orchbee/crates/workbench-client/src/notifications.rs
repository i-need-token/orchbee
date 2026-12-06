//! Notification delivery around the Client-local card state in `client_view::notifications`: the
//! card painter in `paint`, the Client Connection transport in `subscription`, platform effects in
//! `system`, and in `claim` the claim that lets one Client of this computer raise each Agent state.
//! The inherited terminal's notification sequence is `terminal_notification`'s.

// module-layer: values

pub(crate) mod claim;
pub(crate) mod paint;
pub(crate) mod subscription;
pub(crate) mod system;

#[cfg(test)]
mod tests;
