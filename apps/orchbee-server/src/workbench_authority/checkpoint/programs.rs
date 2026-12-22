//! What a restart starts for each terminal created with a program of its own: that program again
//! with the same arguments, or nothing for one that ran a command, which no restart runs again. Such
//! a row leaves out what the command was. A terminal created without a program has no row and starts
//! the default one. Whether a program is started again belongs to the Session.
use super::{TerminalFacts, WorkbenchAuthority, WorkbenchCheckpointError as Error};
use orchbee_workbench_protocol::{LaunchSelection, Snapshot, TerminalPresentationId};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// What a restart starts in place of a terminal created with a program of its own.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RestartProgram {
    /// The same program with the same arguments.
    Same(LaunchSelection),
    /// Nothing: the terminal ran a command.
    Nothing,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredProgram {
    presentation_id: TerminalPresentationId,
    /// The program a restart starts again; omitted when it starts nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    launch: Option<LaunchSelection>,
}

/// The rows a checkpoint of `authority` writes: each member bound to a terminal `terminals` names a
/// program for, and each unbound one a restore named one for, until a terminal starts in it or its
/// end holds it.
pub(super) fn capture(
    authority: &WorkbenchAuthority,
    terminals: &TerminalFacts,
) -> Vec<StoredProgram> {
    super::directories::members(authority.snapshot())
        .into_iter()
        .filter_map(|(presentation_id, binding)| {
            let program = match &binding {
                Some(binding) => terminals.program(binding),
                None => authority.restart_programs.get(&presentation_id),
            }?;
            Some(StoredProgram {
                launch: match program {
                    RestartProgram::Same(launch) => Some(launch.clone()),
                    RestartProgram::Nothing => None,
                },
                presentation_id,
            })
        })
        .collect()
}

/// What `rows` keep for `snapshot`: each names a distinct member. Anything else refuses the whole
/// document.
pub(super) fn admit(
    rows: &[StoredProgram],
    snapshot: &Snapshot,
) -> Result<BTreeMap<TerminalPresentationId, RestartProgram>, Error> {
    let members = super::directories::members(snapshot);
    let mut programs = BTreeMap::new();
    for row in rows {
        let program = match &row.launch {
            Some(launch) => RestartProgram::Same(launch.clone()),
            None => RestartProgram::Nothing,
        };
        if !members.contains_key(&row.presentation_id)
            || programs
                .insert(row.presentation_id.clone(), program)
                .is_some()
        {
            return Err(Error::InvalidTerminalProgram);
        }
    }
    Ok(programs)
}
