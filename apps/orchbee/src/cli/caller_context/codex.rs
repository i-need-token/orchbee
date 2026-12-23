//! Which terminal a command of Codex belongs to. Codex runs the commands of all its terminals in
//! one server it keeps in the background, whose environment is that of the terminal it was first
//! started in, so `ORCHBEE_TERMINAL_ID` is the same in all of them, or missing where that was no
//! terminal of Orchbee. What is a command's own is its conversation, and the Session tells which
//! one the Codex in each terminal is on.

use crate::{
    cli::query,
    local_client::{Cancellation, StreamEvent, Subscription},
    machine_agents,
};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence, AgentConversationPresence,
    MAXIMUM_MULTIPLEX_STREAMS, PanelAgentAction, PanelAgentOutcome, PanelAgentRequest,
    PresentationBinding, ProtocolVersion, StreamMode, TerminalId, WorkbenchRequest,
    WorkbenchResponse, read_workbench_response,
};
use std::time::{Duration, Instant};

/// Codex names the conversation of a command here, also for a subagent's; an older one does not.
pub(super) use orchbee_local_runtime::CODEX_CONVERSATION_VARIABLE as CONVERSATION;
/// How long the Session may take to tell; the environment decides without its answer.
const BUDGET: Duration = Duration::from_secs(2);
const POLL: Duration = Duration::from_millis(5);
/// Terminals asked at a time, half of what one connection may have open.
const TERMINALS: usize = MAXIMUM_MULTIPLEX_STREAMS / 2;

/// The caller, as far as the conversation decides it.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Decision {
    /// Nothing tells it from the terminal the environment names.
    Named,
    /// The Codex of this terminal alone is on the conversation.
    On(PresentationBinding),
    /// The terminal the environment names is not known to be the caller, and no other one is.
    Unknown,
}

/// The terminal whose Codex is on `conversation`, for a command whose environment names `named`.
pub(super) fn decide(conversation: &str, named: Option<&TerminalId>) -> Decision {
    conversations(Instant::now() + BUDGET)
        .map_or(Decision::Named, |found| choose(conversation, named, &found))
}

fn choose(
    conversation: &str,
    named: Option<&TerminalId>,
    found: &[(PresentationBinding, AgentConversation)],
) -> Decision {
    let is_named = |binding: &PresentationBinding| Some(&binding.terminal_id) == named;
    let on: Vec<_> = (found.iter())
        .filter(|(_, answer)| {
            matches!(answer, AgentConversation::Located { conversation_id, agent, .. }
                if conversation_id == conversation && *agent != AgentConversationPresence::Left)
        })
        .map(|(binding, _)| binding)
        .collect();
    let known = match on[..] {
        [only] => return Decision::On(only.clone()),
        // The named terminal is not the caller while its Codex is on another conversation, and may
        // not be while the conversation of another terminal's Codex is not known. One that shows no
        // Codex may still be, as where another program there runs one.
        [] => !found.iter().any(|(binding, answer)| match answer {
            AgentConversation::Located { agent, .. } => {
                *agent != AgentConversationPresence::Left && is_named(binding)
            }
            AgentConversation::Absent { reason } => {
                !is_named(binding)
                    && matches!(
                        reason,
                        AgentConversationAbsence::NotFound
                            | AgentConversationAbsence::SharedDirectory
                    )
            }
        }),
        // Several terminals show the conversation, and any of them may be meant.
        _ => on.iter().any(|binding| is_named(binding)),
    };
    if known {
        Decision::Named
    } else {
        Decision::Unknown
    }
}

/// The conversation of each terminal that shows Codex, or `None` when the Session does not tell in
/// time.
fn conversations(deadline: Instant) -> Option<Vec<(PresentationBinding, AgentConversation)>> {
    let (mut client, snapshot) = query::multiplexed_snapshot(deadline).ok()?;
    if !client.server_serves(orchbee_connection_handshake::AGENT_CONVERSATION_RECORD) {
        return None;
    }
    let states =
        machine_agents::read_states_at(&mut client, &snapshot, deadline, Cancellation::new(None))
            .ok()?;
    let codex: Vec<_> = (states.placements.iter())
        .filter(|placement| {
            (states.observed.get(&placement.member))
                .and_then(Option::as_ref)
                .is_some_and(|state| state.agent.as_deref() == Some("codex"))
        })
        .collect();
    let origin = client.origin();
    let mut found = Vec::with_capacity(codex.len());
    for terminals in codex.chunks(TERMINALS) {
        let asked = (terminals.iter())
            .map(|placement| {
                let request = WorkbenchRequest::PanelAgent(PanelAgentRequest {
                    protocol_version: ProtocolVersion,
                    request_id: query::request_id().ok()?,
                    session_id: snapshot.session_id.clone(),
                    action: PanelAgentAction::Conversation {
                        presentation_id: placement.member.clone(),
                        last: None,
                        subagent_id: None,
                    },
                });
                let stream = origin.subscribe(&request, StreamMode::State).ok()?;
                Some((placement.terminal.clone(), stream))
            })
            .collect::<Option<Vec<_>>>()?;
        for (binding, stream) in asked {
            found.push((binding, first(&stream, deadline)?));
        }
    }
    Some(found)
}

/// The first answer of the conversation stream `stream`.
fn first(stream: &Subscription, deadline: Instant) -> Option<AgentConversation> {
    loop {
        match stream.poll().ok()? {
            Some(StreamEvent::Record(bytes)) => {
                let WorkbenchResponse::PanelAgent(answer) =
                    read_workbench_response(&mut std::io::Cursor::new(bytes)).ok()?
                else {
                    return None;
                };
                let PanelAgentOutcome::Conversation { conversation, .. } = answer.outcome else {
                    return None;
                };
                return Some(conversation);
            }
            Some(StreamEvent::Gap | StreamEvent::Disconnected) => return None,
            None if Instant::now() >= deadline => return None,
            None => std::thread::sleep(POLL),
        }
    }
}

#[cfg(test)]
mod tests;
