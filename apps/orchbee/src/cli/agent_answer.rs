//! What an Agent answered last, for the Agent that started it. `agent start` tells the Session who
//! started an Agent, and a wait that ends on Agents at rest asks what each of them answered last.
//! The Session decides who is given an answer. Wherever it gives none, the wait shows the end of
//! that Agent's screen instead, so nothing here fails a command.

use super::{
    agent_name, caller_context::CallerTerminal, command_interrupt::ArmedSignals, query, results,
    session_machines, wait_deadline::WaitDeadline,
};
use crate::{
    agent_runtime::wait_backoff,
    cli_outcome::{LastAnswer, WaitedState},
    local_client::LocalClient,
};
use orchbee_connection_handshake::AGENT_ORCHESTRATION;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    AgentLastAnswer, AgentLastAnswerAbsence, PanelAgentAction, PanelAgentOutcome,
    PanelAgentRequest, PanelAgentState, PresentationBinding, ProtocolVersion, SessionId,
    TerminalId, TerminalPresentationId, WorkerId,
};
use std::{
    sync::{Mutex, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// How often the Session is told or asked something while nobody answers. A computer short of
/// memory can stand still for half a minute, longer than one try lasts, and what is given up here
/// is lost to the caller.
const TRIES: usize = 3;
/// The pause before each further try.
const PAUSE: Duration = Duration::from_millis(500);
/// How long a try to tell the Session of a start may take, however little time the start has left.
const TELLS: Duration = Duration::from_secs(5);
/// How long the answers a wait shows may take together in one try. The Session answers each within
/// less.
const WITHIN: Duration = Duration::from_secs(12);
/// The most Agents asked about at once, each on a connection of its own.
const AT_ONCE: usize = 8;

/// Repeats `one` until it tells that it is over, `TRIES` times at most.
fn tries(wake: Option<LocalIo<'_>>, mut one: impl FnMut() -> bool) {
    for tried in 0..TRIES {
        if (tried > 0 && wait_backoff(wake, PAUSE)) || one() {
            return;
        }
    }
}

/// Tells the Session that the Agent in `caller`'s terminal started the one in `terminal`. Where no
/// Agent runs there, the Session refuses it, and a person or a script started that Agent.
pub(super) fn started(
    caller: &CallerTerminal,
    terminal: &str,
    deadline: Instant,
    signals: &ArmedSignals,
) {
    let wake = signals.poll_fd();
    tries(wake, || {
        let now = Instant::now();
        let deadline = deadline.min(now + query::ADMITS).max(now + TELLS);
        tell(caller, terminal, deadline, wake).is_some()
    });
}

/// One try of [`started`]; none where nobody answered. A refusal is an answer too, and leaves a
/// later wait with the Agent's screen.
fn tell(
    caller: &CallerTerminal,
    terminal: &str,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Option<()> {
    let (mut client, snapshot) = query::stream_snapshot(deadline, wake).ok()?;
    let action = results::terminal_rows(&snapshot)
        .into_iter()
        .find(|row| row.terminal_id == terminal)
        .filter(|_| client.server_serves(AGENT_ORCHESTRATION))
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
        client.panel_agent(request, deadline, wake).ok()?;
    }
    Some(())
}

/// What each of `agents` answered last, by its state as the wait for it ended and the Presentation
/// of its terminal; none for one that is not at rest, and for one whose answer the Session does not
/// give the Agent that runs this command. The wait's own time, `total`, ends the tries.
pub(super) fn last(agents: &[(WaitedState, &str)], total: WaitDeadline) -> Vec<Option<LastAnswer>> {
    let mut answers = vec![None; agents.len()];
    let mut asked: Vec<Asked> = agents
        .iter()
        .enumerate()
        .filter(|(_, (state, _))| rests(*state))
        .filter_map(|(at, (_, own))| Some((at, TerminalPresentationId::parse(own).ok()?)))
        .collect();
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name));
    if let Ok(Some(caller)) = caller
        && !asked.is_empty()
    {
        tries(None, || {
            if let Some(round) = ask_all(&caller, &asked) {
                for (at, answer) in round.given {
                    answers[at] = Some(answer);
                }
                asked = round.unanswered;
            }
            asked.is_empty() || total.expired(Instant::now())
        });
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

/// An Agent asked about: its place among them and the Presentation of its terminal.
type Asked = (usize, TerminalPresentationId);

/// What one try brought. An Agent in neither list has no answer for the one that asks.
#[derive(Default)]
struct Round {
    given: Vec<(usize, LastAnswer)>,
    /// Those that are asked about again: the Session, or their machine, did not answer.
    unanswered: Vec<Asked>,
}

/// One try to get the last answer of each Agent `asked` about for the one in `caller`'s terminal;
/// none where the Session did not answer at all.
fn ask_all(caller: &CallerTerminal, asked: &[Asked]) -> Option<Round> {
    let deadline = Instant::now() + WITHIN;
    let (client, snapshot) = query::stream_snapshot(deadline, None).ok()?;
    let own = caller
        .presentation(&snapshot)
        .and_then(|own| TerminalPresentationId::parse(&own).ok())
        .filter(|_| client.server_serves(AGENT_ORCHESTRATION));
    let Some(own) = own else {
        return Some(Round::default());
    };
    let left = Mutex::new(asked.to_vec());
    let next = || left.lock().unwrap_or_else(PoisonError::into_inner).pop();
    let ask_some = |client: Option<LocalClient>| {
        let mut round = Round::default();
        let Some(mut client) = client.or_else(|| query::reconnect_until(deadline, None).ok())
        else {
            return round;
        };
        while let Some((at, agent)) = next() {
            match ask(&mut client, &snapshot.session_id, &agent, &own, deadline) {
                Some(AgentLastAnswer::Given {
                    text,
                    omitted_bytes,
                }) => round.given.push((
                    at,
                    LastAnswer {
                        text,
                        omitted_bytes,
                    },
                )),
                None
                | Some(AgentLastAnswer::Absent {
                    reason: AgentLastAnswerAbsence::Unreachable,
                }) => round.unanswered.push((at, agent)),
                Some(AgentLastAnswer::Absent { .. }) => {}
            }
        }
        round
    };
    let ask_some = &ask_some;
    let mut round = thread::scope(|scope| {
        let others: Vec<_> = (1..asked.len().min(AT_ONCE))
            .map(|_| scope.spawn(move || ask_some(None)))
            .collect();
        let mut round = ask_some(Some(client));
        for other in others {
            let other = other.join().unwrap_or_default();
            round.given.extend(other.given);
            round.unanswered.extend(other.unanswered);
        }
        round
    });
    // A machine known to be away answers no sooner for being asked again.
    round.unanswered.retain(|(_, agent)| {
        agent_name::machine(&snapshot, agent.as_str())
            .is_none_or(|machine| session_machines::away(&machine).is_none())
    });
    Some(round)
}

/// What the Session says of one Agent's last answer; none where it did not answer. A refusal says
/// that there is none.
fn ask(
    client: &mut LocalClient,
    session: &SessionId,
    agent: &TerminalPresentationId,
    own: &TerminalPresentationId,
    deadline: Instant,
) -> Option<AgentLastAnswer> {
    let action = PanelAgentAction::LastAnswer {
        presentation_id: agent.clone(),
        starter_presentation_id: own.clone(),
    };
    let reply = client.panel_agent(request(session, action)?, deadline, None);
    Some(match reply.ok()?.outcome {
        PanelAgentOutcome::LastAnswer { answer, .. } => answer,
        _ => AgentLastAnswer::Absent {
            reason: AgentLastAnswerAbsence::NotFound,
        },
    })
}

pub(super) fn request(session: &SessionId, action: PanelAgentAction) -> Option<PanelAgentRequest> {
    Some(PanelAgentRequest {
        protocol_version: ProtocolVersion,
        request_id: query::request_id().ok()?,
        session_id: session.clone(),
        action,
    })
}
