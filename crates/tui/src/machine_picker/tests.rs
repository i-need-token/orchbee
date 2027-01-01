use super::*;
use crate::localization::Locale;
use crate::machines::Draft;
use crate::tui_hit_map::{FrameHitMap, HitMapBuilder, HitTarget};
use crate::tui_theme::Theme;
use ratatui::layout::Rect;
use std::ops::Deref;
fn profile(n: u8, label: &str, enabled: bool) -> Profile {
    Profile {
        enabled,
        ..Profile::new(
            ProfileId::parse(&format!("{n:032x}")).unwrap(),
            Draft::parse(label, "example.invalid", "default").unwrap(),
        )
    }
}
struct Paint {
    text: String,
    rows: Vec<String>,
    hits: FrameHitMap,
    width: u16,
    height: u16,
}

impl Deref for Paint {
    type Target = str;

    fn deref(&self) -> &Self::Target {
        &self.text
    }
}

impl Paint {
    fn target(&self, action: PickerAction) -> DrawnPickerTarget {
        for row in 0..self.height {
            for column in 0..self.width {
                if let Some(HitTarget::MachinePicker(target)) = self.hits.hit_target_at(column, row)
                    && target.action() == action
                {
                    return target.clone();
                }
            }
        }
        panic!("missing painted Machine picker target: {action:?}");
    }

    fn has_target(&self, action: PickerAction) -> bool {
        for row in 0..self.height {
            for column in 0..self.width {
                if matches!(
                    self.hits.hit_target_at(column, row),
                    Some(HitTarget::MachinePicker(target)) if target.action() == action
                ) {
                    return true;
                }
            }
        }
        false
    }

    fn has_any_target(&self) -> bool {
        (0..self.height)
            .any(|row| (0..self.width).any(|column| self.hits.hit_target_at(column, row).is_some()))
    }
}

fn paint(picker: &Picker, locale: Locale, width: u16, height: u16) -> Paint {
    let mut picker = picker.clone();
    let backend = ratatui::backend::TestBackend::new(width, height);
    let mut terminal = ratatui::Terminal::new(backend).unwrap();
    let mut hits = HitMapBuilder::new();
    terminal
        .draw(|frame| {
            picker.render(frame, locale, &Theme::terminal_native(), &mut hits);
        })
        .unwrap();
    let buffer = terminal.backend().buffer();
    let rows = (0..height)
        .map(|row| {
            (0..width)
                .map(|column| buffer[(column, row)].symbol())
                .collect::<String>()
        })
        .collect::<Vec<_>>();
    let text = rows.concat();
    Paint {
        text,
        rows,
        hits: hits.finish(),
        width,
        height,
    }
}

#[test]
fn picker_wheel_is_regional_bounded_reversible_and_keyboard_can_resume() {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(
        &(1..=60)
            .map(|n| profile(n, "same", true))
            .collect::<Vec<_>>(),
    );
    picker.show();
    let source = picker.picker_source().unwrap();
    let initial = source.drawn_list(picker.picker_window(7)).unwrap();
    let second = picker
        .scroll_drawn_picker(&initial, false, 15)
        .expect("one flush moves at most the painted viewport");
    assert_eq!(second.window().top, 7);
    assert!(
        picker.scroll_drawn_picker(&initial, false, 3).is_none(),
        "the previous viewport is stale after the first settled chunk"
    );
    let third = picker.scroll_drawn_picker(&second, false, 3).unwrap();
    assert_eq!(third.window().top, 10);
    let reversed = picker.scroll_drawn_picker(&third, true, 3).unwrap();
    assert_eq!(reversed.window().top, 7);
    picker.key(KeyEvent::press(KeyCode::Home, Modifiers::NONE));
    assert_eq!(picker.picker_window(7).top, 0);
}

