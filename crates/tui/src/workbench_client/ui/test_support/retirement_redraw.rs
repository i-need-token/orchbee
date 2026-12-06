//! The client half of the poll-failure retirement scenario: a host's tests run it over their own
//! composition while their fake Server refuses the ready viewer's Poll.

use super::shell_frame::render_workbench_client;
use super::{ComposedClient, TestResult, spin_with_draw};
use crate::client_view::ClientView;
use crate::localization::TerminalStatus;
use crate::terminal_input::{InputDispatcher, dispatch_input};
use crate::workbench_client::mailbox::CommandMailbox;
use orchbee_client_server_protocol::Geometry;
use std::sync::mpsc::{Receiver, SyncSender};
use std::time::{Duration, Instant};
use std::{io, thread};

/// The Server serves a controlling frame, reports the ready viewer's Poll on `poll_reached`, and
/// refuses it once `release` lets it go; `mailbox` is the composition's worker mailbox. When
/// `refreshing`, the Navigator is open over the refresh; when `draw_before_tick`, the shell draws
/// the retirement before it next ticks. Geometry observation joins the failed worker, and the
/// retirement asks for exactly one redraw.
pub fn poll_failure_retirement_during_geometry_requests_one_redraw(
    workbench_client: &mut impl ComposedClient,
    mailbox: &CommandMailbox,
    geometry: Geometry,
    refreshing: bool,
    draw_before_tick: bool,
    poll_reached: &Receiver<()>,
    release: &SyncSender<()>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    poll_reached.recv_timeout(Duration::from_secs(2))?;
    assert!(!workbench_client.tick(), "unchanged Ready needs no redraw");
    let mut view = ClientView::new(120);
    if refreshing {
        dispatch_input(
            &mut InputDispatcher::default(),
            &mut view,
            b"\x02w",
            &mut *workbench_client,
            Instant::now(),
            |_, _| Ok::<(), io::Error>(()),
        )?;
    }
    let before = render_workbench_client(workbench_client, &view)?;
    if refreshing {
        assert!(before.contains("Refreshing"), "{before}");
    }
    workbench_client.after_draw();
    release.send(())?;
    let cutoff = Instant::now() + Duration::from_secs(2);
    while mailbox.is_closed().is_none() {
        assert!(
            Instant::now() < cutoff,
            "Poll failure must close the worker mailbox"
        );
        thread::yield_now();
    }

    // The real shell observes unchanged geometry before polling the session for redraw.
    workbench_client.observe_geometry(geometry);
    assert!(
        !workbench_client.connected(),
        "geometry observation joins the failed worker"
    );
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Unavailable);
    if draw_before_tick {
        render_workbench_client(workbench_client, &view)?;
        workbench_client.after_draw();
    }
    assert_eq!(
        workbench_client.tick(),
        !draw_before_tick,
        "retirement before tick needs one redraw unless already drawn"
    );
    let after = render_workbench_client(workbench_client, &view)?;
    assert_ne!(after, before);
    assert!(!after.contains("Refreshing"));
    assert!(after.contains("Terminal disconnected"), "{after}");
    if refreshing {
        assert!(after.contains("› * 1 initial_workspace"), "{after}");
        assert!(
            after.contains("Navigator · Esc return · Enter open"),
            "{after}"
        );
        assert!(
            after.contains(&crate::terminal_events::keys::host_label(
                "Esc / Ctrl+b w return  │  Enter open"
            )),
            "{after}"
        );
    } else {
        assert!(
            after.contains(&crate::terminal_events::keys::host_label(
                "Ctrl+b q / Ctrl+b d exit"
            )),
            "{after}"
        );
    }
    workbench_client.after_draw();
    assert!(
        !workbench_client.tick(),
        "the retirement redraw is consumed once"
    );
    Ok(())
}
