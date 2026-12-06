//! The native delivery of [`orchbee_tui::notifications`]: the claim that keeps one notification
//! per event, and the system notifications and sounds of each platform. It re-exports the
//! subscription the Client holds.

// module-layer: values

pub(crate) mod claim;
pub(crate) mod system;

pub(crate) use orchbee_tui::notifications::subscription;

#[cfg(test)]
mod tests;