#[test]
fn picker_wheel_moves_only_the_viewport_and_enter_waits_for_a_painted_selection() {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(
        &(1..=14)
            .map(|n| profile(n, "same", true))
            .collect::<Vec<_>>(),
    );
    picker.show();
    assert_eq!(picker.visible_rows().len(), 15);
    assert_eq!(picker.selected(), 0);
    let source = picker.picker_source().unwrap();
    let initial = source.drawn_list(picker.picker_window(13)).unwrap();
    let scrolled = picker.scroll_drawn_picker(&initial, false, 3).unwrap();
    assert_eq!(scrolled.window().top, 2);
    assert_eq!(
        picker.selected(),
        0,
        "the wheel never changes the selection"
    );
    assert_eq!(picker.picker_window(13), scrolled.window());

    picker.key(KeyEvent::press(KeyCode::Enter, Modifiers::NONE));
    assert!(
        picker.request.is_none(),
        "Enter does not accept a selection outside the painted viewport"
    );
    assert_eq!(
        picker.picker_window(13).top,
        0,
        "Enter reveals the selection"
    );
    picker.key(KeyEvent::press(KeyCode::Enter, Modifiers::NONE));
    assert!(picker.request.is_some());

    picker.show();
    let source = picker.picker_source().unwrap();
    let initial = source.drawn_list(picker.picker_window(13)).unwrap();
    picker.scroll_drawn_picker(&initial, false, 3).unwrap();
    picker.key(KeyEvent::press(KeyCode::Down, Modifiers::NONE));
    assert_eq!(picker.selected(), 1);
    assert_eq!(
        picker.picker_window(13).top,
        1,
        "navigation reveals the selection"
    );
}

#[test]
fn picker_close_is_a_visible_mouse_path() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for (width, height) in [(38, 14), (80, 24), (120, 40)] {
            let mut picker = Picker {
                available: true,
                ..Picker::default()
            };
            picker.show();
            let painted = paint(&picker, locale, width, height);
            let close = painted.target(PickerAction::Close);
            assert!(picker.activate_drawn_picker(&close));
            assert!(!picker.open);
            assert!(picker.selection_scope().is_none());
        }
    }
}

#[test]
fn minimal_picker_retains_a_mouse_exit_when_only_the_close_control_fits() {
    for (width, height) in [(20, 5), (33, 8)] {
        let mut picker = Picker {
            available: true,
            ..Picker::default()
        };
        picker.show();
        let painted = paint(&picker, Locale::EnUs, width, height);
        assert!(painted.contains('x'));
        let close = painted.target(PickerAction::Close);
        assert!(picker.activate_drawn_picker(&close));
        assert!(!picker.open);
    }
}

