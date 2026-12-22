//! The client half of the Workspace startup scenarios: a host's tests run it over their own
//! composition while their fake Server serves the Workspace and grants or refuses control.

use super::super::DisplayRetirement;
use super::shell_frame::{
    assert_ready_prefix_client, open_navigator, render_prefix_client, render_workbench_client,
};
use super::{ComposedClient, TestResult, spin, spin_with_draw};
use crate::{
    client_view::ClientView,
    localization::{Locale, TerminalStatus},
    workbench_state::CarrierFailure,
};
use orchbee_client_server_protocol::Geometry;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc::{Receiver, SyncSender},
};

/// The Server grants control when `controlling` and refuses it otherwise, serves the first
/// frame, and reports in `observed_resize` the controller's Resize to `changed_geometry`; a
/// composition that does not settle returns its status and phase.
pub fn workspace_geometry_changes_require_a_separate_controller_grant(
    workbench_client: &mut impl ComposedClient,
    controlling: bool,
    changed_geometry: Geometry,
    observed_resize: &Receiver<()>,
) -> TestResult {
    let expected = if controlling {
        TerminalStatus::Controlling
    } else {
        TerminalStatus::ReadOnly
    };
    if !spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == expected
    }) {
        let status = workbench_client.ui().status();
        let phase = Some(workbench_client.ui().view().phase());
        return Err(format!(
            "Workbench Client did not settle: controlling={controlling}, status={status:?}, phase={phase:?}"
        )
        .into());
    }
    let mut client_view = ClientView::new(120);
    let rendered = render_workbench_client(workbench_client, &client_view)?;
    assert!(rendered.contains(" initial_workspace"), "{rendered}");
    if !controlling {
        assert!(workbench_client.forward(b"never submitted").is_err());
        assert!(
            rendered.contains(&format!("initial_workspace · {}", Locale::EnUs.view_only())),
            "{rendered}"
        );
    }
    let prefixed = render_prefix_client(workbench_client, &client_view)?;
    assert_ready_prefix_client(workbench_client, &prefixed, 1, expected);
    open_navigator(&mut client_view);
    let navigator = render_workbench_client(workbench_client, &client_view)?;
    assert!(navigator.contains("* 1 initial_workspace"), "{navigator}");
    assert!(
        navigator.contains("Navigator · Esc return · Enter open"),
        "{navigator}"
    );
    assert!(
        navigator.contains(&crate::terminal_events::keys::host_label(
            "Esc / Ctrl+b w return  │  Enter open"
        )),
        "{navigator}"
    );
    workbench_client.observe_geometry(changed_geometry);
    if controlling {
        assert!(spin_with_draw(workbench_client, |_client| {
            observed_resize.try_recv().is_ok()
        }));
    }
    Ok(())
}

/// The Server refuses control, reports the first Poll in `received` and leaves it unanswered
/// until `release` fires; `expired` expires the host's operation clock.
pub fn workspace_snapshot_does_not_complete_or_reset_the_startup_deadline(
    workbench_client: &mut impl ComposedClient,
    received: &Receiver<()>,
    expired: &AtomicBool,
    release: &SyncSender<()>,
) -> TestResult {
    spin(workbench_client, |_client| received.try_recv().is_ok());
    assert!(workbench_client.ui().projection().is_some());
    assert!(!workbench_client.startup_draw_ready());
    expired.store(true, Ordering::SeqCst);
    release.send(())?;
    spin(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Unavailable
    });
    assert!(!workbench_client.startup_draw_ready());
    // The first failure stays: only a Poll was in flight, so nothing is in doubt.
    workbench_client
        .ui_mut()
        .close(CarrierFailure::OutcomeUnknown);
    assert_eq!(
        workbench_client.ui().view().retirement(),
        Some(DisplayRetirement::Unavailable)
    );
    workbench_client.ui_mut().close(CarrierFailure::Closed);
    assert_eq!(
        workbench_client.ui().view().retirement(),
        Some(DisplayRetirement::Unavailable)
    );
    Ok(())
}
