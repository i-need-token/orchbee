//! The answer an Antigravity conversation's model writes now. agy puts a step into the transcript
//! once it is whole, but writes one down in the conversation's database, `conversations/<id>.db`, as
//! it grows, with every piece its model sends: the last row of the table `steps`, whose status says
//! that it is being generated, and whose payload is a protocol buffer message that holds the text so
//! far. What agy's builds may lay out otherwise reads as no answer.

use super::protobuf;
use crate::{
    run::identity,
    sqlite_table::{self, Log, Value},
};
use orchbee_workbench_protocol::MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES;
use serde::{Deserialize, Serialize};
use std::{io, path::Path};

#[cfg(test)]
mod tests;

/// The type of a step that holds what the model answered.
const ANSWER: i64 = 15;
/// The status of a step whose model still writes it.
const GENERATING: i64 = 8;
/// Where a row of the table `steps` holds its type, its status and its payload.
const TYPE_COLUMN: usize = 1;
const STATUS_COLUMN: usize = 2;
const PAYLOAD_COLUMN: usize = 9;
/// The field of a payload that holds the model's answer, and the one of that which holds its text.
const RESPONSE_FIELD: u64 = 20;
const TEXT_FIELD: u64 = 1;

/// An answer that is being written, as far as it has come.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WrittenAnswer {
    /// Its step, as the conversation's transcript counts them.
    pub step: u32,
    /// Its Markdown so far, up to the bound an answer has on its way to a Client.
    pub text: String,
}

/// Reads the answers of one conversation while they are written, and each time only what its
/// database's write-ahead log holds since.
#[derive(Debug, Default)]
pub(crate) struct AnswerReader {
    conversation: String,
    log: Log,
}

impl AnswerReader {
    /// The answer the conversation `id` writes now, in the files of the home folder `home`; none
    /// while it writes none, as where its model thinks or a command runs.
    ///
    /// # Errors
    ///
    /// Any error reading the conversation's database, or one it reads as damaged.
    pub(crate) fn read(&mut self, home: &Path, id: &str) -> io::Result<Option<WrittenAnswer>> {
        if self.conversation != id {
            *self = Self {
                conversation: id.to_owned(),
                log: Log::default(),
            };
        }
        if !identity(id) {
            return Ok(None);
        }
        let database = home
            .join(".gemini")
            .join("antigravity-cli")
            .join("conversations")
            .join(format!("{id}.db"));
        let last = sqlite_table::last_row(&database, "steps", &mut self.log)?;
        Ok(last.and_then(|(step, row)| written(step, &row)))
    }
}

/// The answer the row `row` of the step `step` holds, while its model writes it.
fn written(step: i64, row: &[Value]) -> Option<WrittenAnswer> {
    let is = |column, value| row.get(column) == Some(&Value::Integer(value));
    let Some(Value::Bytes(payload)) = row.get(PAYLOAD_COLUMN) else {
        return None;
    };
    if !is(TYPE_COLUMN, ANSWER) || !is(STATUS_COLUMN, GENERATING) {
        return None;
    }
    let response = protobuf::field(payload, RESPONSE_FIELD)?;
    let written = std::str::from_utf8(protobuf::field(response, TEXT_FIELD)?).ok()?;
    let mut text: String = written
        .chars()
        .filter(|c| matches!(c, '\n' | '\t') || !c.is_control())
        .collect();
    text.truncate(text.floor_char_boundary(MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES));
    (!text.trim().is_empty()).then_some(WrittenAnswer {
        step: u32::try_from(step).ok()?,
        text,
    })
}
