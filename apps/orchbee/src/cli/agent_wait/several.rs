//! `agent wait` for several Agents: one held Client Connection reads them all until each meets a
//! condition at the same time, or one waits for an answer. Agents that write to each other hand
//! work back and forth, so one at rest may start again, and only all of them at rest end their
//! exchange. After an update the wait goes on with the Server that took the Session over.

use super::{PATIENCE, condition, terminal, wait_backoff};
use crate::{
    cli::{
        Failure, FailureKind, Output, agent_answer,
        agent_inbox::Inbox,
        agent_peer::{Agents, Caller, Peer},
        agent_projection, agent_request, agent_screen,
        command_interrupt::{ArmedSignals, Finish},
        execution, failure_output, output,
        query::{self, agent_read_details, terminal_agent},
        results::terminal_agent::answer_document,
        stale_retry::stale,
        wait_deadline::WaitDeadline,
    },
    cli_outcome::{LastAnswer, WaitDisplay, WaitedAgent, WaitedState},
    cli_text::CliText,
    invocation::{AgentTarget, AgentWaitCondition, AgentWaitTimeout, OutputFormat},
    local_client::{AgentReadOperation, LocalClient},
    localization::Locale,
};
use orchbee_workbench_protocol::PanelAgentState;
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// One read of all the Agents.
const READ: Duration = Duration::from_secs(5);
const PAUSE: Duration = Duration::from_millis(500);

/// An Agent the wait is for.
struct Awaited {
    /// As it was last seen.
    peer: Peer,
    now: Now,
    /// Whether the Server the wait reads from has shown it.
    shown: bool,
}

/// What the last read showed of an Agent.
enum Now {
    /// It runs, and its state meets these conditions.
    Runs(Vec<AgentWaitCondition>),
    Ended,
    /// Since then, nothing has told whether it still runs.
    Unseen(Instant),
}

/// The Agents as the wait ended.
struct Waited {
    source: Value,
    agents: Vec<Awaited>,
    observations: u64,
    inbox: Inbox,
}

struct Wait<'a> {
    until: &'a [AgentWaitCondition],
    timeout_ms: Option<u32>,
    start: Instant,
    total: WaitDeadline,
}

pub(in crate::cli) fn run(
    targets: &[AgentTarget],
    until: Option<&[AgentWaitCondition]>,
    timeout: Option<AgentWaitTimeout>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let failed = |failure| failure_output(failure, Some(format), locale);
    if let Err(failure) = execution::admit(execution::Capability::AgentProjection) {
        return failed(failure);
    }
    let start = Instant::now();
    let timeout_ms = agent_request::wait_timeout(timeout);
    let conditions = agent_request::wait_conditions(until);
    let prepared = terminal::admit(conditions)
        .and_then(|()| super::Own::read(until))
        .and_then(|own| Ok((own, WaitDeadline::new(start, timeout_ms)?)));
    let (own, total) = match prepared {
        Ok(prepared) => prepared,
        Err(failure) => return failed(failure),
    };
    let wait = Wait {
        until: conditions,
        timeout_ms,
        start,
        total,
    };
    let Ok(signals) = ArmedSignals::arm_interrupts() else {
        return failed(Failure::new(FailureKind::InternalFailure));
    };
    let waited = wait.run(targets, &own, &signals);
    let finalization = match signals.finish() {
        Ok(Finish::Clear) => None,
        Ok(Finish::Cancelled { finalization }) => Some(finalization),
        Err(_) => return failed(Failure::new(FailureKind::InternalFailure)),
    };
    let mut output = match waited {
        Ok(waited) => wait.outcome(&waited, format, locale),
        Err(_) if finalization.is_some() => failed(
            Failure::new(FailureKind::Cancelled)
                .failure_schema(crate::cli::schema::AGENT_FAILURE_ID)
                .details(agent_read_details(AgentReadOperation::Wait)),
        ),
        Err(failure) => failed(failure),
    };
    output.finalization = finalization;
    output
}

