//! What an Agent answered last, for the Agent that started it. `agent start` tells the Session who
//! started an Agent, and a wait that ends on Agents at rest asks what each of them answered last.
//! The Session decides who is given an answer. Wherever it gives none, the wait shows the end of
//! that Agent's screen instead, so nothing here fails a command.

use super::{caller_context::CallerTerminal, command_interrupt::ArmedSignals, query, results};
use crate::{
    cli_outcome::{LastAnswer, WaitedState},
    local_client::LocalClient,
};
use orchbee_connection_handshake::AGENT_ORCHESTRATION;
use orchbee_workbench_protocol::{
    AgentLastAnswer, PanelAgentAction, PanelAgentOutcome, PanelAgentRequest, PanelAgentState,
    PresentationBinding, ProtocolVersion, SessionId, TerminalId, TerminalPresentationId, WorkerId,
};
use std::{
    sync::{Mutex, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// How long the answers a wait shows may take together. The Session answers each within less.
const WITHIN: Duration = Duration::from_secs(12);
/// The most Agents asked about at once, each on a connection of its own.
const AT_ONCE: usize = 8;

/// Tells the Session that the Agent in `caller`'s terminal started the one in `terminal`. Where no
/// Agent runs there, the Session refuses it, and a person or a script started that Agent.
pub(super) fn started(
    caller: &CallerTerminal,
    terminal: &str,
    deadline: Instant,
    signals: &ArmedSignals,
) {
    let deadline = deadline.min(Instant::now() + query::ADMITS);
    let wake = signals.poll_fd();
    let Ok((mut client, snapshot)) = query::stream_snapshot(deadline, wake) else {
        return;
    };
    if !client.server_serves(AGENT_ORCHESTRATION) {
        return;
    }
    let action = results::terminal_rows(&snapshot)
        .into_iter()
        .find(|row| row.terminal_id == terminal)
        .and_then(|row| {
            Some(PanelAgentAction::StartedBy {
                presentation_id: TerminalPresentationId::parse(&row.presentation_id).ok()?,
                expected_binding: PresentationBinding {
                    worker_id: WorkerId::parse(&row.worker_id).ok()?,
                    terminal_id: TerminalId::parse(&row.terminal_id).ok()?,
                },
                starter_presentation_id: caller
                    .presentation(&snapshot)
                    .and_then(|own| TerminalPresentationId::parse(&own).ok())?,
            })
        });
    if let Some(action) = action
        && let Some(request) = request(&snapshot.session_id, action)
    {
        // A refusal leaves a later wait with the Agent's screen.
        drop(client.panel_agent(request, deadline, wake));
    }
}

/// What each of `agents` answered last, by its state as the wait for it ended and the Presentation
/// of its terminal; none for one that is not at rest, and for one whose answer the Session does not
/// give the Agent that runs this command.
pub(super) fn last(agents: &[(WaitedState, &str)]) -> Vec<Option<LastAnswer>> {
    let mut answers = vec![None; agents.len()];
    let asked: Vec<(usize, TerminalPresentationId)> = agents
        .iter()
        .enumerate()
        .filter(|(_, (state, _))| rests(*state))
        .filter_map(|(at, (_, own))| Some((at, TerminalPresentationId::parse(own).ok()?)))
        .collect();
    if !asked.is_empty() {
        for (at, answer) in given(asked).unwrap_or_default() {
            answers[at] = Some(answer);
        }
    }
    answers
}

/// Whether an Agent in `state` has finished its turn, as far as the state tells.
const fn rests(state: WaitedState) -> bool {
    matches!(
        state,
        WaitedState::Is(
            PanelAgentState::Idle
                | PanelAgentState::Done
                | PanelAgentState::Error
                | PanelAgentState::Unknown
        )
    )
}

/// The answers the Session gives for the Agents `asked` about, each with its place.
fn given(asked: Vec<(usize, TerminalPresentationId)>) -> Option<Vec<(usize, LastAnswer)>> {
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name)).ok()??;
    let deadline = Instant::now() + WITHIN;
    let (client, snapshot) = query::stream_snapshot(deadline, None).ok()?;
    if !client.server_serves(AGENT_ORCHESTRATION) {
        return None;
    }
    let own = TerminalPresentationId::parse(&caller.presentation(&snapshot)?).ok()?;
    let at_once = asked.len().min(AT_ONCE);
    let asked = Mutex::new(asked);
    let next = || asked.lock().unwrap_or_else(PoisonError::into_inner).pop();
    let ask_all = |client: Option<LocalClient>| {
        let mut answers = Vec::new();
        let Some(mut client) = client.or_else(|| query::reconnect_until(deadline, None).ok())
        else {
            return answers;
        };
        while let Some((at, agent)) = next() {
            let answer = ask(&mut client, &snapshot.session_id, agent, &own, deadline);
            answers.extend(answer.map(|answer| (at, answer)));
        }
        answers
    };
    let ask_all = &ask_all;
    Some(thread::scope(|scope| {
        let others: Vec<_> = (1..at_once)
            .map(|_| scope.spawn(move || ask_all(None)))
            .collect();
        let mut answers = ask_all(Some(client));
        for other in others {
            answers.extend(other.join().unwrap_or_default());
        }
        answers
    }))
}

fn ask(
    client: &mut LocalClient,
    session: &SessionId,
    agent: TerminalPresentationId,
    own: &TerminalPresentationId,
    deadline: Instant,
) -> Option<LastAnswer> {
    let action = PanelAgentAction::LastAnswer {
        presentation_id: agent,
        starter_presentation_id: own.clone(),
    };
    let request = request(session, action)?;
    let reply = client.panel_agent(request, deadline, None).ok()?;
    match reply.outcome {
        PanelAgentOutcome::LastAnswer {
            answer:
                AgentLastAnswer::Given {
                    text,
                    omitted_bytes,
                },
            ..
        } => Some(LastAnswer {
            text,
            omitted_bytes,
        }),
        _ => None,
    }
}

pub(super) fn request(session: &SessionId, action: PanelAgentAction) -> Option<PanelAgentRequest> {
    Some(PanelAgentRequest {
        protocol_version: ProtocolVersion,
        request_id: query::request_id().ok()?,
        session_id: session.clone(),
        action,
    })
}
