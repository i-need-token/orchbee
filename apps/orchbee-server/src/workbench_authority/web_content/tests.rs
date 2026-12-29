//! `content.web.open`, `content.web.set-machine` and `content.web.set-profile`: a page's address
//! names a host, `beside` follows the layout's split structure around the caller and falls back to
//! a new Tab after the caller's when the layout takes no further Area, the same page of the Area a
//! page would join opens nothing, and a Temporary instance lives only while a page uses it.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use orchbee_workbench_protocol::{
    AreaSlot, PresentationBinding, ProtocolVersion, SessionId, TerminalId, WebContentUrl,
    WorkbenchAction, WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchCommand,
    WorkbenchMachineId, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchSplitRatio, WorkerId,
};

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

/// An authority whose Workspace, without a layout, shows one Area of one terminal Tab.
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

fn open(
    authority: &WorkbenchAuthority,
    machine: WorkbenchPlacement,
    profile: WebContentProfileChoice,
    url: Option<&str>,
    destination: WorkbenchWebOpenDestination,
) -> WorkbenchAction {
    WorkbenchAction::WebContentOpen {
        workspace_id: authority.projection.snapshot().navigation.workspaces[0]
            .workspace_id
            .clone(),
        machine,
        profile,
        url: url.map(|url| WebContentUrl::parse(url).unwrap()),
        file_url: None,
        opener: None,
        adopt: None,
        destination,
    }
}

/// Where a new page went: its Panel's place, how it was shown and why it fell back.
#[derive(Debug)]
struct Shown {
    content_id: WorkbenchContentId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    placed: Option<WebContentPlacement>,
    fallback: Option<WebContentPlacementFallback>,
}

impl Shown {
    fn beside(&self) -> WorkbenchWebOpenDestination {
        WorkbenchWebOpenDestination::Beside {
            terminal_context_id: self.terminal_context_id.clone(),
            tab_id: self.tab_id.clone(),
            panel_id: self.panel_id.clone(),
        }
    }
}

fn shown(outcome: WorkbenchCommandOutcome) -> Shown {
    let WorkbenchCommandOutcome::WebContentOpened {
        content_id,
        terminal_context_id,
        tab_id,
        panel_id,
        placed,
        fallback,
        ..
    } = outcome
    else {
        panic!("expected an opened page: {outcome:?}")
    };
    Shown {
        content_id,
        terminal_context_id,
        tab_id,
        panel_id,
        placed,
        fallback,
    }
}

/// The caller: the fixture's terminal Panel.
fn terminal(authority: &WorkbenchAuthority) -> Shown {
    let context = &authority.projection.snapshot().terminal_contexts[0];
    let tab = &context.tabs[0];
    Shown {
        content_id: WorkbenchContentId::parse(&identity(1)).unwrap(),
        terminal_context_id: context.terminal_context_id.clone(),
        tab_id: tab.tab_id.clone(),
        panel_id: tab.root.panels()[0].panel_id.clone(),
        placed: None,
        fallback: None,
    }
}

fn tab_ids(
    authority: &WorkbenchAuthority,
    context: &WorkbenchTerminalContextId,
) -> Vec<WorkbenchTabId> {
    authority
        .projection
        .snapshot()
        .terminal_contexts
        .iter()
        .find(|candidate| &candidate.terminal_context_id == context)
        .unwrap()
        .tabs
        .iter()
        .map(|tab| tab.tab_id.clone())
        .collect()
}

const DOCS: Option<&str> = Some("https://example.com/docs");

