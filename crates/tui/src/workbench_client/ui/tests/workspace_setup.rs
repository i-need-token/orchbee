pub(in crate::workbench_client::ui) use super::super::test_support::workspace_setup::{
    finish_preparation, finish_preparation_with_directory, launched, place,
};
pub(in crate::workbench_client::ui) use super::super::test_support::{ready, ready_snapshot};
use super::super::*;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandLease, EventDeadline};
use crate::workbench_state::workspace_setup::SetupEdit;
use crate::workbench_state::workspace_setup::SetupResult;
use orchbee_client_exchange::workbench::workspace_setup::WorkbenchSetupCommit;
use orchbee_workbench_protocol::{
    Snapshot, TerminalContext, WorkbenchRevision, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    Workspace,
};
mod responsive;
mod sidebar;

fn submit_launch(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &TestClock,
    snapshot: &Snapshot,
) -> CommandLease {
    ui.apply_client_action(ClientAction::RequestWorkspaceCreate);
    finish_preparation(ui, mailbox, clock, snapshot, false);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("exact launch")
    };
    assert_eq!(
        mailbox.mark_setup_in_flight(&marker.0).unwrap(),
        MutationResult::Applied
    );
    lease
}

#[test]
fn workspace_ui_result_does_not_publish_new_location_until_exact_old_viewer_is_detached() {
    let (mut ui, mailbox, clock, snapshot) = ready(true);
    let old = ui.state.as_ref().unwrap().desired().unwrap().clone();
    let lease = submit_launch(&mut ui, &mailbox, &clock, &snapshot);
    let (committed, receipt) = launched(&snapshot, &lease);
    let wait = place(&mailbox, &clock, &lease, receipt, committed);
    ui.tick();
    let Some(UiReply::Refresh(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("cleanup reply");
    };
    let RefreshDecision::Cleanup(cleanup) = settlement.decision() else {
        panic!("must detach");
    };
    assert_eq!(cleanup.old(), &old);
    assert_eq!(ui.view().active_context_position(), Some(1));
    assert_eq!(
        ui.view().setup_status(),
        Some(SetupStatus::CommittedNeedRefresh)
    );
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::MembershipDetached {
                cleanup: cleanup.clone(),
                detached: old.anchor().clone(),
            },
            EventDeadline::TotalCleanup(cleanup.deadlines().total()),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    let Some(UiReply::Membership(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("atomic membership install");
    };
    assert!(matches!(
        settlement.decision(),
        RefreshDecision::AttachRecovered(_)
    ));
    assert_eq!(ui.view().active_context_position(), Some(2));
    assert_ne!(ui.view().phase(), DisplayPhase::Ready);
    assert!(!ui.view().workspace_directory_unconfigured());
    assert!(ui.view().setup_draft().is_none());
    mailbox.finish_lease(lease).unwrap();
}

#[test]
fn a_launch_lands_with_the_file_bar_the_server_placed_for_the_new_workspace() {
    use orchbee_workbench_protocol::{
        FileBarSide, WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkspaceLayout,
    };
    let (mut ui, mailbox, clock, snapshot) = ready(true);
    let lease = submit_launch(&mut ui, &mailbox, &clock, &snapshot);
    let (mut committed, receipt) = launched(&snapshot, &lease);
    // A File Bar set to the left gives the new Workspace a layout of its own.
    let created = committed.navigation.workspaces.last_mut().unwrap();
    let identity = |value: u128| format!("{value:032x}");
    created.layout = Some(WorkspaceLayout::single(
        created.terminal_context_id.clone(),
        WorkbenchAreaId::parse(&identity(281)).unwrap(),
        FileBarSide::Left,
        WorkbenchAreaSplitId::parse(&identity(282)).unwrap(),
        [
            WorkbenchAreaSlotId::parse(&identity(283)).unwrap(),
            WorkbenchAreaSlotId::parse(&identity(284)).unwrap(),
        ],
    ));
    let wait = place(&mailbox, &clock, &lease, receipt, committed);
    ui.tick();
    let Some(UiReply::Refresh(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("launch refresh");
    };
    assert!(
        matches!(settlement.decision(), RefreshDecision::Cleanup(_)),
        "the launch lands instead of retiring the window"
    );
    assert!(ui.retirement_failure.is_none());
    mailbox.finish_lease(lease).unwrap();
}

#[test]
fn newer_refused_focus_intent_keeps_current_context_when_a_launch_result_arrives() {
    let (mut ui, mailbox, clock, snapshot) = ready(false);
    let source = ui.state.as_ref().unwrap().cache().location().clone();
    let desired = ui.state.as_ref().unwrap().desired().cloned();
    let focus = ui.state.as_ref().unwrap().focus_pane_ref();
    let lease = submit_launch(&mut ui, &mailbox, &clock, &snapshot);
    let (committed, receipt) = launched(&snapshot, &lease);
    ui.apply_client_action(ClientAction::SelectNextContext);
    assert_eq!(ui.state.as_ref().unwrap().cache().location(), &source);
    let wait = place(&mailbox, &clock, &lease, receipt, committed.clone());
    ui.tick();
    let Some(UiReply::Refresh(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("launch refresh")
    };
    assert_eq!(settlement.decision(), &RefreshDecision::Continue);
    assert_eq!(
        ui.state.as_ref().unwrap().cache().canonical_snapshot(),
        &committed
    );
    assert_eq!(ui.state.as_ref().unwrap().cache().location(), &source);
    assert_eq!(ui.state.as_ref().unwrap().desired(), desired.as_ref());
    assert_eq!(ui.state.as_ref().unwrap().focus_pane_ref(), focus);
    assert_eq!(
        ui.view().setup_status(),
        Some(SetupStatus::WorkspaceCreated)
    );
    assert!(ui.view().setup_draft().is_none());
    assert!(!ui.take_project_quick_terminal_entry());
    mailbox.finish_lease(lease).unwrap();
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn suspended_setup_submit_is_consumed_until_the_same_surface_is_drawn_again() {
    use orchbee_workbench_protocol::{TabConfiguration, TabGroupColor, WorkbenchTabGroupLabel};

    let (mut ui, mailbox, _clock, _snapshot) = ready(false);
    let intent = {
        let state = ui.state.as_ref().unwrap();
        crate::workbench_state::workspace_setup::SetupIntent::TabGroupName(Box::new(
            TabConfiguration::CreateGroup {
                tab_id: state.cache().tabs()[0].tab_id().clone(),
                label: WorkbenchTabGroupLabel::parse("Preserved").unwrap(),
                color: TabGroupColor::Blue,
            },
        ))
    };
    let token = ui.state.as_mut().unwrap().open_setup_draft(intent).unwrap();
    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    assert!(ui.edit_setup_draft(token, SetupEdit::Append(" value")));
    let before = ui.view().setup_draft().unwrap().text().to_owned();

    ui.after_setup_draw(Some(ModalPresentation::NotPresented));
    let suspended = ui.view().setup_draft().unwrap();
    assert_eq!(suspended.token(), token);
    assert_eq!(
        suspended.presentation(),
        crate::tui_presentation::PresentationPhase::Suspended
    );
    assert!(ui.edit_setup_draft(token, SetupEdit::Append(" hidden")));
    assert_eq!(
        ui.submit_setup_draft(token),
        ClientActionDisposition::KeepNavigator
    );
    assert_eq!(ui.view().setup_draft().unwrap().text(), before);
    assert!(mailbox.try_recv().unwrap().is_none());

    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    assert!(ui.edit_setup_draft(token, SetupEdit::Append(" resumed")));
    // The first edit replaced the selected prefill; later ones append.
    assert_eq!(ui.view().setup_draft().unwrap().text(), " value resumed");
}

#[test]
fn setup_capture_claim_tracks_presence_while_context_requires_a_live_frame() {
    use orchbee_workbench_protocol::{TabConfiguration, TabGroupColor, WorkbenchTabGroupLabel};

    let intent = |ui: &WorkbenchClientUi| {
        let state = ui.state.as_ref().unwrap();
        crate::workbench_state::workspace_setup::SetupIntent::TabGroupName(Box::new(
            TabConfiguration::CreateGroup {
                tab_id: state.cache().tabs()[0].tab_id().clone(),
                label: WorkbenchTabGroupLabel::parse("Capture").unwrap(),
                color: TabGroupColor::Blue,
            },
        ))
    };

    let (mut ui, _mailbox, _clock, _snapshot) = ready(false);
    assert!(!ui.view().setup_capture_claim());
    assert!(!ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());

    let request = intent(&ui);
    let token = ui
        .state
        .as_mut()
        .unwrap()
        .open_setup_draft(request)
        .unwrap();
    assert!(ui.view().setup_capture_claim());
    assert!(ui.setup_capture_claim());
    assert!(ui.view().setup_input_context().is_none());
    assert!(ui.setup_input_context().is_none());

    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    let context = ui.view().setup_input_context().unwrap();
    assert_eq!(context.token(), token);
    assert_eq!(ui.setup_input_context().unwrap().token(), token);

    ui.after_setup_draw(None);
    assert!(ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());
    assert_eq!(
        ui.view().setup_draft().unwrap().presentation(),
        crate::tui_presentation::PresentationPhase::Admitted
    );

    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    ui.after_setup_draw(Some(ModalPresentation::NotPresented));
    assert!(ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());
    assert_eq!(
        ui.view().setup_draft().unwrap().presentation(),
        crate::tui_presentation::PresentationPhase::Suspended
    );

    ui.cancel_setup_draft(token);
    assert!(!ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());

    let request = intent(&ui);
    let _token = ui
        .state
        .as_mut()
        .unwrap()
        .open_setup_draft(request)
        .unwrap();
    assert!(ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());
    ui.after_setup_draw(Some(ModalPresentation::NotPresented));
    assert!(!ui.setup_capture_claim());
    assert!(ui.setup_input_context().is_none());
}
