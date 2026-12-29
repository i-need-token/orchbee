//! What a stray key can and cannot do to a question of Change machine, and what stays the person's
//! while the question learns more.

use super::*;
use crate::localization::Locale;
use crate::machine_change::{MovedTerminals, WorkspaceMove};
use crate::tui_hit_map::HitMapBuilder;
use crate::tui_theme::Theme;

/// The smallest window that still shows the layout beside its content.
const SMALL: (u16, u16) = (60, 12);

fn names(count: usize) -> Vec<String> {
    (0..count)
        .map(|index| format!("{index} integration tests of the workbench"))
        .collect()
}

/// A Workspace's question about `terminals` and this many web pages.
fn workspace(terminals: MovedTerminals, pages: usize) -> Question {
    Question::Workspace(WorkspaceMove {
        workspace: "api".to_owned(),
        to: "MacBook".to_owned(),
        pages: names(pages),
        terminals,
    })
}

fn told(idle: usize, stays: usize) -> MovedTerminals {
    MovedTerminals::Told {
        idle: names(idle),
        running: names(stays),
        unknown: names(stays),
    }
}

fn press(picker: &mut Picker, codes: &[KeyCode]) {
    for code in codes {
        assert!(picker.move_key(KeyEvent::press(*code, Modifiers::NONE)));
    }
}

/// Paints one frame; whether it showed the whole question.
fn paint(picker: &mut Picker, (width, height): (u16, u16), locale: Locale) -> bool {
    let theme = Theme::terminal_native();
    let backend = ratatui::backend::TestBackend::new(width, height);
    let mut terminal = ratatui::Terminal::new(backend).unwrap();
    let mut hits = HitMapBuilder::new();
    terminal
        .draw(|frame| picker.render(frame, locale, &theme, &mut hits))
        .unwrap();
    picker
        .move_confirmation()
        .is_some_and(|confirmation| confirmation.drawn)
}

#[test]
fn a_workspace_goes_as_the_box_says_once_the_question_was_seen() {
    let mut picker = Picker::default();
    let first = picker.ask_move(workspace(told(1, 1), 1)).unwrap();
    press(&mut picker, &[KeyCode::Enter]);
    assert_eq!(picker.take_move_answer(), None);
    assert!(paint(&mut picker, (80, 24), Locale::EnUs));
    press(&mut picker, &[KeyCode::Enter]);
    assert_eq!(
        picker.take_move_answer(),
        Some((first, Answer::Confirm { along: true }))
    );

    let second = picker.ask_move(workspace(told(1, 1), 1)).unwrap();
    assert!(paint(&mut picker, (80, 24), Locale::EnUs));
    // To the box, which it turns off, and past Cancel to the button.
    press(
        &mut picker,
        &[
            KeyCode::Tab,
            KeyCode::Space,
            KeyCode::Tab,
            KeyCode::Right,
            KeyCode::Enter,
        ],
    );
    assert_eq!(
        picker.take_move_answer(),
        Some((second, Answer::Confirm { along: false }))
    );
    assert!(!picker.move_shown());
}

#[test]
fn what_the_session_tells_later_keeps_the_box_and_the_keys() {
    let mut picker = Picker::default();
    let token = picker.ask_move(workspace(MovedTerminals::Reading, 0));
    paint(&mut picker, (80, 24), Locale::EnUs);
    press(&mut picker, &[KeyCode::Tab, KeyCode::Space]);

    assert_eq!(picker.ask_move(workspace(told(1, 0), 0)), token);
    paint(&mut picker, (80, 24), Locale::EnUs);
    let shown = picker.move_confirmation().unwrap();
    assert_eq!(
        (shown.focus, shown.along),
        (ConfirmationControl::Choice, false)
    );

    // With nothing left to go along the box goes, and Enter still answers.
    assert_eq!(picker.ask_move(workspace(told(0, 1), 0)), token);
    paint(&mut picker, (80, 24), Locale::EnUs);
    press(&mut picker, &[KeyCode::Enter]);
    assert_eq!(
        picker.take_move_answer(),
        token.map(|token| (token, Answer::Confirm { along: false }))
    );
}

#[test]
fn a_question_with_many_long_names_still_fits_a_small_window() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for terminals in [MovedTerminals::Reading, told(5, 5), told(0, 5)] {
            let mut picker = Picker::default();
            picker.ask_move(workspace(terminals.clone(), 5));
            assert!(
                paint(&mut picker, SMALL, locale),
                "{terminals:?} in {locale:?}"
            );
        }
    }
}

#[test]
fn enter_meant_for_a_program_restarts_no_terminal() {
    let mut picker = Picker::default();
    let token = picker
        .ask_move(Question::Restart {
            to: "MacBook".to_owned(),
            name: None,
        })
        .unwrap();
    paint(&mut picker, (80, 24), Locale::EnUs);
    let start = Instant::now();
    // Each key starts the second again.
    for second in 0..2 {
        picker.tick_move(start + ARMING * second);
        press(&mut picker, &[KeyCode::Enter]);
        assert_eq!(picker.take_move_answer(), None);
    }
    picker.tick_move(start + ARMING * 2);
    picker.tick_move(start + ARMING * 3);
    press(&mut picker, &[KeyCode::Enter]);
    assert_eq!(
        picker.take_move_answer(),
        Some((token, Answer::Confirm { along: false }))
    );
}
