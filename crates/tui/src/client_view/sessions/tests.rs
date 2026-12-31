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
        machines: Vec::new(),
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

fn agent(state: PanelAgentState, sequence: u64) -> Agent {
    Agent {
        presentation_id: "4".repeat(32),
        generation: "1".repeat(32),
        host_epoch: "2".repeat(32),
        host_terminal_id: "3".repeat(32),
        sequence,
        agent: "claude".to_owned(),
        state,
        completion: AgentCompletion::None,
        workspace: "Blog".to_owned(),
        tab: "Login".to_owned(),
        panel: 1,
        child: None,
    }
}

/// A Server that counts the Tabs of each Area from 1 gives two Panels one place, which makes them no
/// two terminals of one Panel; a child terminal does.
#[test]
fn a_background_agent_is_in_the_main_terminal_only_beside_a_child_terminal() {
    use crate::localization::Locale;
    let body = |other: Agent| {
        let agent = agent(PanelAgentState::Blocked, 2);
        let listed = [agent.clone(), other];
        Locale::EnUs
            .agent_notification_body("claude", &super::notifications::notice(&agent, &listed))
            .unwrap()
    };
    let alike = agent(PanelAgentState::Blocked, 2);
    let child = Agent {
        child: Some(1),
        ..alike.clone()
    };
    let main = Locale::EnUs.panel_terminal_label(0);
    assert!(!body(alike).contains(&*main));
    assert!(body(child).contains(&*main));
}

#[test]
fn an_agent_of_a_session_in_the_background_notifies_and_its_card_switches_there() {
    use crate::localization::Locale;
    use std::time::{Duration, Instant};

    let settings = orchbee_user_settings::notification_policy::NotificationSettings::default();
    let rows = |state, sequence| {
        let mut work = row("work");
        work.label = Some("Personal".to_owned());
        work.agents = vec![agent(state, sequence)];
        vec![row("default"), work]
    };
    let mut switcher = Switcher::new(true, "default".to_owned());
    let start = Instant::now();
    switcher.replace_rows(rows(PanelAgentState::Working, 1));
    switcher.observe_notifications(&settings, start);
    switcher.replace_rows(rows(PanelAgentState::Blocked, 2));
    switcher.observe_notifications(&settings, start);

    // Due after the profile's delay, led by its Session's label.
    let due = start + Duration::from_secs(1);
    assert!(
        switcher
            .take_background_notification(Locale::EnUs, true, due - Duration::from_millis(1))
            .is_none()
    );
    let (_, message, opening, _) = switcher
        .take_background_notification(Locale::EnUs, true, due)
        .expect("the Agent in work asks for the person");
    assert!(message.body.unwrap().starts_with("Personal · "));
    let opening = opening.expect("the row names its terminal");
    assert_eq!(opening.session, "work");

    // Its card asks the shell to show that Session, then the Agent.
    assert!(switcher.open_agent(&opening));
    let request = switcher.take_request().expect("the card asks for a switch");
    assert_eq!(request, Request::Open(Box::new(opening.clone())));
    assert!(switcher.awaits(&request));

    // There, the Session's Agents are the shown Session's to notify, and the switch raised nothing.
    let mut there = switcher.switched("work".to_owned());
    there.replace_rows(rows(PanelAgentState::Working, 3));
    there.observe_notifications(&settings, due);
    there.replace_rows(rows(PanelAgentState::Blocked, 4));
    there.observe_notifications(&settings, due);
    assert!(
        there
            .take_background_notification(Locale::EnUs, true, due + Duration::from_secs(2))
            .is_none()
    );
    assert!(!there.open_agent(&opening));
}
