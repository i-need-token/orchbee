//! The client half of the Tab close scenarios: a host's tests run it over their own composition
//! while their fake Server takes, loses, reads and settles the Close.

use super::super::{CloseStatusKind, DrawReceipt};
use super::{ComposedClient, TestResult, spin_with_draw};
use crate::{
    client_view::{ClientAction, ClientView},
    localization::{DisplayPhase, Locale, TerminalStatus},
    tui_hit_map::HitMapBuilder,
    tui_presentation::ModalPresentation,
    tui_render::render_terminal_shell,
    tui_theme::Theme,
};
use orchbee_workbench_protocol::WorkbenchRequestId;
use ratatui::{Terminal, backend::TestBackend};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{Receiver, SyncSender},
    },
    thread,
    time::Duration,
};

/// Paints one whole frame of `client` and settles what it showed.
fn draw(client: &mut impl ComposedClient) -> TestResult {
    let view = ClientView::new(120);
    let mut terminal = Terminal::new(TestBackend::new(120, 32))?;
    let mut receipt = DrawReceipt::default();
    terminal.draw(|frame| {
        receipt = render_terminal_shell(
            frame,
            &view,
            Locale::EnUs,
            Some(client.ui().view()),
            &Theme::terminal_native(),
            &mut HitMapBuilder::new(),
        );
    })?;
    client.after_close_draw(receipt);
    Ok(())
}

fn controlling(client: &impl ComposedClient) -> bool {
    client.ui().status() == TerminalStatus::Controlling
}

/// Asks to close the current Tab, paints the prompt and confirms it.
fn confirm_close(client: &mut impl ComposedClient) -> TestResult {
    client.apply_client_action(ClientAction::RequestCloseTab.into());
    draw(client)?;
    client.apply_client_action(ClientAction::ConfirmClose.into());
    Ok(())
}

fn recovered_status(client: &impl ComposedClient, expected: CloseStatusKind) -> bool {
    client
        .ui()
        .view()
        .close_status()
        .is_some_and(|status| status.status() == expected && !status.unavailable())
}

fn is_empty(client: &impl ComposedClient) -> bool {
    client.ui().view().phase() == DisplayPhase::Empty
}

fn tick_manual_gap(client: &mut impl ComposedClient) {
    for _ in 0..24 {
        client.tick();
        client.after_draw();
        thread::sleep(Duration::from_millis(10));
    }
}

/// The host's worker panics once its transport returned after the Close was handed to it; the
/// Server observes the Close in `saw_close` and sends its request in `submitted`.
pub(in crate::workbench_client) fn panic_after_close_handoff_preserves_uncertainty_after_exact_join(
    client: &mut impl ComposedClient,
    saw_close: &AtomicBool,
    submitted: &Receiver<WorkbenchRequestId>,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    client.apply_client_action(ClientAction::RequestCloseTab.into());
    let token = client.ui().view().close_confirmation().unwrap().token();
    client.after_close_draw(DrawReceipt::new(
        Some(ModalPresentation::Presented(token)),
        None,
    ));
    client.apply_client_action(ClientAction::ConfirmClose.into());
    assert!(spin_with_draw(client, |client| !client.connected()));
    assert!(saw_close.load(Ordering::SeqCst));
    let view = client.ui().view();
    let status = view
        .close_status()
        .expect("missing worker return cannot erase the possibly submitted Close");
    assert_eq!(status.status(), CloseStatusKind::AwaitingStatus);
    assert!(status.unavailable());
    let submitted = submitted.recv_timeout(Duration::from_secs(1))?;
    let (retained, canonical) = client
        .ui()
        .uncertain_close_identity()
        .expect("retain original uncertain exchange identity");
    assert_eq!(retained.request_id(), &submitted);
    assert!(
        canonical.is_none(),
        "submitted identity is not proof of canonical operation identity"
    );
    Ok(())
}

/// The first connection loses the Close the Server sends in `wire`; the recovery connection
/// reports a Close of another Tab than `tab`.
pub(in crate::workbench_client) fn recovery_rejects_foreign_target_without_adopting_its_operation(
    client: &mut impl ComposedClient,
    wire: &Receiver<WorkbenchRequestId>,
    tab: &str,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    confirm_close(client)?;
    assert!(spin_with_draw(client, |client| !client.connected()));
    let wire_id = wire.recv_timeout(Duration::from_secs(1))?;
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    assert!(client.connected());
    assert!(spin_with_draw(client, |client| !client.connected()));
    let (retained, canonical) = client.ui().uncertain_close_identity().unwrap();
    assert_eq!(retained.request_id(), &wire_id);
    assert_eq!(retained.target().tab_id().as_str(), tab);
    assert!(canonical.is_none());
    draw(client)?;
    client.apply_client_action(ClientAction::RequestCloseTab.into());
    assert!(client.ui().view().close_confirmation().is_none());
    Ok(())
}

