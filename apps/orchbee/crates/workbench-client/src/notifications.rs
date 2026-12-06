//! The native delivery of [`orchbee_tui::notifications`]: the claim that keeps one notification
//! per event, and the system notifications and sounds of each platform.

// module-layer: values

pub(crate) mod claim;
pub(crate) mod system;

#[cfg(test)]
mod tests;
