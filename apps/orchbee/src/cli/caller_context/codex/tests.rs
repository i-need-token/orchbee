use super::*;
use orchbee_workbench_protocol::{AgentConversationProvider, WorkerId};

/// The conversation of the command.
const OWN: &str = "019f3d80-0000-7000-8000-000000000001";
const OTHER: &str = "019f3d80-0000-7000-8000-000000000002";

fn terminal(id: u8) -> TerminalId {
    TerminalId::parse(&format!("{id:032x}")).unwrap()
}

/// The terminal `id` with what the Session answers for its Codex.
fn shows(id: u8, answer: AgentConversation) -> (PresentationBinding, AgentConversation) {
    let binding = PresentationBinding {
        terminal_id: terminal(id),
        worker_id: WorkerId::parse(&format!("{:032x}", 9)).unwrap(),
    };
    (binding, answer)
}

fn on(conversation: &str) -> AgentConversation {
    AgentConversation::Located {
        provider: AgentConversationProvider::Codex,
        conversation_id: conversation.into(),
        agent: AgentConversationPresence::Here,
        record: Some(format!("C:\\sessions\\rollout-{conversation}.jsonl")),
        directory: None,
        agent_started_at: None,
        earlier: Vec::new(),
        also_open_in: None,
        ends_at: None,
    }
}

fn absent(reason: AgentConversationAbsence) -> AgentConversation {
    AgentConversation::Absent { reason }
}

#[test]
fn a_command_of_codex_belongs_to_the_terminal_that_shows_its_conversation() {
    let found = [shows(1, on(OTHER)), shows(2, on(OWN))];
    // The environment is another terminal's, a closed one's, its own or none of Orchbee's.
    for named in [Some(1), Some(7), Some(2), None] {
        assert_eq!(
            choose(OWN, named.map(terminal).as_ref(), &found),
            Decision::On(found[1].0.clone()),
            "{named:?}"
        );
    }
}

#[test]
fn a_command_of_codex_never_takes_a_terminal_that_shows_another_conversation() {
    use AgentConversationAbsence::{NotFound, NotStarted, SharedDirectory};
    use Decision::{Named, Unknown};
    let choose = |named, found: &[_]| choose(OWN, Some(&terminal(named)), found);
    // Nothing is known to show the conversation, but a terminal whose own is not known may. Each
    // answer comes from the terminal the environment names, then from another one.
    for (answer, own, another) in [
        (on(OTHER), Unknown, Named),
        (absent(SharedDirectory), Named, Unknown),
        (absent(NotFound), Named, Unknown),
        (absent(NotStarted), Named, Named),
    ] {
        let found = [shows(1, answer)];
        assert_eq!(choose(1, &found), own, "{found:?}");
        assert_eq!(choose(2, &found), another, "{found:?}");
    }
    let same_folder = [1, 2].map(|id| shows(id, absent(SharedDirectory)));
    assert_eq!(choose(1, &same_folder), Unknown);
    // Several terminals show the conversation: the environment's own is one of them, or not.
    let several = [shows(1, on(OWN)), shows(2, on(OWN)), shows(3, on(OTHER))];
    assert_eq!(choose(2, &several), Named);
    assert_eq!(choose(3, &several), Unknown);
    assert_eq!(choose(7, &several), Unknown);
}
