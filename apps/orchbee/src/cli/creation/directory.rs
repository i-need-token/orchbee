//! Resolve a creation directory before the single canonical submission. A folder names a place on
//! one machine only: a new terminal follows a folder on its own machine only, and on another
//! machine than the one the command runs on `home` and a `~` path start from the home folder that
//! machine reports, while the command's current folder and a path from it are refused.
use super::placement::{self, Parent};
use crate::{
    cli::{
        Failure, FailureKind, caller_context, console_interrupt::SignalWatch, machines, query,
        results, stage_details,
    },
    invocation::{
        CreationCommand, CreationDirectory, ExpectedValue, MutationCommand, Target, UsageContext,
        UsageReason, user_path,
    },
    local_client::LocalClient,
};
use orchbee_local_runtime::UserPathError;
use orchbee_terminal_protocol::TerminalProcessInfo;
use orchbee_workbench_protocol::{
    ClientViewRecord, LaunchOptions, Snapshot, WorkbenchDirectoryPath, WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::{path::Path, time::Instant};

#[derive(Clone)]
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
    /// The machine the command runs on, where its current folder and its home are.
    pub(in crate::cli) here: WorkbenchPlacement,
    /// The path `--cwd` gave from a home folder or the command's own, for `Home` and `Current`.
    pub(in crate::cli) folder: Option<&'a str>,
    /// The Panel whose main terminal's folder a followed directory reads.
    pub(in crate::cli) source: Option<&'a Target>,
    /// What an earlier attempt of the same creation resolved. A followed folder read then is kept:
    /// a Worker busy with creations started together may leave a second reading unanswered.
    pub(in crate::cli) earlier: Option<&'a Resolution>,
    /// The command whose `--cwd` a refusal names.
    pub(in crate::cli) command: &'static str,
    /// Whether the Session's `terminal.new_cwd` gave the directory rather than `--cwd`.
    pub(in crate::cli) configured: bool,
}

impl Place<'_> {
    /// The policy the new terminal applies for `directory`. The command's current folder means
    /// nothing on another machine: there `--cwd current` is refused. A `terminal.new_cwd` names a
    /// folder of the Session's computer, so elsewhere that of a path, and that of `current` where
    /// the command does not run, follow instead, as an omitted `--cwd` does.
    fn policy(&self, directory: CreationDirectory) -> Result<CreationDirectory, Failure> {
        match directory {
            CreationDirectory::Current if self.machine == self.here => Ok(directory),
            CreationDirectory::Explicit if self.machine.machine().is_none() => Ok(directory),
            CreationDirectory::Current | CreationDirectory::Explicit if self.configured => {
                Ok(CreationDirectory::Follow)
            }
            CreationDirectory::Current => Err(self.refused(self.folder.unwrap_or("current"))),
            directory => Ok(directory),
        }
    }

    /// `--cwd` gave `value`, which names no folder on the new terminal's machine.
    fn refused(&self, value: &str) -> Failure {
        Failure {
            usage: Some(Box::new(UsageReason::InvalidValue {
                context: UsageContext::Path(self.command),
                option: "--cwd",
                value: value.to_owned(),
                expected: ExpectedValue::MachineDirectoryPath,
            })),
            ..Failure::new(FailureKind::InvalidUsage)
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
    origin: (
        Option<&Target>,
        Option<&ClientViewRecord>,
        Option<&Resolution>,
    ),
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
            context, options, ..
        } => (
            options.machine.clone().unwrap_or_else(|| {
                results::tab_area(snapshot, context).map_or(WorkbenchPlacement::Local, |area| {
                    snapshot
                        .navigation
                        .context_placement(&area.terminal_context_id)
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
        here: caller_context::machine(snapshot),
        folder: command.folder.as_deref(),
        source: None,
        earlier: origin.2,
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
        _ if place.folder.is_some() => "explicit",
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
            if let Some(path) = &options.cwd
                && foreign(path, &place.machine, &place.here, deadline, signals)?
            {
                return Err(place.refused(path.as_str()));
            }
            result.source = "argument";
            result.path = options.cwd.clone();
        }
        CreationDirectory::Home => {
            let home = home(&place.machine, &place.here, deadline, signals)?;
            result.source = place.folder.map_or(policy, |_| "argument");
            result.path = Some(match place.folder {
                Some(folder) => {
                    machines::home::under(&home, folder).ok_or_else(|| place.refused(folder))?
                }
                None => home,
            });
        }
        CreationDirectory::Current => {
            let folder = place.folder.unwrap_or(".");
            result.source = place.folder.map_or(policy, |_| "argument");
            result.path = Some(
                user_path::resolve(
                    folder,
                    user_path::HOST_GRAMMAR,
                    |_| None,
                    std::env::current_dir,
                )
                .map_err(|error| match error {
                    UserPathError::Input => place.refused(folder),
                    UserPathError::Context(_) => unavailable(),
                })?,
            );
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
    // A Panel holding a file has no folder to follow.
    let terminal = match query::primary_terminal(snapshot, panel) {
        Ok(terminal) => terminal,
        Err(error) if error.kind == FailureKind::NotFound => {
            return Ok(());
        }
        Err(error) => return Err(error),
    };
    if !follows(snapshot, panel, &place.machine) {
        return Ok(());
    }
    if let Some(earlier) = place
        .earlier
        .filter(|earlier| earlier.source_panel_id == result.source_panel_id)
    {
        *result = earlier.clone();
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

/// Whether the absolute `path` has the form of another system than `machine` runs, to a command on
/// `here`: the shell that ran it may have put in its own home folder for an unquoted `~`. A machine
/// that does not say where its home folder is settles nothing.
pub(in crate::cli) fn foreign(
    path: &WorkbenchDirectoryPath,
    machine: &WorkbenchPlacement,
    here: &WorkbenchPlacement,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<bool, Failure> {
    if machine == here {
        return Ok(false);
    }
    let posix = |folder: &WorkbenchDirectoryPath| folder.as_str().starts_with('/');
    match home(machine, here, deadline, signals) {
        Ok(home) => Ok(posix(&home) != posix(path)),
        Err(failure) if failure.kind == FailureKind::ServiceUnavailable => Ok(false),
        Err(failure) => Err(failure),
    }
}

/// The home folder on `machine` for a command that runs on `here`: its own there, and elsewhere
/// the one that machine reports. The Session's computer reports none to a command on another.
pub(in crate::cli) fn home(
    machine: &WorkbenchPlacement,
    here: &WorkbenchPlacement,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<WorkbenchDirectoryPath, Failure> {
    if machine == here {
        return local(
            std::env::var_os(HOME_VARIABLE)
                .filter(|value| !value.is_empty())
                .map(std::path::PathBuf::from),
        );
    }
    match machine.machine() {
        Some(machine) => machines::home::home(machine, deadline, signals),
        None => Err(unavailable().details(stage_details("machine-home"))),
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

/// A folder of the computer the command runs on, absolute in its own system's form.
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
            let context_id = &results::tab_area(snapshot, context)
                .map_err(|_| unavailable())?
                .terminal_context_id;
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
