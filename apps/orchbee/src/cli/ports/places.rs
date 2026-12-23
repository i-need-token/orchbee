//! The Session's terminals and machines as `port` and `process` name them: the title, handle,
//! Agent and Workspace every other list gives a terminal, joined to the presentation a report
//! names. Titles and Agents are read best effort, since a list that names a terminal by its handle
//! alone still says what runs there.

use crate::{
    cli::{
        Failure, FailureKind, agent_projection,
        caller_context::{self, CallerTerminal},
        command_interrupt::ArmedSignals,
        query, results,
    },
    invocation::handles,
    local_client::LocalClient,
    localization::Locale,
    terminal_title::{conversation_name, display_name, program_name},
};
use orchbee_workbench_protocol::{
    AgentStartSelector, MAXIMUM_PRESENTATION_TITLE_ROWS, PanelAgentAction, PanelAgentOutcome,
    PanelAgentRequest, Presentation, PresentationTitle, PresentationTitleRow, ProtocolVersion,
    Snapshot, TerminalPresentationId, WorkbenchPlacement,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

/// A machine by its token and the label this computer saved for it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Machine {
    pub(super) placement: WorkbenchPlacement,
    pub(super) label: Option<String>,
    /// The command runs there.
    pub(super) here: bool,
}

impl Machine {
    /// What text calls it, which `--machine` accepts.
    pub(super) fn name(&self) -> &str {
        self.label
            .as_deref()
            .unwrap_or_else(|| self.placement.as_str())
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Workspace {
    pub(super) id: String,
    pub(super) handle: String,
    pub(super) label: String,
    /// Where it places its terminals.
    pub(super) machine: Machine,
    /// Its place in the sidebar.
    pub(super) order: usize,
}

/// The Agent of a terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Agent {
    None,
    /// By the provider `agent list` names.
    Runs(String),
    /// The Session's Agents could not be read.
    Unknown,
}

/// One terminal. A report may name one the Workbench no longer shows, of which only the
/// presentation is known.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Place {
    pub(super) presentation: TerminalPresentationId,
    pub(super) terminal_id: Option<String>,
    pub(super) handle: Option<String>,
    /// The name its Panel was given, else the title its program set. Documents carry it, since it is
    /// the same in every language.
    pub(super) title: Option<String>,
    /// What text calls it.
    pub(super) name: Option<String>,
    pub(super) agent: Agent,
    /// The command runs in it.
    pub(super) caller: bool,
    pub(super) workspace: Option<Workspace>,
}

/// What names a terminal beside the title it sets itself.
struct Fallback {
    /// A person named its Panel.
    named: bool,
    /// The name a person gave the Tab that holds it and nothing else, which is its own unless an
    /// Agent runs in it.
    tab: Option<String>,
    conversation: Option<AgentStartSelector>,
    program: Option<String>,
}

pub(super) struct Places {
    /// The command runs in an Orchbee terminal, whether or not the Workbench shows it.
    in_terminal: bool,
    here: WorkbenchPlacement,
    labels: BTreeMap<String, String>,
    terminals: BTreeMap<TerminalPresentationId, (Place, Fallback)>,
    caller: Option<Workspace>,
}

impl Places {
    /// The terminals of `snapshot`, named by what it says of them alone.
    pub(super) fn new(
        snapshot: &Snapshot,
        caller: Option<&CallerTerminal>,
    ) -> Result<Self, Failure> {
        let mut places = Self {
            in_terminal: caller.is_some(),
            here: caller_context::machine(snapshot),
            labels: query::saved_machine_labels(),
            terminals: BTreeMap::new(),
            caller: None,
        };
        let invalid = |_| Failure::new(FailureKind::ProtocolInvalid);
        let order: BTreeMap<_, _> = snapshot
            .navigation
            .ordered_workspaces()
            .map_err(invalid)?
            .into_iter()
            .enumerate()
            .map(|(order, (_, workspace))| (workspace.workspace_id.as_str(), order))
            .collect();
        let caller = caller.and_then(|caller| caller.presentation(snapshot));
        for context in &snapshot.terminal_contexts {
            let id = &context.terminal_context_id;
            let machine = snapshot.navigation.context_placement(id);
            let workspace = snapshot
                .navigation
                .context_workspace(id)
                .map(|workspace| Workspace {
                    id: workspace.workspace_id.as_str().to_owned(),
                    handle: handles::workspace(workspace.workspace_id.as_str()),
                    label: workspace.label.as_str().to_owned(),
                    machine: places.machine(&machine),
                    order: order
                        .get(workspace.workspace_id.as_str())
                        .copied()
                        .unwrap_or(usize::MAX),
                });
            for tab in &context.tabs {
                let panels = tab.root.panels();
                let presentations: Vec<_> = panels
                    .iter()
                    .flat_map(|panel| panel.presentations())
                    .collect();
                let alone = panels.len() == 1 && presentations.len() == 1;
                let tab = (alone && !tab.automatic_label).then_some(tab.label.as_str());
                for presentation in presentations {
                    let id = &presentation.presentation_id;
                    let caller = caller.as_deref() == Some(id.as_str());
                    if caller {
                        places.caller.clone_from(&workspace);
                    }
                    let named = named(snapshot, presentation, tab, caller, workspace.clone());
                    places.terminals.insert(id.clone(), named);
                }
            }
        }
        Ok(places)
    }