#[test]
fn beside_a_docked_caller_joins_the_area_on_its_right_or_opens_one() {
    let (mut authority, grant) = fixture();
    let caller = terminal(&authority);
    let default = || WebContentProfileChoice::Default {};
    // Without a layout the Area has only the File Bar on its right: a new Area opens beside it,
    // first making the layout explicit.
    let cursor = authority.last_identity;
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        DOCS,
        caller.beside(),
    );
    let area = shown(execute(&mut authority, &grant, 10, action));
    assert_eq!(area.placed, Some(WebContentPlacement::NewArea));
    assert_ne!(area.terminal_context_id, caller.terminal_context_id);
    assert_eq!(authority.last_identity, cursor + 11);
    let layout = authority.projection.snapshot().navigation.workspaces[0]
        .layout
        .clone()
        .unwrap();
    assert_eq!(
        right_area(&layout.root, &caller.terminal_context_id),
        Some(&area.terminal_context_id)
    );

    // That Area now stands right of the caller's, so the next page is a new Tab at its end.
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        None,
        caller.beside(),
    );
    let joined = shown(execute(&mut authority, &grant, 11, action));
    assert_eq!(joined.placed, Some(WebContentPlacement::NewTab));
    assert_eq!(
        tab_ids(&authority, &area.terminal_context_id),
        [area.tab_id.clone(), joined.tab_id.clone()]
    );

    // The same address on the same machine and profile is the page already there; a blank page
    // or another machine is not.
    let revision = authority.projection.snapshot().revision;
    let cursor = authority.last_identity;
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        DOCS,
        caller.beside(),
    );
    let outcome = execute(&mut authority, &grant, 12, action);
    assert!(matches!(
        &outcome,
        WorkbenchCommandOutcome::WebContentOpened { content_id, existing: true, placed: None, revision: at, .. }
            if content_id == &area.content_id && *at == revision
    ));
    assert_eq!(authority.last_identity, cursor);
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        None,
        caller.beside(),
    );
    assert_eq!(
        shown(execute(&mut authority, &grant, 13, action)).placed,
        Some(WebContentPlacement::NewTab)
    );
    let remote = WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(7)).unwrap());
    let action = open(&authority, remote, default(), DOCS, caller.beside());
    assert_eq!(
        shown(execute(&mut authority, &grant, 14, action)).placed,
        Some(WebContentPlacement::NewTab)
    );

    // The new Area's own pages have only the File Bar on their right.
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        DOCS,
        area.beside(),
    );
    assert_eq!(
        shown(execute(&mut authority, &grant, 15, action)).placed,
        Some(WebContentPlacement::NewArea)
    );
}

#[test]
fn beside_a_docked_area_walks_up_to_the_split_that_holds_it_on_its_left() {
    let context = |id| WorkbenchTerminalContextId::parse(&identity(id)).unwrap();
    let area = |id| AreaNode::Tabs {
        terminal_context_id: context(id),
    };
    let file_bar = || AreaNode::FileBar {
        area_id: WorkbenchAreaId::parse(&identity(90)).unwrap(),
    };
    let slot = |node| AreaSlot {
        node,
        slot_id: WorkbenchAreaSlotId::parse(&identity(91)).unwrap(),
    };
    let split = |orientation, first, second| AreaNode::Split {
        children: Box::new([slot(first), slot(second)]),
        orientation,
        split_id: WorkbenchAreaSplitId::parse(&identity(92)).unwrap(),
        ratio: WorkbenchSplitRatio::default(),
    };
    let beside = |root: &AreaNode, caller| right_area(root, &context(caller)).cloned();
    let (across, stacked) = (PanelOrientation::Horizontal, PanelOrientation::Vertical);

    // [[A | B] | C]: the split of A and B holds B on its right, so the one above decides.
    let layout = split(across, split(across, area(1), area(2)), area(3));
    assert_eq!(beside(&layout, 2), Some(context(3)));
    assert_eq!(beside(&layout, 1), Some(context(2)));
    assert_eq!(beside(&layout, 3), None);
    // A split above or below passes the question up, and the right side's first Area of Tabs in
    // reading order answers it.
    let layout = split(
        across,
        split(stacked, area(1), area(2)),
        split(stacked, file_bar(), area(3)),
    );
    assert_eq!(beside(&layout, 2), Some(context(3)));
    // The nearest split that holds the caller on its left decides, even with only the File Bar on
    // its right.
    let layout = split(across, split(across, area(1), file_bar()), area(3));
    assert_eq!(beside(&layout, 1), None);
}

