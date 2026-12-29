//! Peek pages beside the layout in their harmful orders: a profile a Peek page uses is never
//! deleted, a deleting profile takes no Peek page, a Temporary instance stays live while a Peek
//! page uses it, adopting an ended Peek page opens nothing, an adopted one keeps its machine and
//! profile, and no identity is given out twice.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use orchbee_workbench_protocol::{
    BrowserProfileName, PresentationBinding, ProtocolVersion, SessionId, TerminalId,
    WorkbenchAction, WorkbenchBrowserProfileId, WorkbenchMachineId, WorkbenchRejectionReason,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision,
    WorkbenchWebOpenDestination, WorkerId,
};

fn execute(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let command = orchbee_workbench_protocol::WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: authority.session_id().clone(),
        expected_revision: authority.snapshot().revision,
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

fn fixture() -> (WorkbenchAuthority, WorkbenchGrant) {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    (authority, grant)
}

fn url() -> WebContentUrl {
    WebContentUrl::parse("https://example.com/").unwrap()
}

fn client() -> WorkbenchClientId {
    WorkbenchClientId::parse(&identity(900)).unwrap()
}

fn peek(
    authority: &mut WorkbenchAuthority,
    choice: &WebContentProfileChoice,
) -> Result<(WorkbenchContentId, WebContentProfile), PeekRefusal> {
    authority.register_peek(client(), url(), WorkbenchPlacement::Local, choice, None)
}

fn open(
    authority: &WorkbenchAuthority,
    profile: WebContentProfileChoice,
    adopt: Option<WorkbenchContentId>,
) -> WorkbenchAction {
    let snapshot = authority.snapshot();
    WorkbenchAction::WebContentOpen {
        workspace_id: snapshot.navigation.workspaces[0].workspace_id.clone(),
        machine: WorkbenchPlacement::Local,
        profile,
        url: Some(url()),
        file_url: None,
        opener: None,
        adopt,
        destination: WorkbenchWebOpenDestination::NewTab {
            terminal_context_id: snapshot.terminal_contexts[0].terminal_context_id.clone(),
            index: None,
        },
    }
}

fn opened(outcome: &WorkbenchCommandOutcome) -> Option<&WorkbenchContentId> {
    match outcome {
        WorkbenchCommandOutcome::WebContentOpened {
            content_id,
            existing: false,
            ..
        } => Some(content_id),
        _ => None,
    }
}

#[test]
fn a_profile_a_peek_page_uses_is_never_deleted_and_a_deleting_one_takes_none() {
    let (mut authority, grant) = fixture();
    let name = BrowserProfileName::parse("Work").unwrap();
    let WorkbenchCommandOutcome::BrowserProfileCreated { profile_id, .. } = execute(
        &mut authority,
        &grant,
        10,
        WorkbenchAction::BrowserProfileCreate { name },
    ) else {
        panic!("a created profile")
    };
    let named = WebContentProfileChoice::Named {
        profile_id: profile_id.clone(),
    };
    let delete = |profile_id: &WorkbenchBrowserProfileId| WorkbenchAction::BrowserProfileDelete {
        profile_id: profile_id.clone(),
    };

    let (content_id, _) = peek(&mut authority, &named).unwrap();
    let outcome = execute(&mut authority, &grant, 11, delete(&profile_id));
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileInUse)
    );
    // The page host left: its Peek pages ended with it, so nothing uses the profile.
    assert!(authority.end_peeks());
    assert!(authority.peek_pages().next().is_none());
    assert!(matches!(
        execute(&mut authority, &grant, 12, delete(&profile_id)),
        WorkbenchCommandOutcome::BrowserProfileDeleting { .. }
    ));
    assert_eq!(
        peek(&mut authority, &named),
        Err(PeekRefusal::ProfileUnavailable)
    );
    // A Peek page moved to the deleting profile is refused as a page of the layout is.
    let (other, _) = peek(&mut authority, &WebContentProfileChoice::Default {}).unwrap();
    assert_ne!(other, content_id);
    let outcome = execute(
        &mut authority,
        &grant,
        13,
        WorkbenchAction::WebContentSetProfile {
            content_id: other,
            profile: named,
            leave_confirmed: false,
        },
    );
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ProfileUnavailable)
    );
}