    /// Reads the titles and Agents of `terminals`. What cannot be read leaves a terminal its
    /// program's name, and its Agent unknown.
    pub(super) fn name(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        terminals: &BTreeSet<TerminalPresentationId>,
        locale: Locale,
        (deadline, signals): (Instant, &ArmedSignals),
    ) {
        let known: Vec<_> = terminals
            .iter()
            .filter(|id| self.terminals.contains_key(id))
            .cloned()
            .collect();
        let mut titles = BTreeMap::new();
        for chunk in known.chunks(MAXIMUM_PRESENTATION_TITLE_ROWS) {
            for row in read_titles(client, snapshot, chunk, deadline, signals) {
                if let PresentationTitle::Observed { title: Some(title) } = row.title {
                    titles.insert(row.presentation_id, title);
                }
            }
        }
        let agents = if known.is_empty() {
            None
        } else {
            agent_projection::read(client, snapshot, false, deadline, signals.poll_fd()).ok()
        };
        for id in known {
            let Some((place, fallback)) = self.terminals.get_mut(&id) else {
                continue;
            };
            place.agent = agents.as_ref().map_or(Agent::Unknown, |agents| {
                agents
                    .rows
                    .iter()
                    .find(|row| row.in_presentation(id.as_str()))
                    .map_or(Agent::None, |row| Agent::Runs(row.provider().to_owned()))
            });
            if !fallback.named {
                place.title = titles.remove(&id);
            }
            let tab = fallback
                .tab
                .clone()
                .filter(|_| !matches!(place.agent, Agent::Runs(_)));
            place.name = tab
                .or_else(|| place.title.clone().filter(|_| fallback.named))
                .or_else(|| Some(conversation_name(fallback.conversation?, locale)))
                .or_else(|| display_name(place.title.as_deref()?, locale))
                .or_else(|| program_name(fallback.program.as_deref()?, locale));
        }
    }

    pub(super) fn machine(&self, placement: &WorkbenchPlacement) -> Machine {
        Machine {
            label: placement
                .machine()
                .and_then(|machine| self.labels.get(machine.as_str()))
                .cloned(),
            here: *placement == self.here,
            placement: placement.clone(),
        }
    }

    /// What names `machine` to `--machine` in a command to paste into any shell: its label, or its
    /// ID where the label is no plain word or two machines have it. On another machine than the
    /// Session's computer the option knows that computer alone.
    pub(super) fn selector(&self, machine: &Machine) -> Option<String> {
        if machine.placement != WorkbenchPlacement::Local && self.here != WorkbenchPlacement::Local
        {
            return None;
        }
        let alone = |label: &&String| {
            handles::is_plain_name(label)
                && self.labels.values().filter(|other| other == label).count() == 1
        };
        let label = machine.label.as_ref().filter(alone);
        Some(label.map_or_else(|| machine.placement.as_str().to_owned(), String::clone))
    }

    pub(super) const fn in_terminal(&self) -> bool {
        self.in_terminal
    }

    /// The machine the command runs on.
    pub(super) const fn here(&self) -> &WorkbenchPlacement {
        &self.here
    }

    /// The Workspace of the terminal the command runs in.
    pub(super) const fn caller(&self) -> Option<&Workspace> {
        self.caller.as_ref()
    }

    pub(super) fn knows(&self, id: &TerminalPresentationId) -> bool {
        self.terminals.contains_key(id)
    }

    pub(super) fn terminal(&self, id: &TerminalPresentationId) -> Place {
        self.terminals.get(id).map_or_else(
            || Place {
                presentation: id.clone(),
                terminal_id: None,
                handle: None,
                title: None,
                name: None,
                agent: Agent::Unknown,
                caller: false,
                workspace: None,
            },
            |(place, _)| place.clone(),
        )
    }
}

fn named(
    snapshot: &Snapshot,
    presentation: &Presentation,
    tab: Option<&str>,
    caller: bool,
    workspace: Option<Workspace>,
) -> (Place, Fallback) {
    let id = &presentation.presentation_id;
    let title = presentation
        .custom_label
        .as_ref()
        .map(|label| label.as_str().to_owned());
    let fallback = Fallback {
        named: title.is_some(),
        tab: tab.map(str::to_owned),
        conversation: presentation
            .agent_draft
            .as_ref()
            .map(|draft| draft.provider_id)
            .or_else(|| presentation.new_conversation.map(|it| it.provider_id)),
        program: results::launch_program(presentation),
    };
    let place = Place {
        presentation: id.clone(),
        terminal_id: presentation
            .binding
            .as_ref()
            .map(|binding| binding.terminal_id.as_str().to_owned()),
        handle: results::presentation_handle(snapshot, id.as_str()),
        name: tab.map(str::to_owned).or_else(|| title.clone()),
        title,
        agent: Agent::Unknown,
        caller,
        workspace,
    };
    (place, fallback)
}

fn read_titles(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    presentations: &[TerminalPresentationId],
    deadline: Instant,
    signals: &ArmedSignals,
) -> Vec<PresentationTitleRow> {
    let Ok(request_id) = query::request_id() else {
        return Vec::new();
    };
    let request = PanelAgentRequest {
        protocol_version: ProtocolVersion,
        request_id,
        session_id: snapshot.session_id.clone(),
        action: PanelAgentAction::PresentationTitles {
            presentation_ids: presentations.to_vec(),
        },
    };
    match client.panel_agent(request, deadline, signals.poll_fd()) {
        Ok(result) => match result.outcome {
            PanelAgentOutcome::PresentationTitles { presentations } => presentations,
            _ => Vec::new(),
        },
        Err(_) => Vec::new(),
    }
}
