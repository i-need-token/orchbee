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

/// The documents of the shared corpora of Area commands, of the page of ports and processes and of
/// the usage page, by case name.
fn document(name: &str) -> Vec<u8> {
    let corpora = [
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-areas-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-processes-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-usage-conformance-v1.json"
        )),
    ];
    corpora
        .into_iter()
        .find_map(|corpus| {
            let corpus: Value = serde_json::from_str(corpus).unwrap();
            let case = corpus["valid"]
                .as_array()
                .unwrap()
                .iter()
                .find(|case| case["name"] == name)?;
            Some(serde_json::to_vec(&case["document"]).unwrap())
        })
        .unwrap_or_else(|| panic!("no corpus case {name}"))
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
            WorkbenchAreaCommandCommit::PageOpened { .. } => "page-opened",
            WorkbenchAreaCommandCommit::ProcessesUpdated { .. } => "page-updated",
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

/// `command`, a split `content.move`, beside the Panel the corpus outcome names.
fn beside_landing(mut command: WorkbenchCommand) -> WorkbenchCommand {
    let WorkbenchAction::ContentMove {
        destination:
            WorkbenchContentMoveDestination::Split {
                target_panel_id, ..
            },
        ..
    } = &mut command.action
    else {
        panic!("{:?} is no split content.move", command.action);
    };
    let WorkbenchCommandOutcome::ContentMoved { panel_id, .. } = outcome("content-moved") else {
        panic!("content-moved is no content's move");
    };
    *target_panel_id = Some(panel_id);
    command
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
    // The corpus outcome names the source's Area of Tabs, where a new Tab without an Area lands.
    for (command, outcome_name, expected) in [
        (
            command("content-move-new-tab-bare"),
            "content-moved",
            "moved",
        ),
        (
            command("content-move-new-tab"),
            "content-moved",
            "incompatible",
        ),
        (command("content-move-split"), "content-moved", "moved"),
        // A split never lands in the Panel it splits beside.
        (
            beside_landing(command("content-move-split")),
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
            command("content-move-new-tab-bare"),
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
        (
            command("processes-open-ports"),
            "processes-opened",
            "page-opened",
        ),
        (
            command("processes-update"),
            "processes-updated",
            "page-updated",
        ),
        (
            command("processes-open-ports"),
            "processes-updated",
            "incompatible",
        ),
        (command("usage-open"), "usage-opened", "page-opened"),
        (command("usage-open"), "processes-opened", "incompatible"),
    ] {
        assert_eq!(
            classify(&command, outcome(outcome_name)),
            expected,
            "{outcome_name} answering {:?}",
            command.action
        );
    }
    // A commit that skips a revision answers some other change.
    let mut late = command("content-move-new-tab-bare");
    late.expected_revision = WorkbenchRevision::new(6);
    assert_eq!(classify(&late, outcome("content-moved")), "incompatible");
    // A split, or the floating window, that would leave the content where it stands changes nothing,
    // at the revision the command expected; a new Tab always moves it.
    for (name, expected) in [
        ("content-move-split", "unchanged"),
        ("content-move-float", "unchanged"),
        ("content-move-new-tab-bare", "incompatible"),
    ] {
        let command = command(name);
        let revision = command.expected_revision;
        assert_eq!(
            classify(&command, WorkbenchCommandOutcome::Unchanged { revision }),
            expected,
            "{name}"
        );
    }
    let split = command("content-move-split");
    let later = WorkbenchRevision::new(split.expected_revision.value() + 1);
    assert_eq!(
        classify(
            &split,
            WorkbenchCommandOutcome::Unchanged { revision: later }
        ),
        "incompatible"
    );
}

#[test]
fn only_a_page_that_was_there_opens_without_a_new_revision() {
    for (opening, opened, existing) in [
        (
            "processes-open-ports",
            "processes-opened",
            "processes-opened-existing",
        ),
        ("usage-open", "usage-opened", "usage-opened-existing"),
    ] {
        let mut opening = command(opening);
        opening.expected_revision = match outcome(existing) {
            WorkbenchCommandOutcome::ProcessesContentOpened { revision, .. }
            | WorkbenchCommandOutcome::UsageContentOpened { revision, .. } => revision,
            _ => panic!("{existing} opens no page"),
        };
        for (name, expected) in [(existing, "page-opened"), (opened, "incompatible")] {
            assert_eq!(classify(&opening, outcome(name)), expected, "{name}");
        }
    }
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
