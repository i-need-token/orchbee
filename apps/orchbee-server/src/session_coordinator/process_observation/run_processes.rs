//! The exact processes of one published run as a committed sample's rows give them: the run, the
//! processes descending from it, and the directories it and its terminal's root process are in. It
//! reads no file and decides no capture.

use orchbee_agent_observation_protocol::agent_arguments;
use orchbee_agent_records::RunAnchor;
use orchbee_terminal_protocol::{TerminalProcess, TerminalProcessInfo};

#[cfg(test)]
mod tests;

/// At most this many processes of one run are kept for a process source to look up.
const MAXIMUM_RUN_PROCESSES: usize = 32;

/// One published run's processes and directories as a committed sample's rows gave them.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RunProcesses {
    pub(crate) run: RunAnchor,
    pub(crate) processes: Vec<RunAnchor>,
    pub(crate) parent: Option<u32>,
    pub(crate) directory: Option<String>,
    /// That of the terminal's root process, mostly its shell.
    pub(crate) root_directory: Option<String>,
}

impl RunProcesses {
    /// The run's row and the rows descending from it through parents created no later than their
    /// children, so a reused parent id never adopts a process; none without the run's row.
    pub(crate) fn of(run: RunAnchor, sample: &TerminalProcessInfo) -> Option<Self> {
        let rows = &sample.processes;
        let row = rows
            .iter()
            .find(|row| row.pid == run.pid && row.creation_time == run.created)?;
        let processes = std::iter::once(run)
            .chain(
                rows.iter()
                    .filter(|row| row.pid != run.pid && descends(rows, run, row))
                    .map(|row| RunAnchor {
                        pid: row.pid,
                        created: row.creation_time,
                    }),
            )
            .take(MAXIMUM_RUN_PROCESSES)
            .collect();
        Some(Self {
            run,
            processes,
            parent: row.parent_pid,
            directory: itself(rows, row).current_directory.clone(),
            root_directory: (rows.iter().find(|row| row.pid == sample.root_pid))
                .and_then(|root| root.current_directory.clone()),
        })
    }
}

/// The row of the Agent itself, which `run` may only have launched: the last of those each started
/// by the one before as its only child with the same arguments. The launchers `uv` makes for
/// programs in Python leave their folder for the temporary one on Windows while they wait.
fn itself<'a>(rows: &'a [TerminalProcess], run: &'a TerminalProcess) -> &'a TerminalProcess {
    let given = |row: &TerminalProcess| {
        let arguments = row.arguments();
        agent_arguments(row.image.as_deref(), arguments.as_deref())
    };
    let Some(own) = given(run) else {
        return run;
    };
    let mut last = run;
    for _ in rows {
        let mut started = rows.iter().filter(|row| {
            row.parent_pid == Some(last.pid)
                && row.creation_time >= last.creation_time
                && given(row).as_ref() == Some(&own)
        });
        let (Some(only), None) = (started.next(), started.next()) else {
            break;
        };
        last = only;
    }
    last
}

/// Whether `row` descends from `run` through parents created no later than their children.
fn descends(rows: &[TerminalProcess], run: RunAnchor, row: &TerminalProcess) -> bool {
    let mut current = row;
    for _ in 0..rows.len() {
        let Some(parent) = current.parent_pid else {
            return false;
        };
        if parent == run.pid {
            return run.created <= current.creation_time;
        }
        match rows.iter().find(|row| row.pid == parent) {
            Some(row) if row.creation_time <= current.creation_time => current = row,
            _ => return false,
        }
    }
    false
}
