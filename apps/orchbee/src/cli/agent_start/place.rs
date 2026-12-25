//! The new Tab, split or child terminal an Agent start opens for its reference Panel, through the
//! same creation operations and stale-view retry as `tab create`, `panel split` and `panel
//! create-terminal --child`. Only the closed catalog id ever names the Agent; the Server resolves
//! the command the new shell runs first.
use super::super::creation::{
    directory,
    placement::{self, Parent},
    workflow::{FocusHalt, FocusMiss, focus_new_child, focus_new_panel},
};
use crate::{
    cli::{
        Failure, FailureKind, caller_context::PanelTarget, command_interrupt::ArmedSignals,
        mutation, panel_terminal_creation::presentation_exists, results,
    },
    invocation::{
        AgentStartPlace, CreationDirectory, MutationCommand, Resource, TabContext, Target,
    },
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{
    AgentStartSelector, LaunchOptions, PanelCustomLabel, PanelLabelUpdate, Snapshot,
    TerminalPresentationId, WorkbenchAction, WorkbenchDirectoryPath, WorkbenchLabel,
    WorkbenchPanelId, WorkbenchPanelSplitDirection, WorkbenchPanelTerminalTarget,
    WorkbenchPlacement, WorkbenchTerminalGeometry,
};
use std::time::Instant;

/// What a start opened: a new Panel, or a new child terminal of the reference Panel.
#[derive(Debug)]
pub(super) struct Opened {
    pub(super) panel: WorkbenchPanelId,
    /// The new child terminal of `panel`; `None` when `panel` itself is new.
    pub(super) child: Option<TerminalPresentationId>,
    /// The machine it runs on.
    pub(super) machine: WorkbenchPlacement,
    /// The folder its shell was to start in, where the start chose one.
    pub(super) folder: Option<WorkbenchDirectoryPath>,
}

/// A creation that applied nothing, a new Panel or child terminal whose shell did not start, or a
/// focus that halted the start. What the start opened is named whenever it exists, so the outcome
/// can say that it stays; `focus` keeps the Client's answer to a halting focus.
pub(super) struct Refusal {
    pub(super) failure: Failure,
    pub(super) created: Option<Opened>,
    pub(super) focus: Option<FocusMiss>,
}

/// The creation operation a place submits, as receipts and causes name it.
pub(super) const fn operation(place: AgentStartPlace) -> &'static str {
    match place {
        AgentStartPlace::SplitRight | AgentStartPlace::SplitDown => "panel.split",
        AgentStartPlace::Child => "panel.create-terminal",
        AgentStartPlace::NewTab | AgentStartPlace::Here => "tab.create",
    }
}

/// Where a new terminal at `place` beside the reference Panel `panel` runs that names no machine:
/// a new Tab on its Workspace's machine, a split on its Tab's, and a child terminal or `--here`
/// on the Panel's main terminal's.
pub(super) fn inherited(
    snapshot: &Snapshot,
    panel: &WorkbenchPanelId,
    place: AgentStartPlace,
) -> WorkbenchPlacement {
    placement::machines(snapshot, panel, parent(place))
        .map_or(WorkbenchPlacement::Local, |machines| machines.new_terminal)
}

/// The machine a start on `here` that gives none names for its new terminal at `place` beside its
/// own Panel `panel`: `here`, which it names only where the terminal would open elsewhere. An
/// Agent that starts another works in the folders of its own computer.
pub(super) fn beside_own(
    snapshot: &Snapshot,
    panel: &WorkbenchPanelId,
    place: AgentStartPlace,
    here: &WorkbenchPlacement,
) -> Option<WorkbenchPlacement> {
    (inherited(snapshot, panel, place) != *here).then(|| here.clone())
}

/// The level of the reference Panel a new terminal at `place` takes its machine from.
const fn parent(place: AgentStartPlace) -> Parent<'static> {
    match place {
        AgentStartPlace::NewTab => Parent::Workspace,
        AgentStartPlace::SplitRight | AgentStartPlace::SplitDown => Parent::Tab,
        AgentStartPlace::Here | AgentStartPlace::Child => Parent::MainTerminal,
    }
}

pub(super) struct Placement<'a> {
    pub(super) reference: &'a PanelTarget,
    pub(super) caller: Option<&'a PanelTarget>,
    pub(super) place: AgentStartPlace,
    /// The title of a new child terminal, which can take one only here. [`name_panel`] titles a
    /// new Panel, once its Agent has its task.
    pub(super) name: Option<&'a PanelCustomLabel>,
    /// The machine the new terminal opens on, where the start names one.
    pub(super) machine: Option<&'a WorkbenchPlacement>,
    /// The machine the start itself runs on.
    pub(super) here: &'a WorkbenchPlacement,
    pub(super) directory: CreationDirectory,
    pub(super) cwd: Option<&'a WorkbenchDirectoryPath>,
    pub(super) folder: Option<&'a str>,
    pub(super) focus: bool,
    pub(super) client: Option<&'a orchbee_workbench_protocol::WorkbenchClientId>,
    pub(super) agent_start: Option<AgentStartSelector>,
}

