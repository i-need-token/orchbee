use std::{collections::HashMap, ffi::OsString};

use super::{Locale, NoticeLevel, NoticePlace, select_locale};

#[test]
fn compact_terminal_end_copy_keeps_complete_results_within_twenty_cells_in_both_locales() {
    use crate::terminal_projection::TerminalEnd;
    use orchbee_terminal_protocol::ExitResult;
    for end in [
        TerminalEnd::Exited(ExitResult::ExitCode(0)),
        TerminalEnd::Exited(ExitResult::ExitCode(u32::MAX)),
        TerminalEnd::Exited(ExitResult::Signal(u32::MAX)),
        TerminalEnd::Exited(ExitResult::Unknown(0)),
        TerminalEnd::Failed,
    ] {
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let text = locale.terminal_end_compact(end);
            assert!(crate::terminal_text::display_width(&text) <= 20);
        }
    }
}

#[cfg(unix)]
mod location_labels;

#[cfg(windows)]
#[test]
fn tab_menu_copy_localizes_scope_and_preserves_close_and_rename_consequences() {
    use std::num::NonZeroUsize;

    use crate::action_menu::{MenuAction, TabMenuScope};

    let locale = Locale::ZhCn;
    let count = NonZeroUsize::new(2).unwrap();
    assert_eq!(MenuAction::PinTab.title(locale), "固定标签页");
    assert_eq!(MenuAction::CloseSelectedTabs.title(locale), "关闭标签页…");
    assert_eq!(
        MenuAction::CloseSelectedTabs.scoped_title(locale, TabMenuScope::Selected(count)),
        "关闭所选 2 个标签页…"
    );
    assert_eq!(
        MenuAction::CloseGroup.scoped_title(locale, TabMenuScope::Group(count)),
        "关闭分组（2 个标签页）…"
    );
    assert_eq!(
        locale.menu_group_path(TabMenuScope::Group(count)),
        "分组（2 个标签页）"
    );
    assert_eq!(
        locale.tab_drag_hint(2, true),
        "移动 2 个标签页 · 松手放置 · Esc 取消"
    );
    assert_eq!(
        locale.tab_drag_hint(2, false),
        "移动 2 个标签页 · 此处松手取消 · Esc 取消"
    );
    assert_eq!(locale.close_set_title(2), "关闭 2 个标签页？");
    assert_eq!(locale.rename_title(), "重命名标签页");
}

#[test]
fn uses_locale_precedence_and_skips_empty_values() {
    let empty_override = HashMap::from([
        ("LANG", OsString::from("zh_CN.UTF-8")),
        ("LC_MESSAGES", OsString::from("en_US.UTF-8")),
        ("LC_ALL", OsString::from("")),
    ]);
    assert_eq!(
        select_locale(|name| empty_override.get(name).cloned(), || None),
        Locale::EnUs
    );

    let explicit_override = HashMap::from([
        ("LANG", OsString::from("en_US.UTF-8")),
        ("LC_MESSAGES", OsString::from("en_US.UTF-8")),
        ("LC_ALL", OsString::from("zh_CN.UTF-8")),
    ]);
    assert_eq!(
        select_locale(|name| explicit_override.get(name).cloned(), || None),
        Locale::ZhCn
    );

    // The Windows display language decides only when every variable is unset or empty.
    let chinese_display = || Some("zh-CN".to_owned());
    let unset = HashMap::from([("LC_ALL", OsString::new()), ("LANG", OsString::new())]);
    assert_eq!(
        select_locale(|name| unset.get(name).cloned(), chinese_display),
        Locale::ZhCn
    );
    assert_eq!(
        select_locale(
            |name| (name == "LANG").then(|| OsString::from("en_US.UTF-8")),
            chinese_display
        ),
        Locale::EnUs
    );
}

#[test]
fn recognizes_chinese_prefix_case_insensitively() {
    for value in ["zh", "zh-CN", "zh_CN.UTF-8", "ZH_TW"] {
        assert_eq!(
            select_locale(
                |name| (name == "LANG").then(|| OsString::from(value)),
                || None
            ),
            Locale::ZhCn
        );
    }
}

#[test]
fn falls_back_to_english_for_absent_other_and_non_unicode_values() {
    assert_eq!(select_locale(|_name| None, || None), Locale::EnUs);
    assert_eq!(
        select_locale(
            |name| (name == "LANG").then(|| OsString::from("fr_FR.UTF-8")),
            || None
        ),
        Locale::EnUs
    );

    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStringExt;

        assert_eq!(
            select_locale(
                |name| (name == "LANG").then(|| OsString::from_vec(vec![0xff])),
                || None
            ),
            Locale::EnUs
        );
    }
}

