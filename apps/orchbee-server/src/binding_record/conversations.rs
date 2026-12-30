//! The runs in a conversation that a line of the Server's own opened, as `extensions` holds them
//! under `conversations`: each names a terminal and the process its Agent runs as there, as a start
//! does, and the SHA-256 digest of the conversation. The id itself stays in the checkpoint, whose
//! reference an adopting Server keeps for that process alone. A `conversations` member this build
//! cannot use reads as none.

use super::{MAXIMUM_TERMINALS, digest, starts::RecordedRun, starts::StoredRun};
use serde::{Deserialize, Serialize};

/// The `extensions` member that holds the runs in a conversation a line opened.
pub(super) const CONVERSATIONS: &str = "conversations";

/// A run and the digest of the conversation the line that started it opened.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedConversation {
    pub(crate) run: RecordedRun,
    pub(crate) conversation: [u8; 32],
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredConversation {
    run: StoredRun,
    /// The hexadecimal SHA-256 digest.
    conversation: String,
}

/// `conversations` as the record holds them; none where there are none.
pub(super) fn store(conversations: &[RecordedConversation]) -> Option<serde_json::Value> {
    let stored: Vec<StoredConversation> = conversations
        .iter()
        .map(|recorded| StoredConversation {
            run: StoredRun::from(&recorded.run),
            conversation: recorded
                .conversation
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect(),
        })
        .collect();
    (!stored.is_empty())
        .then(|| serde_json::to_value(stored).ok())
        .flatten()
}

/// The conversations `stored` names, or `None` when this build cannot use them: a shape it does not
/// know, more than the bound, or one it cannot read.
pub(super) fn admit(stored: serde_json::Value) -> Option<Vec<RecordedConversation>> {
    let stored: Vec<StoredConversation> = serde_json::from_value(stored).ok()?;
    if stored.len() > MAXIMUM_TERMINALS {
        return None;
    }
    stored
        .into_iter()
        .map(|stored| {
            Some(RecordedConversation {
                run: stored.run.admit()?,
                conversation: digest(&stored.conversation)?,
            })
        })
        .collect()
}