/// Open the new Tab, split or child terminal for `place` beside `reference` and return what it
/// opened. With an `agent_start` selector the new shell runs that Agent as its first command.
pub(super) fn create(
    client: &mut LocalClient,
    snapshot: &mut Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
    placement: Placement<'_>,
) -> Result<(Opened, Option<FocusMiss>), Box<Refusal>> {
    let refused = |failure| {
        Box::new(Refusal {
            failure,
            created: None,
            focus: None,
        })
    };
    let child = placement.place == AgentStartPlace::Child;
    // A Session that did not list the capability shows no exact terminal, so a start that would
    // ask it to show the new child terminal is refused before anything is created.
    if child
        && placement.focus
        && !client.server_serves(orchbee_connection_handshake::TERMINAL_FOCUS)
    {
        return Err(refused(Failure::new(FailureKind::Incompatible).details(
            super::super::stage_reason_details("capability", "terminal-focus"),
        )));
    }
    let resolved_reference = placement.reference.resolve(snapshot).map_err(refused)?;
    // A new child terminal names its first Agent in its target, never in its launch options.
    let mut options = LaunchOptions {
        agent_start: placement.agent_start.filter(|_| !child),
        cwd: placement.cwd.cloned(),
        machine: placement.machine.cloned(),
        ..LaunchOptions::default()
    };
    let machine = directory::machine(
        snapshot,
        &resolved_reference,
        parent(placement.place),
        placement.machine,
    );
    // The Agent catalog, by which the Server names the command, covers the Session's own machine.
    if let Some(agent) = placement.agent_start
        && machine.machine().is_none()
    {
        let wake = signals.poll_fd();
        crate::agent_start::look_up_editions(client, snapshot, agent, deadline, wake);
    }
    let workspace = directory::machine(snapshot, &resolved_reference, Parent::Workspace, None);
    let policy = match placement.directory {
        // The Server starts a terminal without a folder in the Workspace's, which another machine
        // does not have.
        CreationDirectory::Default if machine != workspace && machine == *placement.here => {
            CreationDirectory::Current
        }
        given => given,
    };
    if policy != CreationDirectory::Default {
        let place = directory::Place {
            machine: machine.clone(),
            here: placement.here.clone(),
            folder: placement.folder,
            source: Some(&resolved_reference),
            earlier: None,
            command: "agent start",
            configured: false,
        };
        directory::resolve_options(
            policy,
            &mut options,
            snapshot,
            &place,
            client,
            deadline,
            signals,
        )
        .map_err(refused)?;
    }
    let (selected, unselected) = if placement.focus {
        let caller = placement
            .caller
            .and_then(|caller| caller.resolve(snapshot).ok());
        match super::super::creation::workflow::select_ready_client(
            client,
            snapshot,
            placement.client,
            caller.as_ref(),
            deadline,
            signals,
        ) {
            Ok(selected) => (Some(selected), None),
            // A start that names no Client goes on where none is there to switch.
            Err(failure) => match FocusMiss::unselected(failure.kind) {
                Some(miss) if placement.client.is_none() => (None, Some(miss)),
                _ => return Err(refused(failure)),
            },
        }
    } else {
        (None, None)
    };
    let geometry = WorkbenchTerminalGeometry::new(80, 24, 0, 0).map_err(|_| refused(internal()))?;
    let receipt = if child {
        mutation::submit_fresh_action(client, snapshot, deadline, signals, |snapshot| {
            child_action(snapshot, &placement, geometry, &options)
        })
    } else {
        mutation::submit_creation(client, snapshot, deadline, signals, |_, snapshot, _| {
            let command = command(snapshot, &placement, geometry, &options)?;
            Ok(((), command, ()))
        })
        .map(|((), receipt)| receipt)
    }
    .map_err(refused)?;
    let split = matches!(
        placement.place,
        AgentStartPlace::SplitRight | AgentStartPlace::SplitDown
    );
    let key = if split { "newPanelId" } else { "panelId" };
    let panel = receipt
        .id_value(key)
        .and_then(|id| WorkbenchPanelId::parse(id).ok())
        .ok_or_else(|| refused(internal()))?;
    let opened = if child {
        let presentation = receipt
            .id_value("presentationId")
            .and_then(|id| TerminalPresentationId::parse(id).ok())
            .ok_or_else(|| refused(internal()))?;
        // `snapshot` is the read the creation was derived from. A terminal it already held is not
        // the new one, so the answer confirms nothing this start may type into or report.
        if presentation_exists(snapshot, &presentation) {
            return Err(refused(
                Failure::new(FailureKind::OutcomeUnknown)
                    .details(super::super::stage_reason_details(
                        "command",
                        "action-incompatible",
                    ))
                    .source(serde_json::json!({ "requestId": receipt.request_id() })),
            ));
        }
        Opened {
            panel,
            child: Some(presentation),
            machine,
            folder: options.cwd,
        }
    } else {
        Opened {
            panel,
            child: None,
            machine,
            folder: options.cwd,
        }
    };
    // What the start opened exists from here on; a shell that did not start leaves it in place. A
    // focus that misses leaves the Agent running there too, so the miss is returned beside it.
    if let Some(kind) = receipt.launch_failure() {
        return Err(Box::new(Refusal {
            failure: Failure::new(kind)
                .details(super::super::stage_reason_details(
                    "terminal",
                    "terminal-launch-failed",
                ))
                .source(serde_json::json!({ "requestId": receipt.request_id() })),
            created: Some(opened),
            focus: None,
        }));
    }
    let focus = match selected.as_ref() {
        Some(selected) if child => focus_new_child(
            client,
            &snapshot.session_id,
            selected,
            &receipt,
            deadline,
            signals,
        ),
        Some(selected) => focus_new_panel(
            client,
            &snapshot.session_id,
            selected,
            &receipt,
            split,
            deadline,
            signals,
        ),
        None => Ok(unselected),
    };
    match focus {
        Ok(focus) => Ok((opened, focus)),
        Err(halt) => {
            let FocusHalt { failure, miss } = *halt;
            Err(Box::new(Refusal {
                failure,
                created: Some(opened),
                focus: miss,
            }))
        }
    }
}

