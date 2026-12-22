//! Workspace creation resolves source identity independently from its destination Project. A
//! folder names a place on one machine only: the new Workspace runs on the machine the command runs
//! on unless it names one, follows a source folder on its own machine only, and on another than the
//! command's its home is the one that machine reports.
use crate::{
    cli::{
        Failure, FailureKind,
        caller_context::{self, PanelTarget},
        client_control::{exchange as control, selection},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        creation::directory,
        machines::home,
        query, results, source_context,
    },
    invocation::{
        CreationDirectory, ExpectedValue, Target, UsageContext, UsageReason,
        WorkspaceCreationCommand, user_path,
    },
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, ClientViewPhase, ClientViewRecord, Snapshot,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::time::Instant;

pub(super) struct Prepared {
    /// The machine the Workspace runs on; none for the Session's computer.
    pub(super) machine: Option<WorkbenchPlacement>,
    pub(super) project: Option<orchbee_workbench_protocol::WorkbenchProjectId>,
    pub(super) directory: Directory,
    pub(super) label: WorkbenchLabel,
    /// Only a generated label follows the first terminal; `--label` fixes it.
    pub(super) automatic_label: bool,
    pub(super) selected: Option<ClientViewRecord>,
}
#[derive(Clone)]
pub(super) struct Directory {
    pub(super) path: WorkbenchDirectoryPath,
    policy: &'static str,
    source: &'static str,
    panel: Option<String>,
}
impl Directory {
    pub(super) fn document(&self) -> Value {
        json!({"policy":self.policy,"source":self.source,"path":self.path,"sourcePanelId":self.panel})
    }
}

/// Prepares the Workspace `command` creates. `configured` says that the Session's
/// `terminal.new_cwd` gave its directory rather than `--cwd`.
pub(super) fn prepare(
    command: &WorkspaceCreationCommand,
    configured: bool,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
    locale: Locale,
) -> Result<Prepared, Failure> {
    signals.check_before(deadline)?;
    let here = caller_context::machine(snapshot);
    let machine = command.options.machine.as_ref().unwrap_or(&here).clone();
    // A `terminal.new_cwd` of `current` or a path names a folder of the Session's computer, so a
    // Workspace on another machine follows instead, as for an omitted `--cwd`.
    let requested = match command.directory {
        CreationDirectory::Current | CreationDirectory::Explicit
            if configured && machine.machine().is_some() =>
        {
            CreationDirectory::Follow
        }
        directory => directory,
    };
    let follows = matches!(
        requested,
        CreationDirectory::Default | CreationDirectory::Follow | CreationDirectory::Workspace
    );
    let implicit = follows && command.source.is_none();
    let caller = if command.client.is_none() && implicit {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
            .map(|caller| caller.resolve(snapshot))
            .transpose()?
    } else {
        None
    };
    let selected = if command.client.is_some() || command.focus || (implicit && caller.is_none()) {
        let reply = control::exchange(
            client,
            &snapshot.session_id,
            ClientViewAction::List {},
            deadline,
            signals,
        )?;
        signals.check_before(deadline)?;
        let clients = match reply.outcome {
            ClientViewOutcome::Listed { clients } => clients,
            ClientViewOutcome::Denied {} => return Err(Failure::new(FailureKind::Denied)),
            ClientViewOutcome::Unavailable { .. } => return Err(unavailable()),
            ClientViewOutcome::Synchronized { .. }
            | ClientViewOutcome::Found { .. }
            | ClientViewOutcome::Operation { .. }
            | ClientViewOutcome::NotFound { .. }
            | ClientViewOutcome::Conflict { .. } => {
                return Err(Failure::new(FailureKind::ProtocolInvalid));
            }
        };
        if clients.is_empty() && command.client.is_none() && !command.focus && caller.is_none() {
            None
        } else {
            let selected =
                selection::select(&clients, command.client.as_ref(), caller.as_ref(), snapshot)?
                    .clone();
            if selected.view.phase != ClientViewPhase::Ready {
                return Err(unavailable());
            }
            Some(selected)
        }
    } else {
        None
    };
    let mut origin = if follows {
        source_context::resolve(snapshot, caller.as_ref(), selected.as_ref())?
    } else {
        None
    };
    let source_target = if follows {
        command
            .source
            .as_ref()
            .or_else(|| origin.as_ref().map(|origin| &origin.workspace))
    } else {
        None
    };
    let workspace = source_target
        .map(|target| results::resolve_workspace(snapshot, target))
        .transpose()?;
    // Explicit source can use ambient cwd only after proving its exact membership.
    if follows && command.source.is_some() && origin.is_none() && command.client.is_none() {
        origin = PanelTarget::prepare_optional(|name| std::env::var_os(name))
            .ok()
            .flatten()
            .and_then(|caller| caller.resolve(snapshot).ok())
            .and_then(|caller| {
                source_context::resolve(snapshot, Some(&caller), None)
                    .ok()
                    .flatten()
            });
    }
    let panel = origin
        .as_ref()
        .filter(|origin| {
            workspace
                .is_none_or(|workspace| origin.workspace.text() == workspace.workspace_id.as_str())
        })
        .and_then(|origin| origin.panel.as_ref());
    // The source Workspace's folder, where it is on the new Workspace's machine.
    let primary = workspace
        .and_then(|workspace| {
            snapshot
                .navigation
                .workspace_directory(&workspace.workspace_id)
        })
        .map(|directory| {
            let there = WorkbenchPlacement::of(directory.machine.as_ref()) == machine;
            (directory.path.clone(), there)
        });
    let requested = match (requested, &primary) {
        // That folder is another machine's: `--cwd workspace` cannot name it, and the setting
        // follows instead.
        (CreationDirectory::Workspace, Some((_, false))) if configured => CreationDirectory::Follow,
        (CreationDirectory::Workspace, Some((_, false))) => return Err(refused("workspace")),
        (requested, _) => requested,
    };
    let primary = primary.and_then(|(path, there)| there.then_some(path));
    let policy = match requested {
        CreationDirectory::Default | CreationDirectory::Follow => "follow",
        CreationDirectory::Explicit => "explicit",
        CreationDirectory::Home => "home",
        CreationDirectory::Current => "current",
        CreationDirectory::Workspace => "workspace",
    };
    let mut resolved_source = policy;
    let mut source_panel = None;
    let path = match requested {
        CreationDirectory::Explicit => {
            resolved_source = "argument";
            let path = command.options.cwd.clone().ok_or_else(internal)?;
            if directory::foreign(&path, &machine, &here, deadline, signals)? {
                return Err(refused(path.as_str()));
            }
            path
        }
        CreationDirectory::Home => {
            let operand = command.home_operand.as_deref();
            home_directory(operand, (&machine, &here), deadline, signals)?
        }
        CreationDirectory::Current if machine != here => return Err(refused("current")),
        CreationDirectory::Current => local_directory(".")?,
        CreationDirectory::Workspace => {
            primary.ok_or_else(|| Failure::new(FailureKind::NotFound))?
        }
        CreationDirectory::Default | CreationDirectory::Follow => {
            let live = if let Some(panel) = panel {
                source_panel = Some(panel.text().to_owned());
                followed(panel, &machine, client, snapshot, deadline, signals)?
            } else {
                None
            };
            if let Some(path) = live {
                resolved_source = "terminal-process";
                path
            } else if let Some(path) = primary {
                resolved_source = "workspace";
                path
            } else {
                resolved_source = "home";
                home_directory(None, (&machine, &here), deadline, signals)?
            }
        }
    };
    let directory = Directory {
        policy,
        source: resolved_source,
        path,
        panel: source_panel,
    };
    let project = command
        .project
        .as_ref()
        .map(|target| {
            results::resolve_project(snapshot, target).map(|project| project.project_id.clone())
        })
        .transpose()?;
    let label = command
        .label
        .clone()
        .unwrap_or_else(|| automatic_label(&directory.path, snapshot, locale));
    Ok(Prepared {
        machine: machine.machine().is_some().then_some(machine),
        project,
        directory,
        automatic_label: command.label.is_none(),
        label,
        selected,
    })
}

fn internal() -> Failure {
    Failure::new(FailureKind::InternalFailure)
}
/// Whether `failure` refuses a Panel for holding no terminal.
fn without_terminal(failure: &Failure) -> bool {
    failure.kind == FailureKind::NotFound
        && failure
            .details
            .as_ref()
            .and_then(|details| details.get("reason"))
            .and_then(|reason| reason.as_str())
            == Some(crate::cli_outcome::PANEL_WITHOUT_TERMINAL)
}
fn unavailable() -> Failure {
    Failure::new(FailureKind::ServiceUnavailable)
}
/// `--cwd` gave `value`, which names no folder on the new Workspace's machine.
fn refused(value: &str) -> Failure {
    Failure {
        usage: Some(Box::new(UsageReason::InvalidValue {
            context: UsageContext::Path("workspace create"),
            option: "--cwd",
            value: value.to_owned(),
            expected: ExpectedValue::MachineDirectoryPath,
        })),
        ..Failure::new(FailureKind::InvalidUsage)
    }
}
/// The folder of the main terminal of the Panel `panel` when that terminal runs on `machine`.
fn followed(
    panel: &Target,
    machine: &WorkbenchPlacement,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Option<WorkbenchDirectoryPath>, Failure> {
    // A Panel holding a file has no folder to follow.
    let terminal = match query::primary_terminal(snapshot, panel) {
        Err(error) if without_terminal(&error) => {
            return Ok(None);
        }
        terminal => terminal?,
    };
    if !directory::follows(snapshot, panel, machine) {
        return Ok(None);
    }
    let sample = query::read_terminal_processes_cancellable(
        client,
        deadline,
        snapshot,
        &terminal,
        signals.poll_fd(),
    );
    signals.check_before(deadline)?;
    root_directory(&sample?.1.info)
}
/// The home folder of `machine` for a command that runs on `here`, with the `~` operand `--cwd`
/// gave resolved under it in that machine's own grammar.
fn home_directory(
    operand: Option<&str>,
    (machine, here): (&WorkbenchPlacement, &WorkbenchPlacement),
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<WorkbenchDirectoryPath, Failure> {
    let home = directory::home(machine, here, deadline, signals)?;
    match operand {
        None => Ok(home),
        Some(operand) => home::under(&home, operand).ok_or_else(|| refused(operand)),
    }
}
fn local_directory(value: &str) -> Result<WorkbenchDirectoryPath, Failure> {
    user_path::resolve(
        value,
        user_path::HOST_GRAMMAR,
        |name| std::env::var_os(name),
        std::env::current_dir,
    )
    .map_err(|_| unavailable())
}
fn root_directory(
    info: &orchbee_terminal_protocol::TerminalProcessInfo,
) -> Result<Option<WorkbenchDirectoryPath>, Failure> {
    let row = info
        .processes
        .iter()
        .find(|row| row.pid == info.root_pid)
        .ok_or_else(unavailable)?;
    // The folder is that terminal's machine's, absolute in either system's form.
    row.current_directory
        .as_deref()
        .map(|path| {
            WorkbenchDirectoryPath::parse(path)
                .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))
        })
        .transpose()
}
/// The name of the folder `path`, which may be another machine's: a POSIX path separates with `/`
/// only, a Windows one with either separator. None for a root.
pub(in crate::cli) fn folder_name(path: &WorkbenchDirectoryPath) -> Option<&str> {
    let separators: &[char] = if path.as_str().starts_with('/') {
        &['/']
    } else {
        &['/', '\\']
    };
    path.as_str()
        .trim_end_matches(separators)
        .rsplit(separators)
        .next()
        .filter(|name| !matches!(*name, "" | "." | "..") && !name.ends_with(':'))
}
fn automatic_label(
    path: &WorkbenchDirectoryPath,
    snapshot: &Snapshot,
    locale: Locale,
) -> WorkbenchLabel {
    let name = folder_name(path).unwrap_or(locale.cli_default_workspace_label());
    let occupied: std::collections::HashSet<_> = snapshot
        .navigation
        .workspaces
        .iter()
        .map(|workspace| workspace.label.as_str())
        .collect();
    // There are at most N occupied names, so one of these N+1 candidates is free.
    for ordinal in 1..=occupied.len() + 1 {
        let suffix = if ordinal == 1 {
            String::new()
        } else {
            format!(" ({ordinal})")
        };
        let mut label = name
            .chars()
            .take(512 - suffix.chars().count())
            .collect::<String>();
        label.push_str(&suffix);
        if !occupied.contains(label.as_str()) {
            return WorkbenchLabel::parse(&label).expect("nonempty bounded directory label");
        }
    }
    unreachable!("more distinct candidates than occupied Workspace labels")
}

#[cfg(test)]
mod tests;
