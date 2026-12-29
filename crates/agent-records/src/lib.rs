//! What coding Agents keep on their own machine of the conversations they hold: which conversation
//! a run has open, the record it writes, the last answer in that record, and what every answer
//! used. Everything here reads and nothing writes. Every read is bounded and every parse strict:
//! what is missing, unreadable, oversized, malformed or ambiguous names nothing, never an error.
//! Nothing a record says is kept past the call that read it, or logged.

mod answer;
pub mod antigravity;
pub mod claude;
pub mod codex;
mod files;
mod locks;
mod run;
mod sqlite;
mod times;
pub mod usage;

pub use answer::{LastAnswer, last_answer};
pub use files::{
    holds_open, leading_lines, listed, modified, same_directory, system_milliseconds, text,
};
pub use run::{Agent, Run, RunAnchor, Unnamed, is_conversation_id};
pub use times::{rfc3339_milliseconds, since, unix_milliseconds};