/// Give the Panel `panel`, which `snapshot` shows, the title `name`.
pub(super) fn name_panel(
    client: &mut LocalClient,
    snapshot: &mut Snapshot,
    panel: &WorkbenchPanelId,
    name: &PanelCustomLabel,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<(), Failure> {
    let target = Target::Id(panel.to_string());
    let label = PanelLabelUpdate::parse(Some(name.as_str())).map_err(|_| internal())?;
    mutation::submit_fresh_action(client, snapshot, deadline, signals, |snapshot| {
        let found = results::panel_terminal(snapshot, &target)?;
        Ok(WorkbenchAction::PanelRename {
            terminal_context_id: found.located.context.terminal_context_id.clone(),
            tab_id: found.located.tab.tab_id.clone(),
            panel_id: found.located.panel.panel_id.clone(),
            label: label.clone(),
        })
    })
    .map(drop)
}

/// Derive the new child terminal of the reference Panel from `snapshot`, again on every
/// stale-view attempt: the Panel and the next free child label both come from the read.
fn child_action(
    snapshot: &Snapshot,
    placement: &Placement<'_>,
    geometry: WorkbenchTerminalGeometry,
    options: &LaunchOptions,
) -> Result<WorkbenchAction, Failure> {
    let target = placement.reference.resolve(snapshot)?;
    // The child joins the one terminal the reference Panel stands for.
    let found = results::panel_terminal(snapshot, &target)?;
    let label = WorkbenchLabel::next_child(
        found
            .terminal
            .presentations()
            .map(|member| member.label.as_str()),
    );
    Ok(WorkbenchAction::PanelCreateTerminal {
        terminal_context_id: found.located.context.terminal_context_id.clone(),
        tab_id: found.located.tab.tab_id.clone(),
        panel_id: found.located.panel.panel_id.clone(),
        target: WorkbenchPanelTerminalTarget::Child {
            label,
            custom_label: placement.name.cloned(),
            agent_start: placement.agent_start,
        },
        geometry,
        launch: None,
        profile: None,
        options: Box::new(options.clone()),
    })
}

/// Derive the creation from `snapshot`, again on every stale-view attempt: the reference Panel,
/// its Workspace or Tab, and the next free label all come from the read.
fn command(
    snapshot: &Snapshot,
    placement: &Placement<'_>,
    geometry: WorkbenchTerminalGeometry,
    options: &LaunchOptions,
) -> Result<MutationCommand, Failure> {
    let target = placement.reference.resolve(snapshot)?;
    let entries = results::panel_entries(snapshot);
    let (panel, context, tab) = results::resolve_or_fail(
        entries
            .iter()
            .map(|(panel, context, tab)| (panel.as_str(), "", (*panel, *context, *tab))),
        &target,
        Resource::Panel,
    )?;
    let label =
        |count: usize| WorkbenchLabel::parse(&(count + 1).to_string()).map_err(|_| internal());
    let direction = match placement.place {
        AgentStartPlace::SplitRight => WorkbenchPanelSplitDirection::Right,
        AgentStartPlace::SplitDown => WorkbenchPanelSplitDirection::Below,
        AgentStartPlace::NewTab => {
            // The new Tab opens beside the reference Panel's, in its Area of Tabs.
            return Ok(MutationCommand::TabCreate {
                automatic_label: true,
                context: TabContext::Area(context.terminal_context_id.clone()),
                label: label(context.tabs.len())?,
                geometry,
                launch: None,
                profile: None,
                options: options.clone(),
            });
        }
        AgentStartPlace::Here | AgentStartPlace::Child => return Err(internal()),
    };
    let count = entries
        .iter()
        .filter(|(_, _, candidate)| candidate.tab_id == tab.tab_id)
        .count();
    Ok(MutationCommand::PanelSplit {
        target: Target::Id(panel.to_string()),
        direction,
        label: label(count)?,
        custom_label: None,
        geometry,
        launch: None,
        profile: None,
        options: options.clone(),
    })
}

fn internal() -> Failure {
    Failure::new(FailureKind::InternalFailure)
}
