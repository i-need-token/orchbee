//! Exact, one-effect link activation shared by the native TUI and CLI adapters.
//!
//! `terminal_content` supplies exact painted provenance and bounded reads. This
//! link owner adds cell resolution, ordered plugin/browser routing, and the
//! native activation lane outside either presentation surface. Callers
//! contribute only admission and cancellation adapters; no terminal-control
//! capability enters here.

// module-layer: workflow

mod browser;
pub(crate) mod context;
pub(crate) mod driver;
pub(crate) mod lane;
pub(crate) mod plugin;
mod reader;

pub(crate) use crate::terminal_content::ContentSource as PaintedLinkSource;
#[cfg(test)]
pub(crate) use crate::terminal_content::PaintedRows;
pub use crate::terminal_content::{Guard, SnapshotMember};
pub(crate) use driver::{Admission, Driver, Notice};
pub use plugin::{Activation, Error};
pub(crate) use reader::ReadAttachment;