impl Wait<'_> {
    fn run(
        &self,
        targets: &[AgentTarget],
        own: &super::Own,
        signals: &ArmedSignals,
    ) -> Result<Waited, Failure> {
        let (mut client, mut waited) = self.find(targets, own, signals)?;
        // When the Session last answered, when the states were last read, and since when every
        // read has shown states that end the wait.
        let mut answered = Instant::now();
        let mut read = answered;
        let mut over = settled(&waited.agents).then_some(read);
        loop {
            let now = Instant::now();
            let expired = self.total.expired(now);
            // At its deadline the wait takes the states as they are.
            if over.is_some_and(|since| expired || read >= since + condition::LASTS) {
                return Ok(waited);
            }
            if expired {
                return Err(self.timeout("wait-deadline", Some(&waited)));
            }
            pause(signals, self.total.backoff(now, PAUSE))?;
            match self.look(&mut client, &mut waited, signals) {
                Ok(()) => {
                    answered = Instant::now();
                    read = answered;
                    over = settled(&waited.agents).then(|| over.unwrap_or(read));
                }
                // The workbench changed under the read, which showed nothing.
                Err(failure) if stale(&failure) => answered = Instant::now(),
                Err(failure) if passing(&failure) && answered.elapsed() < PATIENCE => {
                    over = None;
                    continue;
                }
                Err(failure) => return Err(failure),
            }
            let deadline = self.total.step(Instant::now(), READ)?;
            let ends = waited
                .inbox
                .ends_wait(&mut client, deadline, signals.poll_fd());
            if ends && over.is_none() {
                return Err(self.timeout("message-arrived", Some(&waited)));
            }
        }
    }

    /// Find every Agent `targets` names, each once. Where the look for them breaks off it begins
    /// again, for as long as the wait would later go on without an answer.
    fn find(
        &self,
        targets: &[AgentTarget],
        own: &super::Own,
        signals: &ArmedSignals,
    ) -> Result<(LocalClient, Waited), Failure> {
        let patient = self.total.step(Instant::now(), PATIENCE)?;
        let found = loop {
            let deadline = self.total.step(Instant::now(), query::ADMITS)?;
            match self.find_once(targets, own, deadline, signals) {
                Err(failure) if Instant::now() >= patient => break Err(failure),
                Err(failure) if stale(&failure) => {}
                Err(failure) if agent_projection::broke_off(&failure) => {
                    pause(signals, self.total.backoff(Instant::now(), PAUSE))?;
                }
                found => break found,
            }
        };
        match found {
            Err(failure)
                if self.total.expired(Instant::now())
                    && (failure.kind == FailureKind::Timeout
                        || stale(&failure)
                        || agent_projection::broke_off(&failure)) =>
            {
                Err(self.timeout("wait-deadline", None))
            }
            Err(failure) if failure.kind == FailureKind::Timeout => {
                Err(self.timeout("read-deadline", None))
            }
            found => found,
        }
    }

    fn find_once(
        &self,
        targets: &[AgentTarget],
        own: &super::Own,
        deadline: Instant,
        signals: &ArmedSignals,
    ) -> Result<(LocalClient, Waited), Failure> {
        let wake = signals.poll_fd();
        let (mut client, snapshot) = query::stream_snapshot(deadline, wake)?;
        let inbox = Inbox::of(own.terminal(), &snapshot);
        let agents = Agents::read(&mut client, snapshot, deadline, wake)?;
        let own = agents.caller(own.refused());
        let mut awaited: Vec<Awaited> = Vec::with_capacity(targets.len());
        for target in targets {
            let (peer, now) = match agents.named(&mut client, target, deadline, wake) {
                Ok(peer) => {
                    let met = condition::met(self.until, peer.state);
                    (peer, Now::Runs(met))
                }
                // As for one whose machine stops answering later.
                Err(failure) => {
                    let peer = agents.last_heard(&failure).ok_or(failure)?;
                    (peer, Now::Unseen(Instant::now()))
                }
            };
            if matches!(&own, Caller::Agent(own) if own.is(&peer)) {
                return Err(super::own_agent(Some(peer.display(Vec::new()))));
            }
            if awaited.iter().all(|other| !other.peer.is(&peer)) {
                awaited.push(Awaited {
                    peer,
                    now,
                    shown: true,
                });
            }
        }
        let waited = Waited {
            source: agents.source(),
            agents: awaited,
            observations: 1,
            inbox,
        };
        Ok((client, waited))
    }

    /// Read every Agent again, on a new connection where the last one ended.
    fn look(
        &self,
        client: &mut LocalClient,
        waited: &mut Waited,
        signals: &ArmedSignals,
    ) -> Result<(), Failure> {
        let deadline = self.total.step(Instant::now(), READ)?;
        let wake = signals.poll_fd();
        if client.generation().is_none() {
            *client = query::reconnect_until(deadline, wake)?;
            for agent in &mut waited.agents {
                agent.shown = false;
            }
        }
        let snapshot = query::read_agent_snapshot(client, deadline, wake)?;
        let agents = Agents::read(client, snapshot, deadline, wake)?;
        for agent in &mut waited.agents {
            if let Some(peer) = agents.again(&agent.peer) {
                agent.now = Now::Runs(condition::met(self.until, peer.state));
                agent.peer = peer;
                agent.shown = true;
                continue;
            }
            // A Server that has just taken over does not recognize a running Agent at once.
            let left = agent.shown && agents.left(client, &agent.peer, deadline, wake)?;
            agent.now = match agent.now {
                Now::Ended => Now::Ended,
                _ if left => Now::Ended,
                Now::Unseen(since) => Now::Unseen(since),
                Now::Runs(_) => Now::Unseen(Instant::now()),
            };
        }
        waited.source = agents.source();
        waited.observations = waited.observations.saturating_add(1);
        Ok(())
    }

    /// The failure of a wait that a deadline ended, with the Agents where they were found.
    fn timeout(&self, reason: &'static str, waited: Option<&Waited>) -> Failure {
        let agents = waited.map_or(&[][..], |waited| &waited.agents);
        let mut failure = terminal_agent::failure(FailureKind::Timeout, reason);
        let details = failure.details.get_or_insert_default();
        details.insert("timeoutMs".into(), json!(self.timeout_ms));
        details.insert("elapsedMs".into(), json!(self.elapsed_ms()));
        details.insert(
            "completedObservations".into(),
            json!(waited.map_or(0, |waited| waited.observations)),
        );
        if waited.is_some() {
            details.insert(
                "agents".into(),
                agents.iter().map(Awaited::document).collect(),
            );
        }
        failure.wait_display(WaitDisplay {
            until: self.until.to_vec(),
            step_budget_ms: (reason == "read-deadline")
                .then(|| u64::try_from(query::ADMITS.as_millis()).unwrap_or(u64::MAX)),
            agents: agents
                .iter()
                .map(|agent| agent.display(Vec::new(), None))
                .collect(),
        })
    }

    fn elapsed_ms(&self) -> u64 {
        u64::try_from(self.start.elapsed().as_millis()).unwrap_or(u64::MAX)
    }

    fn outcome(&self, waited: &Waited, format: OutputFormat, locale: Locale) -> Output {
        let asked: Vec<_> = waited
            .agents
            .iter()
            .map(|agent| (agent.state(), agent.peer.presentation.as_str()))
            .collect();
        let answers = agent_answer::last(&asked, self.total);
        let answered = waited.agents.iter().zip(answers);
        let encoded = match format {
            OutputFormat::Json => output::encode_document(&json!({
                "schema": "orchbee.agent.wait",
                "version": 1,
                "source": waited.source,
                "result": {
                    "kind": "agents-settled",
                    "agents": answered
                        .map(|(agent, answer)| {
                            let mut document = agent.document();
                            document["answer"] = answer_document(answer.as_ref());
                            document
                        })
                        .collect::<Value>(),
                    "wait": {
                        "until": self.until.iter().map(|c| c.as_str()).collect::<Vec<_>>(),
                        "timeoutMs": self.timeout_ms,
                        "observations": waited.observations,
                        "elapsedMs": self.elapsed_ms(),
                    },
                },
            })),
            OutputFormat::Text => {
                let shown = answered
                    .map(|(agent, answer)| {
                        let screen = match &answer {
                            Some(_) => Vec::new(),
                            None => agent_screen::after(agent.state(), &agent.peer.terminal),
                        };
                        agent.display(screen, answer)
                    })
                    .collect::<Vec<_>>();
                output::encode_text(&CliText::new(locale).cli_agents_waited(&shown))
            }
        };
        match encoded {
            Ok(stdout) => Output {
                status: 0,
                stdout,
                stderr: String::new(),
                finalization: None,
            },
            Err(_) => failure_output(
                Failure::new(FailureKind::OutputTooLarge),
                Some(format),
                locale,
            ),
        }
    }
}

