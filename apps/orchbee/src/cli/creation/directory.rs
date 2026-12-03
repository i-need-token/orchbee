//! Resolve a creation directory before the single canonical submission.
use super::placement::{self, Parent};
use crate::{
    cli::{Failure, FailureKind, console_interrupt::SignalWatch, query},
    invocation::{CreationCommand, CreationDirectory, MutationCommand, TabContext, Target},
    local_client::LocalClient,
};
use orchbee_terminal_protocol::TerminalProcessInfo;
use orchbee_workbench_protocol::{
    ClientViewRecord, Snapshot, WorkbenchDirectoryPath, WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::{path::Path, time::Instant};

pub(in crate::cli) struct Resolution {
    policy: &'static str,
    source: &'static str,
    path: Option<WorkbenchDirectoryPath>,
    source_panel_id: Option<String>,
}

impl Resolution {
    pub(in crate::cli) fn document(&self) -> Value {
        json!({"policy":self.policy,"source":self.source,"path":self.path,"sourcePanelId":self.source_panel_id})
    }
}

pub(super) fn resolve(
    command: &CreationCommand,
    canonical: &mut MutationCommand,
    snapshot: &Snapshot,
    origin: (Option<&Target>, Option<&ClientViewRecord>),
    client: &mut LocalClient,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Resolution, Failure> {
    if command.options.plugin_panel.is_some() && command.options.cwd.is_none() {
        return Ok(Resolution {
            policy: "plugin-root",
            source: "launch-default",
            path: None,
            source_panel_id: None,
        });
    }
    let panel = if matches!(
        command.directory,
        CreationDirectory::Default | CreationDirectory::Follow
    ) {
        source(canonical, snapshot, origin.0, origin.1)?
    } else {
        None
    };
    let (options, parent) = match canonical {
        MutationCommand::TabCreate { options, .. } => (options, Parent::Workspace),
        MutationCommand::PanelSplit { options, .. } => (options, Parent::Tab),
        _ => return Err(Failure::new(FailureKind::InternalFailure)),
    };
    resolve_options(
        command.directory,
        options,
        snapshot,
        panel.as_ref().map(|panel| (panel, parent)),
        client,
        deadline,
        signals,
    )
}

/// Resolve `directory` into `options`. A followed directory is read from the main terminal of the
/// Panel `panel` names, which the new terminal takes its machine from at that Panel's level when it
/// names none.
pub(in crate::cli) fn resolve_options(
    directory: CreationDirectory,
    options: &mut orchbee_workbench_protocol::LaunchOptions,
    snapshot: &Snapshot,
    panel: Option<(&Target, Parent<'_>)>,
    client: &mut LocalClient,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Resolution, Failure> {
    let policy = match directory {
        CreationDirectory::Explicit => "explicit",
        CreationDirectory::Default | CreationDirectory::Follow => "follow",
        CreationDirectory::Home => "home",
        CreationDirectory::Current => "current",
        CreationDirectory::Workspace => "workspace",
    };
    let mut result = Resolution {
        policy,
        source: "launch-default",
        path: None,
        source_panel_id: None,
    };
    match directory {
        CreationDirectory::Workspace => return Ok(result),
        CreationDirectory::Explicit => {
            result.source = "argument";
            result.path = options.cwd.clone();
        }
        CreationDirectory::Home | CreationDirectory::Current => {
            let path = if directory == CreationDirectory::Home {
                std::env::var_os(HOME_VARIABLE)
                    .filter(|value| !value.is_empty())
                    .map(std::path::PathBuf::from)
                    .ok_or_else(unavailable)?
            } else {
                std::env::current_dir().map_err(|_| unavailable())?
            };
            result.source = policy;
            result.path =
                Some(absolute(path.to_str().ok_or_else(unavailable)?).ok_or_else(unavailable)?);
        }
        CreationDirectory::Default | CreationDirectory::Follow => {
            let Some((panel, parent)) = panel else {
                return Ok(result);
            };
            result.source_panel_id = Some(panel.text().to_owned());
            let terminal = match query::primary_terminal(snapshot, panel) {
                Ok(terminal) => terminal,
                Err(error) if error.kind == FailureKind::NotFound => return Ok(result),
                Err(error) => return Err(error),
            };
            // A folder names a place on one machine only. A new terminal elsewhere starts where
            // the Server places it there.
            if !follows(snapshot, panel, parent, options.machine.as_ref()) {
                return Ok(result);
            }
            let sample = query::read_terminal_processes_cancellable(
                client,
                deadline,
                snapshot,
                &terminal,
                signals.poll_fd(),
            );
            // A wake is provisional inside transport. Only the signal owner consumes it.
            signals.check_before(deadline)?;
            match sample {
                Ok((_, sample)) => {
                    result.path = root_directory(&sample.info);
                    if result.path.is_some() {
                        result.source = "terminal-process";
                    }
                }
                Err(error) if error.kind == FailureKind::ServiceUnavailable => {}
                Err(error) => return Err(error),
            }
        }
    }
    options.cwd = result.path.clone();
    Ok(result)
}

/// Whether a new terminal that takes its machine from `parent` of the Panel `panel`, unless it
/// names `named`, runs on the machine that Panel's main terminal runs on.
fn follows(
    snapshot: &Snapshot,
    panel: &Target,
    parent: Parent<'_>,
    named: Option<&WorkbenchPlacement>,
) -> bool {
    super::targeting::panel(snapshot, panel)
        .ok()
        .and_then(|(panel, _, _)| placement::machines(snapshot, panel, parent))
        .is_some_and(|machines| named.unwrap_or(&machines.new_terminal) == &machines.main_terminal)
}

fn unavailable() -> Failure {
    Failure::new(FailureKind::ServiceUnavailable)
}

/// The variable naming the user's home folder: `USERPROFILE` on Windows, `HOME` on macOS and Linux.
const HOME_VARIABLE: &str = if cfg!(windows) { "USERPROFILE" } else { "HOME" };

fn absolute(value: &str) -> Option<WorkbenchDirectoryPath> {
    Path::new(value)
        .is_absolute()
        .then(|| WorkbenchDirectoryPath::parse(value).ok())
        .flatten()
}

/// The folder of the sample's root process. The source is sampled only when the new terminal runs
/// on its machine, so the folder is that machine's: absolute in either system's form, which this
/// computer's grammar may not read, and that machine's Worker validates it.
fn root_directory(info: &TerminalProcessInfo) -> Option<WorkbenchDirectoryPath> {
    info.processes
        .iter()
        .find(|row| row.pid == info.root_pid)
        .and_then(|row| row.current_directory.as_deref())
        .and_then(|path| WorkbenchDirectoryPath::parse(path).ok())
}

fn source(
    canonical: &MutationCommand,
    snapshot: &Snapshot,
    caller: Option<&Target>,
    selected: Option<&ClientViewRecord>,
) -> Result<Option<Target>, Failure> {
    match canonical {
        MutationCommand::PanelSplit { target, .. } => Ok(Some(target.clone())),
        MutationCommand::TabCreate { context, .. } => {
            let context_id = match context {
                TabContext::Workspace(workspace) => {
                    &snapshot
                        .navigation
                        .workspaces
                        .iter()
                        .find(|entry| entry.workspace_id.as_str() == workspace.text())
                        .ok_or_else(unavailable)?
                        .terminal_context_id
                }
            };
            let selected_panel = selected
                .and_then(|client| client.view.selection.as_ref())
                .filter(|view| &view.terminal_context_id == context_id)
                .and_then(|view| view.panel_id.as_ref())
                .map(|id| Target::Id(id.to_string()));
            let Some(panel) = caller.or(selected_panel.as_ref()) else {
                return Ok(None);
            };
            let (id, source_context, _) = super::targeting::panel(snapshot, panel)?;
            Ok((source_context == context_id).then(|| Target::Id(id.to_string())))
        }
        _ => Err(Failure::new(FailureKind::InternalFailure)),
    }
}

#[cfg(test)]
mod tests;