#[test]
fn too_small_picker_paints_only_an_atomic_escape_hint_without_publishing_targets() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for (width, height) in [(100, 1), (100, 3), (100, 4), (19, 24)] {
            let mut picker = Picker {
                available: true,
                ..Picker::default()
            };
            picker.show();
            let source = picker.picker_source();
            let painted = paint(&picker, locale, width, height);

            assert!(painted.contains("Esc"), "{locale:?} {width}x{height}");
            assert!(!painted.has_any_target(), "{locale:?} {width}x{height}");
            assert!(
                painted.rows[..usize::from(height.saturating_sub(1))]
                    .iter()
                    .all(|row| row.trim().is_empty()),
                "{locale:?} {width}x{height} painted outside the capture status"
            );
            assert_eq!(picker.picker_source(), source);
            assert!(picker.open);
            assert!(picker.selection_scope().is_some());
        }
    }

    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.show();
    let _ = paint(&picker, Locale::EnUs, 19, 24);
    picker.key(KeyEvent::press(KeyCode::Esc, Modifiers::NONE));
    assert!(!picker.open);
    assert!(picker.selection_scope().is_none());
}
#[test]
fn rendered_rows_select_exact_ids_and_reordering_invalidates_old_hits() {
    let a = profile(1, "same", true);
    let b = profile(2, "same", true);
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(&[a.clone(), b.clone()]);
    picker.show();
    let text = paint(&picker, Locale::EnUs, 100, 30);
    assert!(text.contains("Machines"));
    let old = text.target(PickerAction::Row(2));
    picker.replace(&[b.clone(), a]);
    assert!(!picker.activate_drawn_picker(&old));
    assert!(picker.request.is_none());
    let text = paint(&picker, Locale::ZhCn, 100, 30);
    assert!(
        text.chars()
            .filter(|c| !c.is_whitespace())
            .collect::<String>()
            .contains("机器")
    );
    let current_b = text.target(PickerAction::Row(1));
    assert!(picker.activate_drawn_picker(&current_b));
    assert_eq!(picker.request.take(), Some(Choice::Remote(b.id).into()));
}
#[test]
fn a_failed_selection_keeps_an_open_picker_on_screen_with_its_reason() {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(&[profile(1, "devbox", true)]);
    picker.show();
    picker.choose(1);
    assert!(picker.request.take().is_some());
    picker.selection_failed("login-key-changed-message");
    // An open picker that holds the keys is always the one painted, with why it failed.
    assert!(picker.open && picker.captures());
    let painted = paint(&picker, Locale::EnUs, 80, 24);
    assert!(painted.has_target(PickerAction::Row(1)));
    assert_eq!(picker.error, Some("login-key-changed-message"));
}
#[test]
fn disabled_selection_and_small_resize_never_fall_through_to_a_terminal() {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(&[profile(1, "offline", false)]);
    picker.show();
    let painted = paint(&picker, Locale::EnUs, 80, 24);
    let disabled = painted.target(PickerAction::Row(1));
    assert!(!disabled.available());
    assert!(!picker.activate_drawn_picker(&disabled));
    assert_eq!(picker.error, None);
    assert!(picker.request.is_none());
    let tiny = paint(&picker, Locale::ZhCn, 1, 1);
    assert!(!tiny.has_target(PickerAction::Row(0)));
    assert!(!tiny.has_target(PickerAction::Row(1)));
}
#[test]
fn machine_status_localizes_and_a_status_refresh_keeps_the_row() {
    let p = profile(1, &"long-name".repeat(10), true);
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.replace(std::slice::from_ref(&p));
    picker.show();
    picker.selected = 1;
    let online = Observation::State(orchbee_machine_protocol::hub::MachineStateName::Online);
    picker.observe(&[(p.id.clone(), online)]);
    let text = paint(&picker, Locale::EnUs, 80, 24);
    assert!(text.contains("Online"));
    let text = paint(&picker, Locale::ZhCn, 80, 24);
    assert!(
        text.chars()
            .filter(|c| !c.is_whitespace())
            .collect::<String>()
            .contains("在线")
    );
    let status_only = text.target(PickerAction::Row(1));
    let reconnecting =
        Observation::State(orchbee_machine_protocol::hub::MachineStateName::Reconnecting);
    picker.observe(&[(p.id, reconnecting.clone())]);
    assert!(
        picker.activate_drawn_picker(&status_only),
        "status-only refreshes retain the same semantic row authority"
    );
    assert!(picker.request.take().is_some());
    // The row's one word follows the hub's state.
    let text = paint(&picker, Locale::EnUs, 80, 24);
    assert!(text.contains(Locale::EnUs.machine_picker_text(reconnecting.key())));
}
fn context(n: u8) -> Context {
    Context {
        target: ClientContextTarget {
            session_id: orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 9))
                .unwrap(),
            location: {
                let fixture_context_id =
                    orchbee_workbench_protocol::WorkbenchTerminalContextId::parse(&format!(
                        "{n:032x}"
                    ))
                    .unwrap();
                crate::workbench_projection::ClientContextLocation::Workspace {
                    workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                        fixture_context_id.as_str(),
                    )
                    .unwrap(),
                    terminal_context_id: fixture_context_id,
                }
            },
        },
        project_id: None,
        project: None,
        workspace: Some("same workspace".into()),
    }
}
fn agent_row() -> crate::machine_agents::checkpoint::Row {
    crate::machine_agents::checkpoint::Row {
        primary: None,
        completion: Default::default(),
        since: None,
        seen: true,
        name: None,
        order: crate::machine_agents::PlacementOrder::default(),
        target: crate::machine_agents::test_support::target(),
        label: "same terminal".into(),
        label_custom: false,
        conversation_title: None,
        workspace: "project / workspace".into(),
        tab_label: None,
        terminal_title: orchbee_workbench_protocol::TerminalTitleObservation::Unavailable {},
        state: orchbee_workbench_protocol::PanelAgentState::Working,
        sequence: orchbee_workbench_protocol::WorkbenchRevision::new(1),
        metadata: orchbee_workbench_protocol::PanelMetadataEffective::default(),
        tokens: orchbee_workbench_protocol::MetadataTokens::default(),
        mark: None,
    }
}

mod agents;
pub(super) mod no_hub;
mod sidebar;

mod navigation;
mod spaces;
