//! The single joined native adapter behind the clipboard effect port; platform-specific ownership
//! stays outside copy state.

// module-layer: workflow

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub(super) use windows::Writer;

#[cfg(not(windows))]
mod unix;
#[cfg(not(windows))]
pub(super) use unix::Writer;