#[test]
fn a_page_address_must_name_a_host_a_page_can_load() {
    let (mut authority, grant) = fixture();
    let context = terminal(&authority).terminal_context_id;
    for (id, url, loads) in [
        (10, "http://localhost:5173/", true),
        (11, "https://user:secret@example.com:8443/a?b#c", true),
        (12, "http://[::1]:5173/", true),
        (13, "http://127.0.0.1:/", true),
        (14, "http://:5173/", false),
        (15, "http://user@/", false),
        (16, "http://local<host>/", false),
        (17, "http://localhost:65536/", false),
        (18, "http://localhost:51:73/", false),
        (19, "http://[::1/", false),
    ] {
        let action = open(
            &authority,
            WorkbenchPlacement::Local,
            WebContentProfileChoice::Default {},
            Some(url),
            WorkbenchWebOpenDestination::NewTab {
                terminal_context_id: context.clone(),
                index: None,
            },
        );
        let outcome = execute(&mut authority, &grant, id, action);
        assert_eq!(
            matches!(
                outcome,
                WorkbenchCommandOutcome::Rejected {
                    reason: WorkbenchRejectionReason::UrlInvalid,
                    ..
                }
            ),
            !loads,
            "{url}: {outcome:?}"
        );
    }
}

#[test]
fn beside_a_floating_caller_splits_its_panel_then_opens_tabs_after_its_tab() {
    let (mut authority, grant) = fixture();
    let default = || WebContentProfileChoice::Default {};
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        DOCS,
        WorkbenchWebOpenDestination::Float { raised: false },
    );
    let float = shown(execute(&mut authority, &grant, 10, action));
    assert_eq!(float.placed, Some(WebContentPlacement::Float));

    // Nothing stands right of the floating Panel, so the page splits it.
    let cursor = authority.last_identity;
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        None,
        float.beside(),
    );
    let split = shown(execute(&mut authority, &grant, 11, action));
    assert_eq!(split.placed, Some(WebContentPlacement::Split));
    assert_eq!(
        (&split.terminal_context_id, &split.tab_id),
        (&float.terminal_context_id, &float.tab_id)
    );
    assert_eq!(authority.last_identity, cursor + 5);

    // Now the split's page stands right of it: the next page is a new Tab right after its Tab.
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        None,
        float.beside(),
    );
    let after = shown(execute(&mut authority, &grant, 12, action));
    assert_eq!(after.placed, Some(WebContentPlacement::NewTab));
    assert_eq!(
        tab_ids(&authority, &float.terminal_context_id),
        [float.tab_id.clone(), after.tab_id.clone()]
    );
    // From the right Panel, nothing stands further right.
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        default(),
        None,
        split.beside(),
    );
    assert_eq!(
        shown(execute(&mut authority, &grant, 13, action)).placed,
        Some(WebContentPlacement::Split)
    );
}

#[test]
fn a_split_page_stands_on_the_side_it_names() {
    let (mut authority, grant) = fixture();
    let caller = terminal(&authority);
    let split = |direction| WorkbenchWebOpenDestination::Split {
        terminal_context_id: caller.terminal_context_id.clone(),
        tab_id: caller.tab_id.clone(),
        panel_id: caller.panel_id.clone(),
        direction,
    };
    let mut open_at = |request, direction| {
        let action = open(
            &authority,
            WorkbenchPlacement::Local,
            WebContentProfileChoice::Default {},
            None,
            split(direction),
        );
        let page = shown(execute(&mut authority, &grant, request, action));
        assert_eq!(page.placed, Some(WebContentPlacement::Split));
        assert_eq!(page.tab_id, caller.tab_id);
        page.panel_id
    };
    let left = open_at(10, WorkbenchPanelSplitDirection::Left);
    let below = open_at(11, WorkbenchPanelSplitDirection::Below);
    let root = &authority.projection.snapshot().terminal_contexts[0].tabs[0].root;
    let order = root
        .panels()
        .iter()
        .map(|panel| panel.panel_id.clone())
        .collect::<Vec<_>>();
    assert_eq!(order, [left, caller.panel_id.clone(), below]);
}

#[test]
fn a_beside_page_falls_back_to_a_new_tab_after_the_callers_when_no_area_fits() {
    let (mut authority, grant) = fixture();
    let mut caller = terminal(&authority);
    // Each page beside the newest Area docks one level deeper, until the tree reaches its depth.
    for id in 10..40 {
        let action = open(
            &authority,
            WorkbenchPlacement::Local,
            WebContentProfileChoice::Default {},
            None,
            caller.beside(),
        );
        let page = shown(execute(&mut authority, &grant, id, action));
        if page.placed == Some(WebContentPlacement::NewArea) {
            caller = page;
            continue;
        }
        assert_eq!(page.placed, Some(WebContentPlacement::NewTab));
        assert_eq!(page.fallback, Some(WebContentPlacementFallback::AreaLimit));
        assert_eq!(page.terminal_context_id, caller.terminal_context_id);
        assert_eq!(
            tab_ids(&authority, &caller.terminal_context_id),
            [caller.tab_id.clone(), page.tab_id.clone()]
        );
        return;
    }
    panic!("the layout took every Area");
}

