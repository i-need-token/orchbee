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
    invocation::{AgentStartPlace, MutationCommand, Resource, TabContext, Target},
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{
    AgentStartSelector, LaunchOptions, PanelNode, Snapshot, TerminalPresentationId,
    WorkbenchAction, WorkbenchLabel, WorkbenchPanelId, WorkbenchPanelSplitDirection,
    WorkbenchPanelTerminalTarget, WorkbenchTerminalGeometry,
};
use std::time::Instant;

/// What a start opened: a new Panel, or a new child terminal of the reference Panel.
#[derive(Debug)]
pub(super) struct Opened {
    pub(super) panel: WorkbenchPanelId,
    /// The new child terminal of `panel`; `None` when `panel` itself is new.
    pub(super) child: Option<TerminalPresentationId>,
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

/// Whether a start at `place` beside the reference Panel `panel` would run on another machine
/// than this computer, which only a Session that runs remote nodes allows: a new Tab runs on its
/// Workspace's machine, a split on its Tab's, and a child terminal or `--here` on the Panel's main
/// terminal's.
/// An Agent starts on this computer only, since nothing reads which Agents another machine has
/// installed; the TUI's and the desktop window's Start Agent refuse such a place too.
pub(super) fn elsewhere(
    snapshot: &Snapshot,
    panel: &WorkbenchPanelId,
    place: AgentStartPlace,
) -> bool {
    placement::machines(snapshot, panel, parent(place))
        .is_some_and(|machines| machines.new_terminal.machine().is_some())
}

/// The level of the reference Panel a start at `place` takes its machine from.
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
    pub(super) directory: crate::invocation::CreationDirectory,
    pub(super) cwd: Option<&'a orchbee_workbench_protocol::WorkbenchDirectoryPath>,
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
        ..LaunchOptions::default()
    };
    if placement.directory != crate::invocation::CreationDirectory::Default {
        let place = directory::Place {
            machine: directory::machine(
                snapshot,
                &resolved_reference,
                parent(placement.place),
                None,
            ),
            source: Some(&resolved_reference),
            command: "agent start",
            configured: false,
        };
        directory::resolve_options(
            placement.directory,
            &mut options,
            snapshot,
            &place,
            client,
            deadline,
            signals,
        )
        .map_err(refused)?;
    }
    let selected = if placement.focus {
        let caller = placement
            .caller
            .and_then(|caller| caller.resolve(snapshot).ok());
        Some(
            super::super::creation::workflow::select_ready_client(
                client,
                &snapshot.session_id,
                placement.client,
                caller.as_ref(),
                deadline,
                signals,
            )
            .map_err(refused)?,
        )
    } else {
        None
    };
    let geometry = WorkbenchTerminalGeometry::new(80, 24, 0, 0).map_err(|_| refused(internal()))?;
    let receipt = if child {
        mutation::submit_fresh_action(client, snapshot, deadline, signals, |snapshot| {
            child_action(
                snapshot,
                placement.reference,
                placement.agent_start,
                geometry,
                &options,
            )
        })
    } else {
        mutation::submit_creation(client, snapshot, deadline, signals, |_, snapshot, _| {
            let command = command(
                snapshot,
                placement.reference,
                placement.place,
                geometry,
                &options,
            )?;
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
        }
    } else {
        Opened { panel, child: None }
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
        None => Ok(None),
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

/// Derive the new child terminal of the reference Panel from `snapshot`, again on every
/// stale-view attempt: the Panel and the next free child label both come from the read.
fn child_action(
    snapshot: &Snapshot,
    reference: &PanelTarget,
    agent_start: Option<AgentStartSelector>,
    geometry: WorkbenchTerminalGeometry,
    options: &LaunchOptions,
) -> Result<WorkbenchAction, Failure> {
    let target = reference.resolve(snapshot)?;
    let (panel, context, tab) = results::resolve_or_fail(
        results::panel_entries(snapshot)
            .into_iter()
            .map(|(panel, context, tab)| (panel.as_str(), "", (panel, context, tab))),
        &target,
        Resource::Panel,
    )?;
    let Some(PanelNode::Panel {
        primary_presentation,
        child_presentations,
        ..
    }) = placement::panel_node(&tab.root, panel)
    else {
        return Err(internal());
    };
    let label = WorkbenchLabel::next_child(
        std::iter::once(primary_presentation)
            .chain(child_presentations)
            .map(|member| member.label.as_str()),
    );
    Ok(WorkbenchAction::PanelCreateTerminal {
        terminal_context_id: context.terminal_context_id.clone(),
        tab_id: tab.tab_id.clone(),
        panel_id: panel.clone(),
        target: WorkbenchPanelTerminalTarget::Child {
            label,
            custom_label: None,
            agent_start,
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
    reference: &PanelTarget,
    place: AgentStartPlace,
    geometry: WorkbenchTerminalGeometry,
    options: &LaunchOptions,
) -> Result<MutationCommand, Failure> {
    let target = reference.resolve(snapshot)?;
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
    let direction = match place {
        AgentStartPlace::SplitRight => WorkbenchPanelSplitDirection::Right,
        AgentStartPlace::SplitDown => WorkbenchPanelSplitDirection::Below,
        AgentStartPlace::NewTab => {
            let workspace = snapshot
                .navigation
                .workspaces
                .iter()
                .find(|workspace| workspace.terminal_context_id == context.terminal_context_id)
                .ok_or_else(|| Failure::new(FailureKind::NotFound))?;
            return Ok(MutationCommand::TabCreate {
                automatic_label: true,
                context: TabContext::Workspace(Target::Id(workspace.workspace_id.to_string())),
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