/// Whether the states end the wait: each Agent meets a condition or has ended, or one of them
/// waits for an answer, which the others may wait for in turn.
fn settled(agents: &[Awaited]) -> bool {
    let met = |agent: &Awaited| match &agent.now {
        Now::Runs(met) => !met.is_empty(),
        Now::Ended => true,
        Now::Unseen(since) => since.elapsed() >= PATIENCE,
    };
    let asks = |agent: &Awaited| match &agent.now {
        Now::Runs(met) => agent.peer.state == PanelAgentState::Blocked && !met.is_empty(),
        Now::Ended | Now::Unseen(_) => false,
    };
    agents.iter().all(met) || agents.iter().any(asks)
}

impl Awaited {
    fn state(&self) -> WaitedState {
        match self.now {
            Now::Runs(_) => WaitedState::Is(self.peer.state),
            Now::Ended => WaitedState::Ended,
            Now::Unseen(_) => WaitedState::Unseen,
        }
    }

    fn display(&self, screen: Vec<String>, answer: Option<LastAnswer>) -> WaitedAgent {
        WaitedAgent {
            agent: self.peer.display(screen),
            state: self.state(),
            answer,
        }
    }

    fn document(&self) -> Value {
        let mut document = self.peer.document();
        document["state"] = json!(match self.now {
            Now::Runs(_) => self.peer.status(),
            Now::Ended => "ended",
            Now::Unseen(_) => "unknown",
        });
        document["matchedConditions"] = match &self.now {
            Now::Runs(met) => met.iter().map(|c| c.as_str()).collect(),
            Now::Ended | Now::Unseen(_) => json!([]),
        };
        document
    }
}

/// Whether the Session may still answer after `failure`: the workbench outran the read, or the
/// connection ended, as an update ends it.
fn passing(failure: &Failure) -> bool {
    stale(failure)
        || matches!(
            failure.kind,
            FailureKind::TransportLoss
                | FailureKind::Timeout
                | FailureKind::ServiceUnavailable
                | FailureKind::ConnectionCapacity
        )
}

fn pause(signals: &ArmedSignals, pause: Duration) -> Result<(), Failure> {
    if wait_backoff(signals.poll_fd(), pause) {
        Err(Failure::new(FailureKind::Cancelled))
    } else {
        Ok(())
    }
}