#[test]
fn a_temporary_instance_is_shared_only_while_a_page_uses_it() {
    let (mut authority, grant) = fixture();
    let context = terminal(&authority).terminal_context_id;
    let new_tab = || WorkbenchWebOpenDestination::NewTab {
        terminal_context_id: context.clone(),
        index: None,
    };
    let temporary = |temporary_id| WebContentProfileChoice::Temporary { temporary_id };
    let profile = |authority: &WorkbenchAuthority, content_id: &WorkbenchContentId| {
        authority
            .projection
            .snapshot()
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
            .find_map(|panel| {
                panel
                    .content
                    .web()
                    .filter(|web| &web.content_id == content_id)
            })
            .unwrap()
            .profile
            .clone()
    };

    // A new instance takes an identity of its own, and is never a page already there.
    let cursor = authority.last_identity;
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        temporary(None),
        DOCS,
        new_tab(),
    );
    let first = shown(execute(&mut authority, &grant, 10, action));
    assert_eq!(authority.last_identity, cursor + 4);
    let WebContentProfile::Temporary { temporary_id } = profile(&authority, &first.content_id)
    else {
        panic!("a Temporary page")
    };
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        temporary(None),
        DOCS,
        new_tab(),
    );
    let second = shown(execute(&mut authority, &grant, 11, action));
    assert_ne!(
        profile(&authority, &second.content_id),
        profile(&authority, &first.content_id)
    );
    // The live instance shares the first page's logins, so the same address is that page.
    let action = open(
        &authority,
        WorkbenchPlacement::Local,
        temporary(Some(temporary_id.clone())),
        DOCS,
        new_tab(),
    );
    assert!(matches!(
        execute(&mut authority, &grant, 12, action),
        WorkbenchCommandOutcome::WebContentOpened { content_id, existing: true, .. }
            if content_id == first.content_id
    ));

    let set_profile =
        |content_id: &WorkbenchContentId, profile| WorkbenchAction::WebContentSetProfile {
            content_id: content_id.clone(),
            profile,
            leave_confirmed: false,
        };
    let action = set_profile(&second.content_id, temporary(Some(temporary_id.clone())));
    assert!(matches!(
        execute(&mut authority, &grant, 13, action),
        WorkbenchCommandOutcome::WebContentUpdated { .. }
    ));
    let action = set_profile(&second.content_id, temporary(Some(temporary_id.clone())));
    assert!(matches!(
        execute(&mut authority, &grant, 14, action),
        WorkbenchCommandOutcome::Unchanged { .. }
    ));
    // Once no page uses the instance, it is gone for good.
    for (id, content_id) in [(15, &first.content_id), (16, &second.content_id)] {
        let action = set_profile(content_id, WebContentProfileChoice::Default {});
        assert!(matches!(
            execute(&mut authority, &grant, id, action),
            WorkbenchCommandOutcome::WebContentUpdated { .. }
        ));
    }
    let action = set_profile(&first.content_id, temporary(Some(temporary_id)));
    assert!(matches!(
        execute(&mut authority, &grant, 17, action),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ProfileUnavailable,
            ..
        }
    ));

    let set_machine = |content_id: &WorkbenchContentId| WorkbenchAction::WebContentSetMachine {
        content_id: content_id.clone(),
        machine: WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(7)).unwrap()),
        leave_confirmed: false,
    };
    assert!(matches!(
        execute(&mut authority, &grant, 18, set_machine(&first.content_id)),
        WorkbenchCommandOutcome::WebContentUpdated { .. }
    ));
    assert!(matches!(
        execute(&mut authority, &grant, 19, set_machine(&first.content_id)),
        WorkbenchCommandOutcome::Unchanged { .. }
    ));
    // A terminal's identity names no page.
    let terminal = authority.projection.snapshot().terminal_contexts[0].tabs[0]
        .root
        .panels()[0]
        .content
        .identity()
        .to_owned();
    let terminal = WorkbenchContentId::parse(&terminal).unwrap();
    assert!(matches!(
        execute(&mut authority, &grant, 20, set_machine(&terminal)),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));
}
