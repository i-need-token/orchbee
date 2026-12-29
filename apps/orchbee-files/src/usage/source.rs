//! What a reading is of: one record, or one conversation of a record that holds many.

use orchbee_agent_records::usage::{Conversation, Record};

/// One record as a reader has it before it.
#[derive(Debug)]
pub(super) struct Source {
    /// Stays with the record when its Agent packs it.
    pub(super) name: String,
    pub(super) record: Record,
    /// The conversation of the record this stands for, when it holds many.
    pub(super) conversation: Option<Conversation>,
}

/// Stands in the name of one conversation of a record that holds many, behind the record's.
const WITHIN: char = '\0';

impl Source {
    pub(super) fn of(record: Record) -> Self {
        Self {
            name: record.name().to_string_lossy().into_owned(),
            record,
            conversation: None,
        }
    }

    /// What the record holds of `conversation`. A sub-agent's part is one of its own.
    pub(super) fn within(&self, conversation: Conversation) -> Self {
        let record = record_name(&self.name);
        let whose = if conversation.subagent { "sub" } else { "" };
        Self {
            name: format!("{record}{WITHIN}{}{WITHIN}{whose}", conversation.id),
            record: self.record.clone(),
            conversation: Some(conversation),
        }
    }
}

/// The name of the record that `name` stands for all or a part of.
pub(super) fn record_name(name: &str) -> &str {
    name.split(WITHIN).next().unwrap_or(name)
}
