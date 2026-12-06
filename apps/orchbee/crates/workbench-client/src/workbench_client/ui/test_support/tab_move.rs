//! The client half of the Move Tab keys' scenario: a host's tests run it over their own composition
//! while their fake Server configures the Tabs as the command asks.

use super::shell_frame::{assert_ready_prefix_client, render_prefix_client};
use super::{ComposedClient, TestResult, spin_with_draw};
use crate::{
    client_view::ClientView,
    localization::TerminalStatus,
    terminal_input::{InputDispatcher, TerminalInputPort, dispatch_input},
};
use std::{
    sync::mpsc::{Receiver, SyncSender},
    time::{Duration, Instant},
};

/// `keys` move the current Tab, which starts in a group when `current_grouped`. The Server reports
/// its first ordinary Poll in `poll_seen`, answers it once `release_poll` fires, configures the
/// Tabs as the command asks and reports the terminal input it receives in `input_seen`.
pub(in crate::workbench_client) fn move_tab_keys_send_the_menu_configuration_and_land_its_result(
    workbench_client: &mut impl ComposedClient,
    keys: &[u8],
    current_grouped: bool,
    poll_seen: &Receiver<()>,
    release_poll: &SyncSender<()>,
    input_seen: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    poll_seen.recv_timeout(Duration::from_secs(1))?;
    let mut view = ClientView::new(120);

    let mut input_dispatcher = InputDispatcher::default();
    dispatch_input(
        &mut input_dispatcher,
        &mut view,
        keys,
        workbench_client,
        Instant::now(),
        |_, _| Ok::<(), std::convert::Infallible>(()),
    )?;
    assert_eq!(view.overlay(), None);
    release_poll.send(())?;
    // The moved Tab stays current: in its neighbour's group in place, or ungrouped at the end.
    // The active position counts from one.
    let (position, grouped) = if current_grouped {
        (2, false)
    } else {
        (1, true)
    };
    assert!(
        spin_with_draw(workbench_client, |workbench_client| {
            let native = workbench_client.ui().view();
            native.active_position() == Some(position)
                && native
                    .tab(position - 1)
                    .is_some_and(|tab| tab.group().is_some() == grouped)
        }),
        "{keys:?} must land the configured Tabs"
    );
    let rendered = render_prefix_client(workbench_client, &view)?;
    assert_ready_prefix_client(
        workbench_client,
        &rendered,
        position,
        TerminalStatus::Controlling,
    );
    assert!(TerminalInputPort::forward(workbench_client, b"still attached").is_ok());
    assert!(spin_with_draw(workbench_client, |_| input_seen
        .try_recv()
        .is_ok()));
    Ok(())
}
