//! The file engine: directory pages, with what ignore files ignore marked where asked, entries,
//! read transfers with encoding detection and decoding, encoding guesses, the encoders writes use,
//! the uploads and streams whose Puts bring an operation its data, the watches whose changes reach
//! `fs.subscribe`, and the machine's trash. Its callers pass paths that scope already admitted; it
//! decides nothing about which paths a Client may name, and it never logs a path, a name or file
//! content.

mod background;
mod detection;
mod encoding;
mod engine;
mod guessing;
mod ignored;
mod listing;
mod transfers;
mod trash;
mod watch;
mod wire;

pub(crate) use self::encoding::{Encoder, Target};
pub(crate) use self::trash::MachineTrash;
pub(crate) use engine::Engine;
pub(crate) use transfers::{Admission, Delivery, Streaming, Unopened};

#[cfg(test)]
pub(crate) mod tests;
