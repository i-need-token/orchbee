//! What a replay gets once its answer gave way to newer requests: a Session takes commands past any
//! number of earlier ones, and none of those runs a second time, the commands of an Agent's draft
//! included, which no revision check refuses.

use super::*;
use crate::workbench_authority::request_ledger::RequestLedger;
use orchbee_workbench_protocol::{
    AgentDraft, AgentStartSelector, LaunchOptions, TerminalPresentationId, WorkbenchDirectoryPath,
    WorkbenchPanelId, WorkbenchPlacement,
};

fn agent() -> AgentStartSelector {
    AgentStartSelector::parse("codex").unwrap()
}

fn rejected_as_stale(result: &WorkbenchCommandResult) -> bool {
    matches!(
        result.outcome,
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::RevisionMismatch,
            ..
        }
    )
}

/// Lets every settled answer give way at the Session's present revision.
fn answers_give_way(authority: &mut WorkbenchAuthority) {
    let current = authority.projection.snapshot().revision;
    authority.ledger.settled_give_way(current);
}

#[test]
fn a_session_takes_commands_past_the_ledgers_bound_and_the_first_never_runs_again() {
    let (mut authority, grant) = authority();
    let first = command(1, 0, create("first"));
    let project = project_id(&submit(&mut authority, &grant, first.clone()));
    let maximum = u64::try_from(RequestLedger::<RetainedRequest>::MAXIMUM_ENTRIES).unwrap();
    for revision in 1..=maximum {
        let rename = command(
            1 + u128::from(revision),
            revision,
            WorkbenchAction::ProjectRename {
                project_id: project.clone(),
                label: WorkbenchLabel::parse(&revision.to_string()).unwrap(),
            },
        );
        submit(&mut authority, &grant, rename);
    }
    let before = authority.projection.snapshot().clone();
    assert_eq!(before.revision.value(), maximum + 1, "each command ran");

    assert!(rejected_as_stale(&submit(&mut authority, &grant, first)));
    assert_eq!(authority.projection.snapshot(), &before);
}

fn draft_in(folder: &str) -> AgentDraft {
    AgentDraft {
        provider_id: agent(),
        choices: None,
        directory: Some(WorkbenchDirectoryPath::parse(folder).unwrap()),
        machine: WorkbenchPlacement::Local,
    }
}

/// The one Panel of the Session's one Tab, which holds a draft.
struct DraftPanel {
    context: WorkbenchTerminalContextId,
    tab: WorkbenchTabId,
    panel: WorkbenchPanelId,
    presentation: TerminalPresentationId,
}

impl DraftPanel {
    fn create(authority: &mut WorkbenchAuthority, grant: &WorkbenchGrant) -> Self {
        let context = authority.fixture_context_id().clone();
        let create = command(
            1,
            0,
            WorkbenchAction::TabCreate {
                placement: None,
                automatic_label: false,
                terminal_context_id: context.clone(),
                label: WorkbenchLabel::parse("draft").unwrap(),
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                launch: None,
                profile: None,
                options: Box::new(LaunchOptions {
                    agent_start: Some(agent()),
                    agent_draft: true,
                    ..LaunchOptions::default()
                }),
            },
        );
        let WorkbenchTabCreateBegin::Admitted(admission) =
            authority.begin_terminal_tab_create(Some(grant), create, None)
        else {
            panic!("the draft Tab is admitted")
        };
        let _created = admission.finish_draft();
        let tab = &authority.projection.snapshot().terminal_contexts[0].tabs[0];
        let PanelNode::Panel(panel) = &tab.root else {
            panic!("the draft Tab holds one Panel")
        };
        Self {
            context,
            tab: tab.tab_id.clone(),
            panel: panel.panel_id.clone(),
            presentation: panel
                .sole_terminal()
                .unwrap()
                .primary_presentation
                .presentation_id
                .clone(),
        }
    }

    fn update(&self, authority: &WorkbenchAuthority, id: u128, folder: &str) -> WorkbenchCommand {
        command(
            id,
            authority.projection.snapshot().revision.value(),
            WorkbenchAction::PanelUpdateAgentDraft {
                terminal_context_id: self.context.clone(),
                tab_id: self.tab.clone(),
                panel_id: self.panel.clone(),
                presentation_id: self.presentation.clone(),
                draft: draft_in(folder),
            },
        )
    }

    fn held(&self, authority: &WorkbenchAuthority) -> Option<AgentDraft> {
        let PanelNode::Panel(panel) =
            &authority.projection.snapshot().terminal_contexts[0].tabs[0].root
        else {
            panic!("the draft Tab holds one Panel")
        };
        let presentation = &panel.sole_terminal().unwrap().primary_presentation;
        presentation.agent_draft.as_deref().cloned()
    }
}

#[test]
fn a_draft_command_whose_answer_gave_way_never_puts_its_draft_back() {
    let (mut authority, _) = authority();
    let grant =
        WorkbenchGrant::manage_navigation_and_terminal_create(authority.session_id().clone());
    let panel = DraftPanel::create(&mut authority, &grant);

    // Two Clients edit the draft from the same revision; the last one wins.
    let first = panel.update(&authority, 2, "/first");
    let second = panel.update(&authority, 3, "/second");
    submit(&mut authority, &grant, first.clone());
    submit(&mut authority, &grant, second);
    assert_eq!(panel.held(&authority), Some(draft_in("/second")));
    answers_give_way(&mut authority);
    assert!(rejected_as_stale(&submit(&mut authority, &grant, first)));
    assert_eq!(panel.held(&authority), Some(draft_in("/second")));

    // A start that failed gave its draft back, which a person then changed.
    let WorkbenchAction::PanelUpdateAgentDraft {
        terminal_context_id,
        tab_id,
        panel_id,
        presentation_id,
        draft,
    } = panel.update(&authority, 4, "/started").action
    else {
        unreachable!("an update")
    };
    let start = command(
        4,
        authority.projection.snapshot().revision.value(),
        WorkbenchAction::PanelStartAgentDraft {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            draft,
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            agent_message: None,
        },
    );
    let WorkbenchPanelCreateBegin::Admitted(admission) =
        authority.begin_terminal_panel_create(Some(&grant), start.clone(), None)
    else {
        panic!("the draft's start is admitted")
    };
    let WorkbenchPanelCreatePreparation::Prepared(prepared) = admission.finish(binding(20), None)
    else {
        panic!("the draft's start is prepared")
    };
    let pending = prepared.commit_into_pending();
    let _started = authority
        .prepare_terminal_panel_create_settlement(
            pending,
            WorkbenchTerminalOutcome::Started {
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            },
        )
        .unwrap()
        .commit();
    assert_eq!(panel.held(&authority), None);
    assert!(authority.return_to_agent_draft(
        &panel.presentation,
        &binding(20),
        draft_in("/started")
    ));
    let changed = panel.update(&authority, 5, "/changed");
    submit(&mut authority, &grant, changed);
    answers_give_way(&mut authority);
    let WorkbenchPanelCreateBegin::Ready(refused) =
        authority.begin_terminal_panel_create(Some(&grant), start, None)
    else {
        panic!("the draft's start ran again")
    };
    assert!(rejected_as_stale(&refused));
    assert_eq!(panel.held(&authority), Some(draft_in("/changed")));

    // A Client that knows the Session's present revision is taken as before.
    let latest = panel.update(&authority, 6, "/latest");
    submit(&mut authority, &grant, latest);
    assert_eq!(panel.held(&authority), Some(draft_in("/latest")));
}