#[test]
fn a_temporary_instance_stays_live_while_a_peek_page_uses_it() {
    let (mut authority, grant) = fixture();
    let (content_id, profile) = peek(
        &mut authority,
        &WebContentProfileChoice::Temporary { temporary_id: None },
    )
    .unwrap();
    let WebContentProfile::Temporary { temporary_id } = profile else {
        panic!("a new Temporary instance")
    };
    let shared = WebContentProfileChoice::Temporary {
        temporary_id: Some(temporary_id),
    };
    // A page opened from the Peek page shares its instance.
    let action = open(&authority, shared.clone(), None);
    let outcome = execute(&mut authority, &grant, 10, action);
    let page = opened(&outcome)
        .expect("a page sharing the instance")
        .clone();
    assert!(peek(&mut authority, &shared).is_ok());
    assert!(authority.end_peek(&content_id));
    // The page keeps the instance live after the Peek page ended...
    assert!(peek(&mut authority, &shared).is_ok());
    authority.end_peeks();
    let outcome = execute(
        &mut authority,
        &grant,
        11,
        WorkbenchAction::WebContentSetProfile {
            content_id: page,
            profile: WebContentProfileChoice::Default {},
            leave_confirmed: false,
        },
    );
    assert!(matches!(
        outcome,
        WorkbenchCommandOutcome::WebContentUpdated { .. }
    ));
    // ...and once no page uses it, it is gone.
    assert_eq!(
        peek(&mut authority, &shared),
        Err(PeekRefusal::ProfileUnavailable)
    );
}

#[test]
fn a_peek_page_enters_the_layout_once_under_its_identity() {
    let (mut authority, grant) = fixture();
    let default = WebContentProfileChoice::Default {};
    let (content_id, _) = peek(&mut authority, &default).unwrap();
    let before = authority.snapshot().clone();
    let local = execute(
        &mut authority,
        &grant,
        10,
        WorkbenchAction::WebContentSetMachine {
            content_id: content_id.clone(),
            machine: WorkbenchPlacement::Local,
            leave_confirmed: false,
        },
    );
    assert!(matches!(local, WorkbenchCommandOutcome::Unchanged { .. }));
    let machine = WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(4242)).unwrap());
    let moved = execute(
        &mut authority,
        &grant,
        11,
        WorkbenchAction::WebContentSetMachine {
            content_id: content_id.clone(),
            machine: machine.clone(),
            leave_confirmed: false,
        },
    );
    // It moved at a revision of its own, in a layout that stays as it was.
    let mut after = before.clone();
    after.revision = WorkbenchRevision::new(before.revision.value() + 1);
    assert_eq!(
        moved,
        WorkbenchCommandOutcome::WebContentUpdated {
            revision: after.revision
        }
    );
    assert_eq!(authority.snapshot(), &after);
    assert_eq!(authority.peek_pages().next().unwrap().1.machine, machine);

    let action = open(&authority, default.clone(), Some(content_id.clone()));
    let outcome = execute(&mut authority, &grant, 12, action);
    assert_eq!(opened(&outcome), Some(&content_id));
    assert!(authority.peek_pages().next().is_none());
    assert!(
        authority
            .web_pages()
            .any(|page| page.content_id == content_id)
    );
    // It entered once: adopting it again, or an ended Peek page, opens nothing.
    let action = open(&authority, default.clone(), Some(content_id.clone()));
    let outcome = execute(&mut authority, &grant, 13, action);
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ContentUnavailable)
    );
    let (ended, _) = peek(&mut authority, &default).unwrap();
    authority.end_peeks();
    let action = open(&authority, default.clone(), Some(ended.clone()));
    let outcome = execute(&mut authority, &grant, 14, action);
    assert_eq!(
        rejected(&outcome),
        Some(WorkbenchRejectionReason::ContentUnavailable)
    );
    // No identity is given out twice: a later page or Peek page takes a new one.
    let mut action = open(&authority, default.clone(), None);
    if let WorkbenchAction::WebContentOpen { url, .. } = &mut action {
        *url = Some(WebContentUrl::parse("https://example.org/").unwrap());
    }
    let outcome = execute(&mut authority, &grant, 15, action);
    let later = opened(&outcome).unwrap().clone();
    let (latest, _) = peek(&mut authority, &default).unwrap();
    for earlier in [&content_id, &ended] {
        assert!(*earlier < later && later < latest);
    }
}

#[test]
fn an_adopted_peek_page_keeps_its_machine_and_profile() {
    let (mut authority, grant) = fixture();
    let temporary = WebContentProfileChoice::Temporary { temporary_id: None };
    let (content_id, profile) = peek(&mut authority, &temporary).unwrap();
    let machine = WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(4242)).unwrap());
    execute(
        &mut authority,
        &grant,
        10,
        WorkbenchAction::WebContentSetMachine {
            content_id: content_id.clone(),
            machine: machine.clone(),
            leave_confirmed: false,
        },
    );
    // The request names the local machine and a new Temporary instance, as a window that cannot
    // name the Peek page's instance does; adopting moves that same instance.
    let action = open(&authority, temporary, Some(content_id.clone()));
    let outcome = execute(&mut authority, &grant, 11, action);
    assert_eq!(opened(&outcome), Some(&content_id));
    let page = authority
        .web_pages()
        .find(|page| page.content_id == content_id)
        .unwrap();
    assert_eq!((&page.machine, &page.profile), (&machine, &profile));
}
