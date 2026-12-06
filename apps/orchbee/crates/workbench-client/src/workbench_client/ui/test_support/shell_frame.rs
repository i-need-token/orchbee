//! Whole shell frames of a composed Client rendered to text for a scenario's assertions, and the
//! prefix states they show.

use super::ComposedClient;
use crate::{
    client_view::{ClientActionDisposition, ClientView},
    localization::{DisplayPhase, Locale, TerminalStatus},
    tui_hit_map::HitMapBuilder,
    tui_render::render_terminal_shell,
    tui_theme::Theme,
};
use ratatui::{Terminal, backend::TestBackend};

/// Renders `workbench_client` beside `view` with the prefix armed.
pub(in crate::workbench_client) fn render_prefix_client(
    workbench_client: &impl ComposedClient,
    view: &ClientView,
) -> Result<String, Box<dyn std::error::Error>> {
    let mut view = view.clone();
    let transition = view.decide(crate::client_view::PrefixInput::Key(
        crate::client_view::KeyEvent::press(
            crate::client_view::KeyCode::Char('b'),
            crate::client_view::Modifiers::CTRL,
        ),
    ));
    view.commit(
        transition,
        crate::client_view::ClientActionDisposition::KeepNavigator,
    );
    render_workbench_client(workbench_client, &view)
}

/// Renders one whole 120 by 32 shell frame of `workbench_client` beside `view` as text.
pub(in crate::workbench_client) fn render_workbench_client(
    workbench_client: &impl ComposedClient,
    view: &ClientView,
) -> Result<String, Box<dyn std::error::Error>> {
    let width = 120;
    let height = 32;
    let backend = TestBackend::new(width, height);
    let mut terminal = Terminal::new(backend)?;
    terminal.draw(|frame| {
        render_terminal_shell(
            frame,
            view,
            Locale::EnUs,
            Some(workbench_client.ui().view()),
            &Theme::terminal_native(),
            &mut HitMapBuilder::new(),
        );
    })?;
    let buffer = terminal.backend().buffer();
    let mut text = String::new();
    for y in 0..height {
        for x in 0..width {
            text.push_str(buffer[(x, y)].symbol());
        }
        text.push('\n');
    }
    Ok(text)
}

/// `rendered` shows the ready Tab at `expected_position` under `expected_status`, with the
/// prefix chip's leading hints.
pub(in crate::workbench_client) fn assert_ready_prefix_client(
    workbench_client: &impl ComposedClient,
    rendered: &str,
    expected_position: usize,
    expected_status: TerminalStatus,
) {
    let native = workbench_client.ui().view();
    assert_eq!(
        native.phase(),
        DisplayPhase::Ready,
        "native display phase changed\n{rendered}"
    );
    assert_eq!(
        native.active_position(),
        Some(expected_position),
        "native active position changed\n{rendered}"
    );
    assert_eq!(
        workbench_client.ui().status(),
        expected_status,
        "terminal control status changed\n{rendered}"
    );

    // Beside the sidebar the chip keeps the leading hints; later ones drop whole.
    for hint in [
        crate::terminal_events::keys::host_label("PREFIX Ctrl+b").as_str(),
        "Esc cancel",
        "Tab sidebar",
    ] {
        assert!(
            rendered.contains(hint),
            "missing prefix hint {hint:?}\n{rendered}"
        );
    }
    assert!(
        rendered.contains("Space actions"),
        "missing action hint\n{rendered}"
    );
}

/// Opens the Workbench Navigator on `view` through its prefix keys.
pub(in crate::workbench_client) fn open_navigator(view: &mut ClientView) {
    use crate::client_view::{KeyCode, KeyEvent, Modifiers, PrefixInput};
    let key = |code, mods| PrefixInput::Key(KeyEvent::press(code, mods));
    let prefix = view.decide(key(KeyCode::Char('b'), Modifiers::CTRL));
    view.commit(prefix, ClientActionDisposition::KeepNavigator);
    let open = view.decide(key(KeyCode::Char('w'), Modifiers::NONE));
    view.commit(open, ClientActionDisposition::KeepNavigator);
}
