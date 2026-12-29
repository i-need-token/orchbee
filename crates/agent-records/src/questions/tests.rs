//! What another machine tells is taken only as the answer to what it was asked, and never with a
//! terminal of the asker's Session, which that machine does not know.

use super::{Answer, Ask, Question};
use crate::{Agent, Found, Location, RunAnchor, RunProbe};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationName, AgentConversationPlace as Place,
    AgentConversationPresence, AgentConversationProvider, TerminalPresentationId,
};

const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const THEIRS: &str = "2f8fad5b-d9cb-469f-a165-70867728950e";

fn name(id: &str) -> AgentConversationName {
    AgentConversationName {
        provider: AgentConversationProvider::Antigravity,
        conversation_id: id.to_owned(),
    }
}

fn located(id: &str, also_open_in: Option<Place>) -> AgentConversation {
    AgentConversation::Located {
        provider: AgentConversationProvider::Antigravity,
        conversation_id: id.to_owned(),
        agent: AgentConversationPresence::Here,
        record: Some(format!("/home/someone/{id}/transcript_full.jsonl")),
        directory: Some(format!("/home/someone/{id}")),
        agent_started_at: None,
        earlier: Vec::new(),
        also_open_in,
        ends_at: None,
    }
}

fn record(subagent: Option<&str>) -> Question {
    let anchor = RunAnchor {
        pid: 7,
        created: u64::MAX,
    };
    Question::Record {
        probe: Box::new(RunProbe {
            agent: Agent::Antigravity,
            anchor,
            processes: vec![anchor],
            directory: Some("/home/someone/project".to_owned()),
            named: None,
            returns: Some(name(MINE)),
            found: None,
            shared_directory: false,
            others: Vec::new(),
        }),
        subagent: subagent.map(str::to_owned),
    }
}

fn known(subagent: Option<&str>) -> Question {
    Question::Known {
        conversation: name(MINE),
        subagent: subagent.map(str::to_owned),
    }
}

fn found(conversation: AgentConversation) -> Answer {
    Answer::Record {
        location: Location {
            conversation,
            found: Some(Found::shared(MINE)),
            recorded: true,
        },
    }
}

#[test]
fn an_answer_is_taken_only_for_what_was_asked() {
    let ask = Ask {
        question: record(Some(THEIRS)),
        lasts: 60_000,
    };
    let json = serde_json::to_vec(&ask).unwrap();
    assert_eq!(serde_json::from_slice::<Ask>(&json).unwrap(), ask);
    let answer = found(located(MINE, Some(Place::Outside {})));
    let json = serde_json::to_vec(&answer).unwrap();
    assert_eq!(serde_json::from_slice::<Answer>(&json).unwrap(), answer);

    assert!(answer.answers(&record(None)));
    assert!(!answer.answers(&record(Some(THEIRS))));
    assert!(!answer.answers(&known(None)));
    let told = |conversation| Answer::Known {
        conversation: Some(conversation),
    };
    assert!(told(located(MINE, None)).answers(&known(None)));
    assert!(!told(located(THEIRS, None)).answers(&known(None)));
    assert!(told(located(THEIRS, None)).answers(&known(Some(THEIRS))));

    let here = Place::Presentation {
        presentation_id: TerminalPresentationId::parse("00000000000000000000000000000001").unwrap(),
    };
    assert!(!found(located(MINE, Some(here))).answers(&record(None)));
}
