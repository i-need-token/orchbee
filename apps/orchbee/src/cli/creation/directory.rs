//! Resolve a creation directory before the single canonical submission. A folder names a place on
//! one machine only: a new terminal follows a folder on its own machine only, and on another
//! machine than this computer `home` is the home folder that machine reports, while this
//! computer's current folder is refused.
use super::placement::{self, Parent};
use crate::{
    cli::{Failure, FailureKind, console_interrupt::SignalWatch, machines::home, query},
    invocation::{
        CreationCommand, CreationDirectory, ExpectedValue, MutationCommand, TabContext, Target,
        UsageContext, UsageReason,
    },
    local_client::LocalClient,
};
use orchbee_terminal_protocol::TerminalProcessInfo;
use orchbee_workbench_protocol::{
    ClientViewRecord, LaunchOptions, Snapshot, WorkbenchDirectoryPath, WorkbenchPlacement,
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

/// Where a new terminal runs, and what its directory may come from.
pub(in crate::cli) struct Place<'a> {
    /// The machine the new terminal runs on: the one its creation names, else its parent's.
    pub(in crate::cli) machine: WorkbenchPlacement,
    /// The Panel whose main terminal's folder a followed directory reads.
    pub(in crate::cli) source: Option<&'a Target>,
    /// The command whose `--cwd` a refusal names.
    pub(in crate::cli) command: &'static str,
    /// Whether the Session's `terminal.new_cwd` gave the directory rather than `--cwd`.
    pub(in crate::cli) configured: bool,
}

impl Place<'_> {
    /// The policy the new terminal applies for `directory`. A folder of this computer means
    /// nothing on another machine: there `--cwd current` is refused, and a `terminal.new_cwd` of
    /// `current` or a path follows instead, as an omitted `--cwd` does.
    fn policy(&self, directory: CreationDirectory) -> Result<CreationDirectory, Failure> {
        if self.machine.machine().is_none() {
            return Ok(directory);
        }
        match directory {
            CreationDirectory::Current | CreationDirectory::Explicit if self.configured => {
                Ok(CreationDirectory::Follow)
            }
            CreationDirectory::Current => Err(Failure {
                usage: Some(Box::new(UsageReason::InvalidValue {
                    context: UsageContext::Path(self.command),
                    option: "--cwd",
                    value: "current".to_owned(),
                    expected: ExpectedValue::MachineDirectoryPath,
                })),
                ..Failure::new(FailureKind::InvalidUsage)
            }),
            directory => Ok(directory),
        }
    }
}

