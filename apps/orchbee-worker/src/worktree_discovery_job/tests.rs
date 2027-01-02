mod scratch;
mod source;
#[cfg(not(windows))]
mod unix;
#[cfg(windows)]
mod windows;

pub(super) use scratch::Scratch;
