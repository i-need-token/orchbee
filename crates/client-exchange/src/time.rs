//! The monotonic instant that the Client's deadlines are measured in, shared by every crate the
//! browser builds. A native target reads std's clock, so the instant is std's own; the browser has
//! no clock that std can read, so there the instant is one the host places on its own clock.

#[cfg(all(target_family = "wasm", target_os = "unknown"))]
mod browser;

#[cfg(all(target_family = "wasm", target_os = "unknown"))]
pub use browser::Instant;
#[cfg(not(all(target_family = "wasm", target_os = "unknown")))]
pub use std::time::Instant;
