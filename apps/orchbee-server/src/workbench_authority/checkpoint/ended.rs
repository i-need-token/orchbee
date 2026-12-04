//! The terminals that had ended when a checkpoint was saved. Each row names how its Presentation's
//! terminal ended and the kept output it showed, which that Presentation's directory row then
//! leaves out; a restore holds the Presentation unbound, running nothing, until a person reopens or
//! closes it. Only this computer's terminals are named. Observing an end belongs to the Session.
use super::directories::{OutputToken, StoredDirectory};
use super::{WorkbenchAuthority, WorkbenchCheckpointError as Error};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationTerminalEnd, Snapshot, TerminalPresentationId, WorkerId,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredEnd {
    presentation_id: TerminalPresentationId,
    end: StoredExit,
    /// The kept recent output the shell that reopens this Presentation shows above it; omitted
    /// when none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) output: Option<OutputToken>,
}

/// How a terminal ended, as the checkpoint keeps it. Its kinds without fields are written as empty
/// structs so that, read back, they refuse any field: serde admits extra fields beside the tag of a
/// field-less variant.
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
enum StoredExit {
    Exited { code: u32 },
    Signaled { signal: u32 },
    Unknown {},
    Failed {},
}

impl From<PresentationTerminalEnd> for StoredExit {
    fn from(end: PresentationTerminalEnd) -> Self {
        match end {
            PresentationTerminalEnd::Exited { code } => Self::Exited { code },
            PresentationTerminalEnd::Signaled { signal } => Self::Signaled { signal },
            PresentationTerminalEnd::Unknown => Self::Unknown {},
            PresentationTerminalEnd::Failed => Self::Failed {},
        }
    }
}

impl From<StoredExit> for PresentationTerminalEnd {
    fn from(end: StoredExit) -> Self {
        match end {
            StoredExit::Exited { code } => Self::Exited { code },
            StoredExit::Signaled { signal } => Self::Signaled { signal },
            StoredExit::Unknown {} => Self::Unknown,
            StoredExit::Failed {} => Self::Failed,
        }
    }
}

/// The rows a checkpoint of `authority` writes: each member bound to a terminal of `worker` that
/// `ends` names, and each one a restore holds because its terminal had ended before the restart.
/// Each row names the output its terminal showed, which `directories` then leaves out. `outputs =
/// None` means replay is off: no row names output.
pub(super) fn capture(
    authority: &WorkbenchAuthority,
    worker: &WorkerId,
    ends: &[(PresentationBinding, PresentationTerminalEnd)],
    outputs: Option<&[(PresentationBinding, u64)]>,
    directories: &mut [StoredDirectory],
) -> Vec<StoredEnd> {
    let mut rows = Vec::new();
    for (presentation_id, binding) in super::directories::members(authority.snapshot()) {
        let (end, output) = match &binding {
            Some(binding) => {
                let Some((_, end)) = ends
                    .iter()
                    .find(|(ended, _)| ended == binding && &ended.worker_id == worker)
                else {
                    continue;
                };
                (
                    *end,
                    outputs.and_then(|outputs| super::directories::captured(outputs, binding)),
                )
            }
            None => {
                let Some(end) = authority.restart_ends.get(&presentation_id) else {
                    continue;
                };
                let kept = authority.restart_outputs.get(&presentation_id);
                (*end, outputs.and(kept.copied().map(OutputToken)))
            }
        };
        if let Some(row) = directories
            .iter_mut()
            .find(|row| row.presentation_id == presentation_id)
        {
            row.output = None;
        }
        rows.push(StoredEnd {
            presentation_id,
            end: end.into(),
            output,
        });
    }
    rows
}

/// The ends `rows` keep for `snapshot`: each names a distinct member, and names no output beside
/// the one its directory row in `directories` names. Anything else refuses the whole document.
pub(super) fn admit(
    rows: &[StoredEnd],
    snapshot: &Snapshot,
    directories: &[StoredDirectory],
) -> Result<BTreeMap<TerminalPresentationId, PresentationTerminalEnd>, Error> {
    let members = super::directories::members(snapshot);
    let mut ends = BTreeMap::new();
    for row in rows {
        let doubled = row.output.is_some()
            && directories.iter().any(|directory| {
                directory.presentation_id == row.presentation_id && directory.output.is_some()
            });
        if doubled
            || !members.contains_key(&row.presentation_id)
            || ends
                .insert(row.presentation_id.clone(), row.end.into())
                .is_some()
        {
            return Err(Error::InvalidTerminalEnd);
        }
    }
    Ok(ends)
}

/// Each row's Presentation and the output token it names.
pub(super) fn outputs(rows: &[StoredEnd]) -> impl Iterator<Item = (&TerminalPresentationId, u64)> {
    rows.iter()
        .filter_map(|row| Some((&row.presentation_id, row.output?.0)))
}
