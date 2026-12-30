//! The starts of Agents by other Agents, as `extensions` holds them under `starts`: each names the
//! started Agent's terminal and its starter's, by the Worker id and product Terminal ID their
//! Presentation bindings name, with the process each Agent ran as there. An adopting Server so still
//! knows which Agent waits for whose result. A `starts` member this build cannot use reads as none.

use super::{MAXIMUM_TERMINALS, identity};
use orchbee_agent_records::RunAnchor;
use serde::{Deserialize, Serialize};

/// The `extensions` member that holds the starts of Agents by other Agents.
pub(super) const STARTS: &str = "starts";

/// The start of the Agent in one terminal by the Agent in another.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedStart {
    pub(crate) started: RecordedRun,
    pub(crate) starter: RecordedRun,
}

/// An Agent as the process it runs as in one terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedRun {
    pub(crate) worker_id: String,
    pub(crate) terminal_id: String,
    pub(crate) run: RunAnchor,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredStart {
    started: StoredRun,
    starter: StoredRun,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct StoredRun {
    worker_id: String,
    terminal_id: String,
    pid: u32,
    creation_time: u64,
}

/// `starts` as the record holds them; none where there are none.
pub(super) fn store(starts: &[RecordedStart]) -> Option<serde_json::Value> {
    let stored: Vec<StoredStart> = starts.iter().map(StoredStart::from).collect();
    (!stored.is_empty())
        .then(|| serde_json::to_value(stored).ok())
        .flatten()
}

/// The starts `stored` names, or `None` when this build cannot use them: a shape it does not know,
/// more than the bound, or one it cannot read.
pub(super) fn admit(stored: serde_json::Value) -> Option<Vec<RecordedStart>> {
    let stored: Vec<StoredStart> = serde_json::from_value(stored).ok()?;
    if stored.len() > MAXIMUM_TERMINALS {
        return None;
    }
    stored.into_iter().map(StoredStart::admit).collect()
}

impl From<&RecordedStart> for StoredStart {
    fn from(start: &RecordedStart) -> Self {
        Self {
            started: StoredRun::from(&start.started),
            starter: StoredRun::from(&start.starter),
        }
    }
}

impl From<&RecordedRun> for StoredRun {
    fn from(run: &RecordedRun) -> Self {
        Self {
            worker_id: run.worker_id.clone(),
            terminal_id: run.terminal_id.clone(),
            pid: run.run.pid,
            creation_time: run.run.created,
        }
    }
}

impl StoredStart {
    fn admit(self) -> Option<RecordedStart> {
        Some(RecordedStart {
            started: self.started.admit()?,
            starter: self.starter.admit()?,
        })
    }
}

impl StoredRun {
    pub(super) fn admit(self) -> Option<RecordedRun> {
        identity(&self.worker_id)?;
        identity(&self.terminal_id)?;
        Some(RecordedRun {
            worker_id: self.worker_id,
            terminal_id: self.terminal_id,
            run: RunAnchor {
                pid: self.pid,
                created: self.creation_time,
            },
        })
    }
}
