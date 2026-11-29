use super::*;

/// What a legacy terminal reports for `Enter` and `Tab`: the C0 chords they canonically are.
const LEGACY_ENTER: KeyEvent = KeyEvent::press(KeyCode::Char('m'), Modifiers::CTRL);
const LEGACY_TAB: KeyEvent = KeyEvent::press(KeyCode::Char('i'), Modifiers::CTRL);

fn row(name: &str) -> Row {
    Row {
        name: name.to_owned(),
        label: None,
        state: RowState::Running,
        terminals: None,
        agents: Vec::new(),
    }
}

fn open_switcher() -> Switcher {
    let mut switcher = Switcher::new(true, "default".to_owned());
    switcher.replace_rows(vec![row("default"), row("work")]);
    assert!(switcher.open());
    switcher
}

fn page(switcher: &Switcher) -> Option<&Page> {
    switcher.menu().map(|menu| &menu.page)
}

#[test]
fn a_legacy_enter_and_tab_act_as_enter_and_tab_on_every_page() {
    // A row: Enter switches to it.
    let mut switcher = open_switcher();
    switcher.key(KeyEvent::press(KeyCode::Down, Modifiers::NONE));
    assert!(switcher.key(LEGACY_ENTER));
    assert_eq!(
        switcher.take_request(),
        Some(Request::Switch("work".to_owned()))
    );

    // New Session…: Enter opens the form, and Tab moves on from its first field.
    let mut switcher = open_switcher();
    let down = KeyEvent::press(KeyCode::Down, Modifiers::NONE);
    switcher.key(down);
    switcher.key(down);
    assert!(switcher.key(LEGACY_ENTER));
    let Some(Page::Create(form)) = page(&switcher) else {
        panic!("Enter on New Session… opens its form");
    };
    let first = form.focus;
    assert!(switcher.key(LEGACY_TAB));
    assert!(matches!(
        page(&switcher),
        Some(Page::Create(form)) if form.focus != first
    ));

    // A row's actions: Enter opens the entry under the cursor.
    let mut switcher = open_switcher();
    switcher.key(KeyEvent::press(KeyCode::Right, Modifiers::NONE));
    assert!(matches!(page(&switcher), Some(Page::Actions { .. })));
    assert!(switcher.key(LEGACY_ENTER));
    assert!(!matches!(page(&switcher), Some(Page::Actions { .. })));
}
