//! Painted terminal provenance that read-only users share. The Workbench Client's
//! `terminal_content` reads exact terminal content from an independent viewer and re-exports it.

// module-layer: workflow

pub mod source;

pub use source::SnapshotMember;
pub(crate) use source::{ContentSource, PaintedRows, TerminalScreen};
