use super::{
    WorkbenchAreaCommandCommit, WorkbenchAreaCommandOutcomeUnknownReason,
    WorkbenchAreaCommandPrecommit, WorkbenchAreaCommandSubmission, classify_area_outcome,
};
use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchContentMoveDestination,
    WorkbenchRejectionReason, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    parse_workbench_request, parse_workbench_response,
};
use serde_json::Value;

/// The documents of the shared Area command corpus, by case name.
fn document(name: &str) -> Vec<u8> {
    let corpus: Value = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../schemas/workbench/v1/workbench-command-areas-conformance-v1.json"
    )))
    .unwrap();
    let case = corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["name"] == name)
        .unwrap_or_else(|| panic!("no corpus case {name}"));
    serde_json::to_vec(&case["document"]).unwrap()
}

fn command(name: &str) -> WorkbenchCommand {
    match parse_workbench_request(&document(name)).unwrap() {
        WorkbenchRequest::Command(command) => command,
        _ => panic!("{name} is no command"),
    }
}

fn outcome(name: &str) -> WorkbenchCommandOutcome {
    match parse_workbench_response(&document(name)).unwrap() {
        WorkbenchResponse::Command(result) => result.outcome,
        _ => panic!("{name} is no command result"),
    }
}

fn classify(command: &WorkbenchCommand, outcome: WorkbenchCommandOutcome) -> &'static str {
    match classify_area_outcome(command, outcome) {
        Ok(WorkbenchAreaCommandSubmission::Committed(commit)) => match commit {
            WorkbenchAreaCommandCommit::ContentMoved { .. } => "moved",
            WorkbenchAreaCommandCommit::ContentCloseAccepted { .. } => "close-accepted",
            WorkbenchAreaCommandCommit::ContentClosed { .. } => "closed",
            WorkbenchAreaCommandCommit::AreaMerged { .. } => "merged",
            WorkbenchAreaCommandCommit::TabRelocated { .. } => "tab-relocated",
            WorkbenchAreaCommandCommit::AreaRelocated { .. } => "area-relocated",
            WorkbenchAreaCommandCommit::SplitRatioConfigured { .. } => "ratio-configured",
            WorkbenchAreaCommandCommit::Unchanged { .. } => "unchanged",
        },
        Ok(WorkbenchAreaCommandSubmission::DefinitePrecommit(
            WorkbenchAreaCommandPrecommit::Rejected { .. },
        )) => "rejected",
        Ok(_) => "other",
        Err(WorkbenchAreaCommandOutcomeUnknownReason::ActionIncompatible) => "incompatible",
        Err(_) => "unknown",
    }
}

/// `command`, a `tab.relocate`, sent from the Area of Tabs the corpus outcome names.
fn from_tab_area(mut command: WorkbenchCommand) -> WorkbenchCommand {
    let WorkbenchAction::TabRelocate {
        terminal_context_id,
        ..
    } = &mut command.action
    else {
        panic!("{:?} is no tab.relocate", command.action);
    };
    let WorkbenchCommandOutcome::TabRelocated {
        terminal_context_id: landing,
        ..
    } = outcome("tab-relocated")
    else {
        panic!("tab-relocated is no Tab's move");
    };
    *terminal_context_id = landing;
    command
}

#[test]
fn an_area_outcome_commits_only_the_command_whose_identities_it_names() {
    // The corpus move lands in another Panel; moved within its own Panel, it reorders there,
    // which is where the corpus outcome names it.
    let mut reorder = command("content-move-into-panel");
    let WorkbenchAction::ContentMove {
        tab_id,
        panel_id,
        destination,
        ..
    } = &mut reorder.action
    else {
        panic!("content-move-into-panel is no content.move");
    };
    *destination = WorkbenchContentMoveDestination::Panel {
        terminal_context_id: None,
        tab_id: tab_id.clone(),
        panel_id: panel_id.clone(),
        index: None,
    };
    for (command, outcome_name, expected) in [
        (reorder.clone(), "content-moved", "moved"),
        (
            command("content-move-into-panel"),
            "content-moved",
            "incompatible",
        ),
        // A floating window is a Terminal Context of its own, never the source's.
        (
            command("content-move-float"),
            "content-moved",
            "incompatible",
        ),
        (
            command("content-close"),
            "content-close-accepted",
            "close-accepted",
        ),
        (
            command("content-close-if-idle"),
            "content-close-accepted",
            "close-accepted",
        ),
        (command("content-close"), "content-closed", "closed"),
        (command("area-merge"), "area-merged", "merged"),
        (command("content-close"), "area-merged", "incompatible"),
        (command("area-merge"), "content-closed", "incompatible"),
        (
            command("content-move-into-panel"),
            "rejected-content-unavailable",
            "rejected",
        ),
        (
            command("area-merge"),
            "rejected-area-unavailable",
            "rejected",
        ),
        (
            command("tab-relocate-into-area"),
            "tab-relocated",
            "tab-relocated",
        ),
        (
            command("tab-relocate-group-new-area"),
            "tab-relocated",
            "tab-relocated",
        ),
        (
            command("tab-relocate-new-area-layout-edge"),
            "tab-relocated",
            "tab-relocated",
        ),
        // A new Area is a Terminal Context of its own, never the source's.
        (
            from_tab_area(command("tab-relocate-float")),
            "tab-relocated",
            "incompatible",
        ),
        (
            from_tab_area(command("tab-relocate-new-area-layout-edge")),
            "tab-relocated",
            "incompatible",
        ),
        (
            command("area-relocate-float"),
            "area-relocated",
            "area-relocated",
        ),
        (
            command("area-relocate-float"),
            "tab-relocated",
            "incompatible",
        ),
        (
            command("tab-relocate-float"),
            "area-relocated",
            "incompatible",
        ),
        (command("area-merge"), "tab-relocated", "incompatible"),
        (
            command("area-relocate-layout"),
            "rejected-last-docked-area",
            "rejected",
        ),
    ] {
        assert_eq!(
            classify(&command, outcome(outcome_name)),
            expected,
            "{outcome_name} answering {:?}",
            command.action
        );
    }
    // A commit that skips a revision answers some other change.
    let mut late = reorder;
    late.expected_revision = WorkbenchRevision::new(6);
    assert_eq!(classify(&late, outcome("content-moved")), "incompatible");
}

#[test]
fn only_a_conditional_content_close_asks_for_confirmation() {
    let confirmation = |revision| WorkbenchCommandOutcome::Rejected {
        revision: WorkbenchRevision::new(revision),
        reason: WorkbenchRejectionReason::ConfirmationRequired,
    };
    assert_eq!(
        classify(&command("content-close-if-idle"), confirmation(7)),
        "rejected"
    );
    assert_eq!(
        classify(&command("content-close-if-idle"), confirmation(8)),
        "incompatible"
    );
    assert_eq!(
        classify(&command("content-close"), confirmation(7)),
        "incompatible"
    );
}
