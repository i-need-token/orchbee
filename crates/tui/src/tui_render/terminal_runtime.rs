//! The rows across the top of each running terminal while the Session's Server replaces a lost
//! Worker or once it gave up, painted over the terminal's last frame as the window paints its
//! status row: the state after the Tab's label, then, while reconnecting, what it means for the
//! programs and for what the person types. Once the Server gave up, the status line explains. The
//! same rows cover each running terminal whose own machine's remote node serves none of the
//! Session's terminals, and say what it means there: while the Server reaches the node again, while
//! a person disconnected the machine, with how to connect it, once the Server gave up, while the
//! machine is being updated or it or this computer needs an update, with how to update it, while
//! an older Session keeps the machine connections, naming that Session as the switcher does and
//! saying that switching to it updates it, and while an Orchbee running as administrator keeps
//! them, saying that closing it reconnects the machine. A
//! terminal its machine stopped for good never draws again: rows that name that machine and say
//! that its program ended there, whatever the machine does now, or a row that says its machine was
//! removed from the Session, stand alone in its Panel, with nothing of its last frame or its cursor
//! under them.
use crate::client_view::sessions::Switcher;
use crate::localization::Locale;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_theme::{Role, Theme};
use crate::workbench_client::{ClientPanel, WorkbenchClientView};
use orchbee_workbench_protocol::{
    TerminalRuntimeMachineState, TerminalRuntimeState, TerminalRuntimeStopReason,
};
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Text},
    widgets::{Clear, Paragraph},
};
use std::borrow::Cow;

/// Paints the rows over `content` when `panel` holds a running terminal and the Server, or the
/// node of the machine that terminal runs on, does not serve it; `state` is the phase status, which
/// names the Server's state then, and `sessions` names the Session that keeps the machine
/// connections.
#[expect(clippy::too_many_arguments)]
pub(super) fn render<'a>(
    frame: &mut Frame<'_>,
    content: Rect,
    panel: Option<&'a ClientPanel>,
    native: &WorkbenchClientView<'a>,
    sessions: &Switcher,
    state: &str,
    locale: Locale,
    theme: &Theme,
) {
    let stop = panel.and_then(|panel| native.machine_stop(panel.panel_id()));
    if native.terminal_runtime() == TerminalRuntimeState::Serving
        && let (Some(panel), Some(stop)) = (panel, stop)
    {
        if !stop_shown(panel, native) {
            return;
        }
        let label = native.safe_tab_label(locale);
        let (state, description) = match stop.reason {
            TerminalRuntimeStopReason::Reclaimed => {
                let machine = native.machine_label(&stop.machine);
                (
                    locale.terminal_machine_stopped(label.as_deref(), machine.as_deref()),
                    locale.terminal_machine_stopped_description(machine.as_deref()),
                )
            }
            TerminalRuntimeStopReason::Removed => (
                locale.terminal_machine_removed(label.as_deref()),
                String::new(),
            ),
        };
        paint(
            frame,
            content,
            &state,
            Role::StatusWarning,
            &description,
            theme,
        );
        return;
    }
    let Some(panel) = panel else {
        return;
    };
    let machine = native.panel_runtime_machine(panel.panel_id());
    let (role, description, state) = match (native.terminal_runtime(), machine) {
        (TerminalRuntimeState::Serving, None) => return,
        (TerminalRuntimeState::Reconnecting, _) => (
            Role::StatusWarning,
            Some(Cow::Borrowed(locale.terminal_reconnecting_description())),
            state.to_owned(),
        ),
        (TerminalRuntimeState::GivenUp, _) => (Role::StatusError, None, state.to_owned()),
        // The terminal's own machine names its state, whatever the focused terminal's does.
        (TerminalRuntimeState::Serving, Some(machine)) => (
            match machine.state {
                TerminalRuntimeMachineState::Reconnecting
                | TerminalRuntimeMachineState::Disconnected
                | TerminalRuntimeMachineState::Updating
                | TerminalRuntimeMachineState::NeedsUpdate
                | TerminalRuntimeMachineState::LocalNeedsUpdate
                | TerminalRuntimeMachineState::HeldBySession
                | TerminalRuntimeMachineState::HubElevated => Role::StatusWarning,
                TerminalRuntimeMachineState::GivenUp => Role::StatusError,
            },
            Some(match &machine.holder {
                Some(holder) => Cow::Owned(
                    locale.terminal_machine_held_description(
                        holder
                            .session
                            .as_deref()
                            .map(|session| sanitize_terminal_text(sessions.shown(session)))
                            .as_deref(),
                        &holder.version,
                    ),
                ),
                None => Cow::Borrowed(locale.terminal_machine_description(machine.state)),
            }),
            native.machine_status_text(machine.state, locale),
        ),
    };
    // A Panel without a running terminal shows what it shows today: nothing there reaches a
    // Worker.
    if native.retirement().is_some()
        || native.panel_is_unbound(panel.panel_id())
        || native.held_restore(panel).is_some()
        || native.launch_failure(panel).is_some()
        || native.terminal_end(panel.panel_id()).is_some()
    {
        return;
    }
    paint(
        frame,
        content,
        &state,
        role,
        description.as_deref().unwrap_or_default(),
        theme,
    );
}

/// Whether `panel` shows the stop of a terminal its machine stopped for good, whose rows
/// [`render`] then paints in place of everything that terminal drew.
pub(super) fn covers(panel: Option<&ClientPanel>, native: &WorkbenchClientView<'_>) -> bool {
    native.terminal_runtime() == TerminalRuntimeState::Serving
        && panel.is_some_and(|panel| {
            native.machine_stop(panel.panel_id()).is_some() && stop_shown(panel, native)
        })
}

/// Whether a stop shows on `panel`: a retired Client, a held restore, a failed launch and a
/// terminal that ended on its own show what they showed before.
fn stop_shown(panel: &ClientPanel, native: &WorkbenchClientView<'_>) -> bool {
    native.retirement().is_none()
        && native.held_restore(panel).is_none()
        && native.launch_failure(panel).is_none()
        && native.terminal_end(panel.panel_id()).is_none()
}

/// Paints `state` in `role`, then `description` when it says anything, across the top of
/// `content`.
fn paint(
    frame: &mut Frame<'_>,
    content: Rect,
    state: &str,
    role: Role,
    description: &str,
    theme: &Theme,
) {
    let mut lines = vec![Line::styled(state.to_owned(), theme.style(role))];
    if !description.is_empty() {
        lines.push(Line::styled(
            description.to_owned(),
            theme.style(Role::TextSecondary),
        ));
    }
    let text = crate::terminal_text::wrap_text(&Text::from(lines), content.width);
    let rows = u16::try_from(text.lines.len()).unwrap_or(u16::MAX);
    let area = Rect {
        height: rows.min(content.height),
        ..content
    };
    if area.is_empty() {
        return;
    }
    frame.render_widget(Clear, area);
    frame.render_widget(
        Paragraph::new(text).style(theme.style(Role::SurfaceOverlay)),
        area,
    );
}
