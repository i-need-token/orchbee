//! Profile deletion in every order: a profile a page uses is never marked or removed, completion
//! comes only after a delete, a deleting profile takes no page and keeps its name until it leaves,
//! and asking again while it is deleting changes nothing.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{
    WorkbenchAuthority, WorkbenchGrant, WorkbenchReadOrNavigationRequest,
};
use orchbee_workbench_protocol::{
    PresentationBinding, ProtocolVersion, SessionId, TerminalId, WebContentUrl, WorkbenchAction,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchWebOpenDestination, WorkerId,
};

#[test]
fn a_profile_a_page_uses_is_never_marked_or_removed() {
    let standings = [Standing::Absent, Standing::Listed, Standing::Deleting];
    let events = [Event::Delete, Event::DeleteComplete];
    for standing in standings {
        for event in events {
            for in_use in [false, true] {
                let answer = step(standing, event, in_use);
                if in_use {
                    assert!(
                        !matches!(answer, Ok(Step::MarkDeleting | Step::Remove)),
                        "{standing:?} {event:?} took a used profile"
                    );
                }
                let expected = match (standing, event) {
                    (Standing::Absent, _) | (Standing::Listed, Event::DeleteComplete) => {
                        Err(WorkbenchRejectionReason::ProfileUnavailable)
                    }
                    (Standing::Deleting, Event::Delete) => Ok(Step::AskAgain),
                    _ if in_use => Err(WorkbenchRejectionReason::ProfileInUse),
                    (Standing::Listed, Event::Delete) => Ok(Step::MarkDeleting),
                    (Standing::Deleting, Event::DeleteComplete) => Ok(Step::Remove),
                };
                assert_eq!(answer, expected, "{standing:?} {event:?} in use {in_use}");
            }
        }
    }
}

fn execute(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: authority.session_id().clone(),
        expected_revision: authority.projection.snapshot().revision,
        action,
    };
    let request =
        WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command)).unwrap();
    let WorkbenchResponse::Command(result) = authority.execute(Some(grant), request) else {
        panic!("a command result")
    };
    result.outcome
}

fn rejected(outcome: &WorkbenchCommandOutcome) -> Option<WorkbenchRejectionReason> {
    match outcome {
        WorkbenchCommandOutcome::Rejected { reason, .. } => Some(*reason),
        _ => None,
    }
}

#[test]
fn deleting_a_profile_waits_for_its_pages_and_the_page_host() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    let snapshot = authority.projection.snapshot();
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let context = snapshot.terminal_contexts[0].terminal_context_id.clone();
    let name = |name: &str| BrowserProfileName::parse(name).unwrap();
    let create = |name| WorkbenchAction::BrowserProfileCreate { name };
    let delete = |profile_id: &WorkbenchBrowserProfileId| WorkbenchAction::BrowserProfileDelete {
        profile_id: profile_id.clone(),
    };
    let complete =
        |profile_id: &WorkbenchBrowserProfileId| WorkbenchAction::BrowserProfileDeleteComplete {
            profile_id: profile_id.clone(),
        };
    let open = |profile_id: &WorkbenchBrowserProfileId| WorkbenchAction::WebContentOpen {
        workspace_id: workspace_id.clone(),
        machine: WorkbenchPlacement::Local,
        profile: WebContentProfileChoice::Named {
            profile_id: profile_id.clone(),
        },
        url: Some(WebContentUrl::parse("https://example.com/").unwrap()),
        file_url: None,
        opener: None,
        adopt: None,
        destination: WorkbenchWebOpenDestination::NewTab {
            terminal_context_id: context.clone(),
            index: None,
        },
    };
    let set_profile =
        |content_id: &WorkbenchContentId, profile| WorkbenchAction::WebContentSetProfile {
            content_id: content_id.clone(),
            profile,
            leave_confirmed: false,
        };

    let WorkbenchCommandOutcome::BrowserProfileCreated { profile_id, .. } =
        execute(&mut authority, &grant, 10, create(name("Work")))
    else {
        panic!("a created profile")
    };
    // Names differ in more than case.
    let outcome = execute(&mut authority, &grant, 11, create(name("WORK")));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileNameTaken)
    );
    // Completion comes only after a delete.
    let outcome = execute(&mut authority, &grant, 12, complete(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );

    let WorkbenchCommandOutcome::WebContentOpened { content_id, .. } =
        execute(&mut authority, &grant, 13, open(&profile_id))
    else {
        panic!("a page with the profile")
    };
    let outcome = execute(&mut authority, &grant, 14, delete(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileInUse)
    );
    let action = set_profile(&content_id, WebContentProfileChoice::Default {});
    assert!(matches!(
        execute(&mut authority, &grant, 15, action),
        WorkbenchCommandOutcome::WebContentUpdated { .. }
    ));
    assert!(matches!(
        execute(&mut authority, &grant, 16, delete(&profile_id)),
        WorkbenchCommandOutcome::BrowserProfileDeleting { .. }
    ));

    // A deleting profile takes no page, and keeps its name until it leaves.
    let outcome = execute(&mut authority, &grant, 17, open(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );
    let named = WebContentProfileChoice::Named {
        profile_id: profile_id.clone(),
    };
    let outcome = execute(&mut authority, &grant, 18, set_profile(&content_id, named));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );
    let outcome = execute(&mut authority, &grant, 19, create(name("work")));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileNameTaken)
    );
    // Asking again changes nothing.
    let revision = authority.projection.snapshot().revision;
    assert!(matches!(
        execute(&mut authority, &grant, 20, delete(&profile_id)),
        WorkbenchCommandOutcome::BrowserProfileDeleting { revision: at } if at == revision
    ));

    assert!(matches!(
        execute(&mut authority, &grant, 21, complete(&profile_id)),
        WorkbenchCommandOutcome::BrowserProfileDeleted { .. }
    ));
    assert!(
        authority
            .projection
            .snapshot()
            .navigation
            .browser_profiles
            .is_empty()
    );
    let outcome = execute(&mut authority, &grant, 22, complete(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );
    let outcome = execute(&mut authority, &grant, 23, delete(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );
    assert!(matches!(
        execute(&mut authority, &grant, 24, create(name("work"))),
        WorkbenchCommandOutcome::BrowserProfileCreated { .. }
    ));

    // The catalog stops at its bound.
    for id in 1..MAXIMUM_BROWSER_PROFILES {
        let outcome = execute(
            &mut authority,
            &grant,
            100 + id as u128,
            create(name(&format!("p{id}"))),
        );
        assert!(matches!(
            outcome,
            WorkbenchCommandOutcome::BrowserProfileCreated { .. }
        ));
    }
    let outcome = execute(&mut authority, &grant, 99, create(name("one more")));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ResourceLimit)
    );
}
