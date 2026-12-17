//! The UI-thread owner of link activation. The Workbench Client's `terminal_link_activation`
//! resolves and routes each admitted link and re-exports it.

// module-layer: workflow

pub mod driver;
pub mod opening;

pub(crate) use crate::terminal_content::ContentSource as PaintedLinkSource;
#[cfg(test)]
pub(crate) use crate::terminal_content::{PaintedRows, SnapshotMember};
pub(crate) use driver::{Admission, Driver, Notice, WebRoute};
