//! What coding Agents keep on their own machine of the conversations they hold: which conversation
//! a run has open, the record it writes, the last answer in that record and the one it writes now,
//! the earlier conversations of a folder, what a run's own files say of it, and what every answer
//! used. Everything here reads and nothing writes. Every read is bounded and every parse strict:
//! what is missing, unreadable, oversized, malformed or ambiguous names nothing, never an error.
//! Nothing a record says is kept past the call that read it, or logged.

mod answer;
mod antigravity;
mod claude;
mod codex;
mod conversations;
mod files;
mod followed;
mod locks;
mod questions;
mod reader;
mod records;
mod run;
mod sessions;
mod sqlite;
mod sqlite_table;
mod times;
mod titles;
pub mod usage;
mod version;

pub use answer::{LastAnswer, last_answer};
pub use antigravity::{
    run_files::{Compaction, RunFiles},
    written::WrittenAnswer,
};
pub use conversations::SideExchange;
pub use files::{same_directory, system_milliseconds};
pub use questions::{Answer, Ask, MAXIMUM_ANSWER_BYTES, Question};
pub use reader::Reader;
pub use records::{Location, OpenConversation, antigravity_open, comes_back};
pub(crate) use records::{antigravity_opened, antigravity_taken, locate, locate_known};
pub use run::{Agent, Found, Run, RunAnchor, RunProbe};
pub(crate) use run::{Unnamed, is_conversation_id};
pub use sessions::{Entered, HeldSession, Known, Seen, SessionSource, opens, qoder_program};
pub use times::{rfc3339_milliseconds, unix_milliseconds};
pub use titles::Titled;
pub use version::Version;