#[test]
fn panel_shortcuts_dispatch_their_actions() {
    use crate::client_view::{
        ClientAction, ClientActionDisposition, ClientView, KeyCode, KeyEvent, KeyKind, Modifiers,
        PanelDirection, PrefixInput,
    };
    fn key(code: KeyCode, mods: Modifiers) -> PrefixInput {
        PrefixInput::Key(KeyEvent {
            code,
            mods,
            kind: KeyKind::Press,
        })
    }

    let cases = [
        (
            KeyCode::Char('h'),
            ClientAction::MovePanelFocus(PanelDirection::Left),
        ),
        (
            KeyCode::Char('j'),
            ClientAction::MovePanelFocus(PanelDirection::Down),
        ),
        (
            KeyCode::Char('k'),
            ClientAction::MovePanelFocus(PanelDirection::Up),
        ),
        (
            KeyCode::Char('l'),
            ClientAction::MovePanelFocus(PanelDirection::Right),
        ),
        (
            KeyCode::Char('-'),
            ClientAction::SplitPanel(PanelDirection::Down),
        ),
        (
            KeyCode::Char('_'),
            ClientAction::SplitPanel(PanelDirection::Up),
        ),
        (
            KeyCode::Char('\\'),
            ClientAction::SplitPanel(PanelDirection::Left),
        ),
        (
            KeyCode::Char('|'),
            ClientAction::SplitPanel(PanelDirection::Right),
        ),
        (KeyCode::Char('X'), ClientAction::ClosePanel),
        (
            KeyCode::Char('H'),
            ClientAction::MovePanel(PanelDirection::Left),
        ),
        (
            KeyCode::Char('J'),
            ClientAction::MovePanel(PanelDirection::Down),
        ),
        (
            KeyCode::Char('K'),
            ClientAction::MovePanel(PanelDirection::Up),
        ),
        (
            KeyCode::Char('L'),
            ClientAction::MovePanel(PanelDirection::Right),
        ),
    ];
    for (code, expected) in cases {
        let mut view = ClientView::new(120);
        let prefix = view.decide(key(KeyCode::Char('b'), Modifiers::CTRL));
        view.commit(prefix, ClientActionDisposition::KeepNavigator);
        let transition = view.decide(key(code, Modifiers::NONE));
        assert_eq!(transition.action(), Some(expected), "Ctrl+B {code:?}");
    }
}

/// A lasting cause of no hub state is explained, and a hub another Orchbee holds names its version.
#[test]
fn a_lasting_hub_cause_is_explained_with_the_holding_version() {
    use crate::machine_overview::{Blocked, HubStatus};
    let held = HubStatus::Blocked(Blocked::Held {
        version: "0.0.1".into(),
    });
    for locale in [Locale::EnUs, Locale::ZhCn] {
        assert!(locale.machine_hub_detail(&HubStatus::Stopped).is_some());
        assert!(locale.machine_hub_detail(&held).unwrap().contains("0.0.1"));
    }
}

/// A notice is built without the binding owner, so it names a key through a slot. The rule: what
/// the status line draws carries the effective label in the one label spelling, never the slot.
#[test]
fn a_start_notice_names_the_picker_key_by_its_effective_label() {
    use super::{AgentStartStatus, WorkbenchClientNotice};
    use crate::terminal_events::keys::host_label;
    let notice = WorkbenchClientNotice::AgentStart(AgentStartStatus::NotFound("Codex"));
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let keys = crate::client_view::ClientView::new(80)
            .bindings()
            .shell_bindings(
                locale.shell().binding_unbound,
                crate::client_view::LabelStyle::for_host(),
            );
        let mut forms = locale.native_notice_forms(notice, None);
        for form in &mut forms {
            keys.fill_notice(form);
            assert!(
                !form.contains(super::agent_board::START_AGENT_KEY_SLOT),
                "{form}"
            );
        }
        assert!(
            forms[0].contains(&host_label("Ctrl+b Shift+G")),
            "{forms:?}"
        );
    }
}

#[test]
fn a_notification_says_only_what_tells_its_agent_from_the_next() {
    let nameless = |position| NoticeLevel {
        name: None,
        position,
    };
    let named = |name| NoticeLevel {
        name: Some(name),
        position: 2,
    };
    let first = NoticePlace {
        session: None,
        workspace: "storefront",
        branch: Some("fix-cart"),
        tab: nameless(1),
        panel: nameless(1),
        child: None,
    };
    let second = NoticePlace {
        branch: None,
        tab: nameless(2),
        ..first
    };
    let say = |place: NoticePlace<'_>| Locale::EnUs.agent_notification_place("claude", &place);

    assert_eq!(say(first), "storefront · fix-cart");
    assert_eq!(say(second), "storefront · Tab 2");
    let checkout = NoticePlace {
        tab: named("Checkout"),
        ..first
    };
    assert_eq!(say(checkout), "storefront · Checkout");
    // The title names the Agent, and the Workspace comes first as it is.
    for repeated in ["Claude Code", "Storefront"] {
        let tab = named(repeated);
        assert_eq!(say(NoticePlace { tab, ..second }), say(second));
    }
}