/// The first connection loses the Close; the Server sends its request in `wire`, then the
/// request of the recovery connection's first status Read, which answers `NotClosing`.
pub(in crate::workbench_client) fn early_not_closing_preserves_uncertain_identity_until_explicit_read_resolves_it(
    client: &mut impl ComposedClient,
    wire: &Receiver<WorkbenchRequestId>,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    confirm_close(client)?;
    assert!(spin_with_draw(client, |client| !client.connected()));
    let wire_id = wire.recv_timeout(Duration::from_secs(1))?;
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    client.tick();
    let read_id = wire.recv_timeout(Duration::from_secs(1))?;
    assert!(
        spin_with_draw(client, |client| {
            client
                .ui()
                .settled_close_identity()
                .is_some_and(|key| key.request_id() == &read_id)
        }),
        "the exact NotClosing observation must semantically settle"
    );
    assert!(
        client
            .ui()
            .view()
            .close_status()
            .is_some_and(|status| status.unavailable()),
        "early NotClosing remains inconclusive"
    );
    assert!(client.connected());
    let (retained, canonical) = client
        .ui()
        .uncertain_close_identity()
        .expect("inconclusive Read cannot erase the submitted identity");
    assert_eq!(retained.request_id(), &wire_id);
    assert!(canonical.is_none());
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    assert!(spin_with_draw(client, |client| {
        recovered_status(client, CloseStatusKind::CleanupBlocked)
    }));
    assert!(
        client.ui().uncertain_close_identity().is_none(),
        "only validated canonical status resolves local uncertainty"
    );
    Ok(())
}

/// The recovery connection reads the lost Close as `Closed`; the Client reports in `ticked` once
/// it has ticked through its manual gap and waits for the Server in `gap` to have seen nothing
/// arrive meanwhile.
pub(in crate::workbench_client) fn status_only_closed_requires_a_new_drawn_manual_membership_transition_before_empty(
    client: &mut impl ComposedClient,
    ticked: &SyncSender<()>,
    gap: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    confirm_close(client)?;
    assert!(spin_with_draw(client, |client| !client.connected()));
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    assert!(spin_with_draw(client, |client| {
        recovered_status(client, CloseStatusKind::Closed)
    }));
    tick_manual_gap(client);
    ticked.send(())?;
    gap.recv_timeout(Duration::from_secs(1))?;
    assert!(!is_empty(client));
    draw(client)?;
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    assert!(spin_with_draw(client, |client| is_empty(client)));
    Ok(())
}

/// The Server accepts the Close and reads it `Closed`, but denies the Snapshot after it;
/// `ticked` and `gap` hold the manual gap as in the status-only scenario.
pub(in crate::workbench_client) fn failed_close_snapshot_retains_closed_and_manual_retry_uses_a_fresh_snapshot_id(
    client: &mut impl ComposedClient,
    ticked: &SyncSender<()>,
    gap: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    confirm_close(client)?;
    assert!(spin_with_draw(client, |client| {
        client.ui().view().close_status().is_some_and(|status| {
            status.status() == CloseStatusKind::Closed && status.unavailable()
        })
    }));
    tick_manual_gap(client);
    ticked.send(())?;
    gap.recv_timeout(Duration::from_secs(1))?;
    assert!(!is_empty(client));
    client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
    assert!(spin_with_draw(client, |client| is_empty(client)));
    Ok(())
}

/// The Server accepts the Close, reads it `Closed`, answers the Snapshot without the Tab and
/// reports in `done`.
pub(in crate::workbench_client) fn close_closed_snapshot_uses_exact_gone_and_installs_empty_without_another_terminal_call(
    client: &mut impl ComposedClient,
    done: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(client, controlling));
    confirm_close(client)?;
    assert!(
        spin_with_draw(client, |client| is_empty(client)),
        "Closed must complete canonical removal and Empty"
    );
    done.recv_timeout(Duration::from_secs(1))?;
    for _ in 0..10 {
        client.tick();
        client.after_draw();
    }
    assert!(is_empty(client));
    Ok(())
}