/// Where a new terminal beside the Panel `panel` runs: the machine `named`, else the one it takes
/// from `parent` of that Panel; this computer when `snapshot` lacks the Panel, which the Server
/// then refuses.
pub(in crate::cli) fn machine(
    snapshot: &Snapshot,
    panel: &Target,
    parent: Parent<'_>,
    named: Option<&WorkbenchPlacement>,
) -> WorkbenchPlacement {
    named
        .cloned()
        .or_else(|| machines(snapshot, panel, parent).map(|machines| machines.new_terminal))
        .unwrap_or(WorkbenchPlacement::Local)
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
    let (machine, command_path) = match &*canonical {
        // A new Tab runs on its Workspace's machine unless it names one.
        MutationCommand::TabCreate {
            context: TabContext::Workspace(workspace),
            options,
            ..
        } => (
            options.machine.clone().unwrap_or_else(|| {
                snapshot
                    .navigation
                    .workspaces
                    .iter()
                    .find(|entry| entry.workspace_id.as_str() == workspace.text())
                    .map_or(WorkbenchPlacement::Local, |entry| {
                        snapshot
                            .navigation
                            .context_placement(&entry.terminal_context_id)
                    })
            }),
            "tab create",
        ),
        MutationCommand::PanelSplit {
            target, options, ..
        } => (
            machine(snapshot, target, Parent::Tab, options.machine.as_ref()),
            "panel split",
        ),
        _ => return Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut place = Place {
        machine,
        source: None,
        command: command_path,
        configured: command.directory_configured,
    };
    let panel = if matches!(
        place.policy(command.directory)?,
        CreationDirectory::Default | CreationDirectory::Follow
    ) {
        source(canonical, snapshot, origin.0, origin.1)?
    } else {
        None
    };
    place.source = panel.as_ref();
    let options = match canonical {
        MutationCommand::TabCreate { options, .. }
        | MutationCommand::PanelSplit { options, .. } => options,
        _ => return Err(Failure::new(FailureKind::InternalFailure)),
    };
    resolve_options(
        command.directory,
        options,
        snapshot,
        &place,
        client,
        deadline,
        signals,
    )
}

/// Resolve `directory` into `options` for a new terminal at `place`. A followed directory is read
/// from the main terminal of the Panel `place` names as its source when that terminal runs on the
/// new terminal's machine.
pub(in crate::cli) fn resolve_options(
    directory: CreationDirectory,
    options: &mut LaunchOptions,
    snapshot: &Snapshot,
    place: &Place<'_>,
    client: &mut LocalClient,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Resolution, Failure> {
    let directory = place.policy(directory)?;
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
        CreationDirectory::Workspace => {}
        CreationDirectory::Explicit => {
            result.source = "argument";
            result.path = options.cwd.clone();
        }
        CreationDirectory::Home => {
            result.source = policy;
            result.path = Some(match place.machine.machine() {
                Some(machine) => home::home(machine, deadline, signals)?,
                None => local(
                    std::env::var_os(HOME_VARIABLE)
                        .filter(|value| !value.is_empty())
                        .map(std::path::PathBuf::from),
                )?,
            });
        }
        CreationDirectory::Current => {
            result.source = policy;
            result.path = Some(local(std::env::current_dir().ok())?);
        }
        CreationDirectory::Default | CreationDirectory::Follow => {
            if let Some(panel) = place.source {
                follow(
                    &mut result,
                    panel,
                    place,
                    snapshot,
                    client,
                    deadline,
                    signals,
                )?;
            }
        }
    }
    options.cwd = result.path.clone();
    Ok(result)
}

/// Fills `result` with the folder of the main terminal of the Panel `panel` when that terminal runs
/// on the new terminal's machine. Elsewhere the new terminal starts where the Server places it.
fn follow(
    result: &mut Resolution,
    panel: &Target,
    place: &Place<'_>,
    snapshot: &Snapshot,
    client: &mut LocalClient,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(), Failure> {
    result.source_panel_id = Some(panel.text().to_owned());
    // A Panel with several terminals or none has no one folder to follow.
    let terminal = match query::primary_terminal(snapshot, panel) {
        Ok(terminal) => terminal,
        Err(error) if matches!(error.kind, FailureKind::NotFound | FailureKind::Ambiguous) => {
            return Ok(());
        }
        Err(error) => return Err(error),
    };
    if !follows(snapshot, panel, &place.machine) {
        return Ok(());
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
            Ok(())
        }
        Err(error) if error.kind == FailureKind::ServiceUnavailable => Ok(()),
        Err(error) => Err(error),
    }
}

/// Whether a new terminal on `machine` may follow the folder of the main terminal of the Panel
/// `panel`: whether that terminal runs there too.
pub(in crate::cli) fn follows(
    snapshot: &Snapshot,
    panel: &Target,
    machine: &WorkbenchPlacement,
) -> bool {
    machines(snapshot, panel, Parent::MainTerminal)
        .is_some_and(|machines| machines.main_terminal.as_ref() == Some(machine))
}

/// Where a new terminal that takes its machine from `parent` of the Panel `panel` runs, beside
/// where that Panel's main terminal runs.
fn machines(
    snapshot: &Snapshot,
    panel: &Target,
    parent: Parent<'_>,
) -> Option<placement::Machines> {
    super::targeting::panel(snapshot, panel)
        .ok()
        .and_then(|(panel, _, _)| placement::machines(snapshot, panel, parent))
}

fn unavailable() -> Failure {
    Failure::new(FailureKind::ServiceUnavailable)
}

/// The variable naming the user's home folder: `USERPROFILE` on Windows, `HOME` on macOS and Linux.
const HOME_VARIABLE: &str = if cfg!(windows) { "USERPROFILE" } else { "HOME" };

/// A folder of this computer, absolute in its own system's form.
fn local(path: Option<std::path::PathBuf>) -> Result<WorkbenchDirectoryPath, Failure> {
    path.as_deref()
        .and_then(Path::to_str)
        .filter(|value| Path::new(value).is_absolute())
        .and_then(|value| WorkbenchDirectoryPath::parse(value).ok())
        .ok_or_else(unavailable)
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
