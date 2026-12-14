use super::*;
use crate::localization::Locale;
use crate::machine_change::LeftAgent;
use crate::tui_hit_map::HitMapBuilder;
use crate::tui_theme::Theme;
use orchbee_workbench_protocol::MetadataState;

fn terminal(seed: u64) -> TerminalId {
    TerminalId::parse(&format!("{seed:032x}")).unwrap()
}

fn row(seed: u64, restart: LeftRestart) -> LeftRow {
    LeftRow {
        terminal: terminal(seed),
        name: format!("terminal {seed}"),
        workspace: "orchbee".to_owned(),
        agent: seed.is_multiple_of(2).then(|| LeftAgent {
            name: "Claude Code".to_owned(),
            state: MetadataState::Done,
            state_label: "Done".to_owned(),
        }),
        restart,
    }
}

fn list(rows: Vec<LeftRow>) -> LeftList {
    LeftList { rows }
}

fn key(code: KeyCode) -> KeyEvent {
    KeyEvent::press(code, Modifiers::NONE)
}

/// The frame's text, row by row; painting records whether the whole list was shown.
fn paint(picker: &mut Picker, width: u16, height: u16, locale: Locale) -> String {
    let theme = Theme::terminal_native();
    let backend = ratatui::backend::TestBackend::new(width, height);
    let mut terminal = ratatui::Terminal::new(backend).unwrap();
    let mut hits = HitMapBuilder::new();
    terminal
        .draw(|frame| picker.render(frame, locale, &theme, &mut hits))
        .unwrap();
    let buffer = terminal.backend().buffer();
    (0..height)
        .map(|row| {
            (0..width)
                .map(|column| buffer[(column, row)].symbol())
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn enter_on_a_list_just_opened_restarts_nothing() {
    let mut picker = Picker::default();
    picker.show_left_terminals(list(vec![row(1, LeftRestart::Idle)]));
    // Nothing acts before a frame showed the list, Esc aside.
    picker.left_terminals_key(key(KeyCode::Char('a')));
    picker.left_terminals_key(key(KeyCode::Enter));
    assert!(picker.left_terminals_shown());
    assert_eq!(picker.take_left_intent(), None);

    paint(&mut picker, 100, 30, Locale::EnUs);
    picker.left_terminals_key(key(KeyCode::Enter));
    assert!(!picker.left_terminals_shown());
    assert_eq!(picker.take_left_intent(), Some(LeftIntent::Close));
}

#[test]
fn the_keyboard_reaches_every_enabled_button_and_leaves_a_restarting_row_alone() {
    let mut picker = Picker::default();
    picker.show_left_terminals(list(vec![
        row(1, LeftRestart::Idle),
        row(2, LeftRestart::Restarting),
    ]));
    paint(&mut picker, 100, 30, Locale::EnUs);
    let mut reached = Vec::new();
    for _ in 0..5 {
        picker.left_terminals_key(key(KeyCode::Tab));
        reached.push(picker.left_terminals().unwrap().focus.clone());
    }
    assert_eq!(
        reached,
        [
            LeftControl::GoTo(terminal(1)),
            LeftControl::Restart(terminal(1)),
            LeftControl::GoTo(terminal(2)),
            LeftControl::RestartAll,
            LeftControl::Close,
        ]
    );
    // The restarting row's Restart takes no press either.
    let token = picker.left_terminals().unwrap().token;
    picker.left_terminals_control(token, LeftControl::Restart(terminal(2)));
    assert_eq!(picker.take_left_intent(), None);
    picker.left_terminals_control(token, LeftControl::Restart(terminal(1)));
    assert_eq!(
        picker.take_left_intent(),
        Some(LeftIntent::Restart(terminal(1)))
    );
    assert!(picker.left_terminals_shown());
}

#[test]
fn a_button_that_goes_hands_the_keyboard_to_close() {
    let mut picker = Picker::default();
    picker.show_left_terminals(list(vec![row(1, LeftRestart::Idle)]));
    paint(&mut picker, 100, 30, Locale::EnUs);
    picker.left_terminals_key(key(KeyCode::Tab));
    picker.left_terminals_key(key(KeyCode::Tab));
    assert_eq!(
        picker.left_terminals().unwrap().focus,
        LeftControl::Restart(terminal(1))
    );
    picker.show_left_terminals(list(vec![row(1, LeftRestart::Restarting)]));
    assert_eq!(picker.left_terminals().unwrap().focus, LeftControl::Close);
}

#[test]
fn go_to_closes_the_list_and_a_stale_press_changes_nothing() {
    let mut picker = Picker::default();
    picker.show_left_terminals(list(vec![row(1, LeftRestart::Idle)]));
    let stale = picker.left_terminals().unwrap().token;
    picker.close_left_terminals();
    picker.show_left_terminals(list(vec![row(1, LeftRestart::Idle)]));
    assert!(!picker.left_terminals_control(stale, LeftControl::RestartAll));
    let token = picker.left_terminals().unwrap().token;
    picker.left_terminals_control(token, LeftControl::GoTo(terminal(1)));
    assert!(!picker.left_terminals_shown());
    assert_eq!(
        picker.take_left_intent(),
        Some(LeftIntent::GoTo(terminal(1)))
    );
    assert_eq!(picker.take_left_intent(), None);
}
