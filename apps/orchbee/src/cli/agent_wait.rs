//! `agent wait`: one held Client Connection polls the canonical session
//! document under a single monotonic total deadline until a requested
//! condition matches, the revision fence refuses, the session answer is
//! terminal, or the budget lands. The whole loop runs inside the same
//! armed interruption owner as every Agent read: the wake descriptor joins
//! each exchange and each private backoff sleep, the session is dropped
//! before the single `finish` arbitration, and nothing projects to a
//! `Failure` before that arbitration.
//!
//! Windows also observes contiguous canonical change pages, preserving a
//! transient match separately from the latest detail. Linux retains sampled
//! polling. `--after-revision` is a global fence, not a turn identity.

use orchbee_local_ipc::LocalIo as BorrowedFd;
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::{
    AgentGetOutcome, AgentObservationFreshness, AgentReadRequest, AgentReadResult,
    AgentSafeInteger, AgentSemanticStatus, AgentSessionDetail, AgentSessionId, AgentWireError,
    ObapRequestId,
};
use serde_json::json;

use super::query::{
    self, AGENT_TOTAL_BUDGET, AgentAdmissionError, AgentCancelled, AgentQueryError,
    agent_protocol_invalid, agent_read_details, agent_session_details, agent_session_rejection,
    agent_session_until, agent_unavailable_details, classify_agent_read, classify_connect,
    is_deadline_elapsed, obap_request_id,
};
use crate::cli::caller_context::CallerTerminal;
use crate::cli::command_interrupt::{ArmedSignals, Finish};
use crate::cli::results::{AgentWaitDoc, AgentWaitHistory, Projection, agent_source};
use crate::cli::wait_deadline::WaitDeadline;
use crate::cli::{
    Failure, FailureKind, agent_answer, agent_projection, agent_request, agent_screen,
    session_machines,
};
use crate::cli_outcome::{AgentDisplay, WaitDisplay};
use crate::invocation::{AgentWaitCondition, AgentWaitTimeout, OutputFormat};
use crate::local_client::{AgentExchangeError, AgentExchangeFailure, AgentReadOperation};
use crate::local_client::{LocalClient, exchange_wake_fault, exchange_wake_ready};

/// How long a wait goes on without the Session, or without an Agent whose terminal nothing serves.
/// An update takes them away for seconds; a Session that was stopped gives no answer again.
const PATIENCE: Duration = Duration::from_mins(1);
/// The private first poll interval — no public flag exposes it.
const WAIT_POLL_INITIAL: Duration = Duration::from_millis(50);
/// Consecutive quiet polls double the interval up to this ceiling.
const WAIT_POLL_MAXIMUM: Duration = Duration::from_millis(500);

use super::query::{AgentJournal, JournalError};

/// `agent wait`: the armed span owns the whole wait — one admitted Client
/// Session held across every poll, one absolute deadline covering
/// admission, all Gets, and all backoff. The decisive Get's request
/// identity is the emitted document's only honest source. A match carries
/// what its Agent answered last, where the Session gives that to the caller;
/// in `text` it otherwise shows the end of that Agent's terminal.
pub(crate) fn agent_wait(
    target: &crate::invocation::AgentTarget,
    until: Option<&[AgentWaitCondition]>,
    after_revision: Option<AgentSafeInteger>,
    timeout: Option<AgentWaitTimeout>,
    selected: Option<&orchbee_workbench_protocol::WorkbenchClientId>,
    format: OutputFormat,
) -> Result<(serde_json::Value, Projection), AgentQueryError> {
    crate::cli::execution::admit(crate::cli::execution::Capability::CanonicalAgentRead)
        .map_err(AgentQueryError::Admission)?;
    crate::cli::execution::admit_agent_target(target).map_err(AgentQueryError::Admission)?;
    if selected.is_some() {
        crate::cli::execution::admit(crate::cli::execution::Capability::AgentProjection)
            .map_err(AgentQueryError::Admission)?;
    }
    let own = Own::read(until).map_err(AgentQueryError::Admission)?;
    let until = agent_request::wait_conditions(until);
    let timeout_ms = agent_request::wait_timeout(timeout);
    let start = Instant::now();
    let total = WaitDeadline::new(start, timeout_ms).map_err(AgentQueryError::Admission)?;
    let armed = ArmedSignals::arm_interrupts()
        .map_err(|_| AgentQueryError::Admission(Failure::new(FailureKind::InternalFailure)))?;
    let attempt = agent_wait_finish(
        total,
        start,
        AGENT_TOTAL_BUDGET,
        target,
        Some(&own),
        until,
        after_revision,
        timeout_ms,
        selected,
        armed,
        agent_session_until,
    )?;
    let mut answer = classify_wait_attempt(attempt)?;
    if let Projection::AgentTerminalWait(matched) = &mut answer.1
        && let Some(shown) = &mut matched.shown
    {
        let own = matched.read.observation.binding.presentation_id.as_str();
        let waited = &mut shown.agent;
        waited.answer = agent_answer::last(&[(waited.state, own)], total)
            .pop()
            .flatten();
        if format == OutputFormat::Text && waited.answer.is_none() {
            waited.agent.screen = agent_screen::after(waited.state, &shown.terminal);
            waited.agent.unreachable = session_machines::away(&shown.machine);
        }
    }
    Ok(answer)
}

/// The terminal a wait runs in, if any, whose Agent may be the one that waits.
pub(in crate::cli) struct Own {
    terminal: Option<CallerTerminal>,
    refused: bool,
}

impl Own {
    fn read(until: Option<&[AgentWaitCondition]>) -> Result<Self, Failure> {
        let terminal = CallerTerminal::read_optional(|name| std::env::var_os(name));
        Ok(match until {
            None => Self {
                terminal: terminal?,
                refused: true,
            },
            Some(_) => Self {
                terminal: terminal.unwrap_or_default(),
                refused: false,
            },
        })
    }

    const fn terminal(&self) -> Option<&CallerTerminal> {
        self.terminal.as_ref()
    }

    /// It, where a wait for the Agent there would never end: that Agent works for as long as the
    /// command runs. None where `--until` was given, which may name that very state.
    fn refused(&self) -> Option<&CallerTerminal> {
        self.terminal().filter(|_| self.refused)
    }
}

/// The refusal to wait for the Agent that runs the command.
fn own_agent(own: Option<AgentDisplay>) -> Failure {
    let failure = query::terminal_agent::failure(FailureKind::Rejected, "own-agent");
    match own {
        Some(own) => failure.agent_display(own),
        None => failure,
    }
}

/// `agent start --wait-ready`: one wait inside the start's own armed span. The span's owner
/// arbitrates any wake after the start, so this half never calls `finish`; a wake surfaces as
/// `internal-failure` for that owner to weigh.
pub(in crate::cli) fn agent_wait_armed(
    target: &crate::invocation::AgentTarget,
    until: &[AgentWaitCondition],
    timeout_ms: u32,
    armed: &mut ArmedSignals,
) -> Result<(serde_json::Value, Projection), AgentQueryError> {
    crate::cli::execution::admit(crate::cli::execution::Capability::CanonicalAgentRead)
        .map_err(AgentQueryError::Admission)?;
    crate::cli::execution::admit_agent_target(target).map_err(AgentQueryError::Admission)?;
    let start = Instant::now();
    let total = WaitDeadline::new(start, Some(timeout_ms)).map_err(AgentQueryError::Admission)?;
    classify_wait_attempt(agent_wait_span(
        total,
        start,
        AGENT_TOTAL_BUDGET,
        target,
        None,
        until,
        None,
        Some(timeout_ms),
        None,
        armed,
        agent_session_until,
    ))
}

/// The armed span's finish half, separated exactly like
/// `agent_armed_finish` so a recording watch can prove the held session
/// is already dropped when the arbitration read runs: `agent_wait_span`
/// owns the session and drops it before returning; only then does
/// `armed.finish()` read the signal descriptor. `Clear` hands the raw
/// attempt back; `Cancelled` answers the typed 130 family and publishes
/// no source.
#[expect(clippy::too_many_arguments)]
fn agent_wait_finish(
    total: WaitDeadline,
    start: Instant,
    read_budget: Duration,
    target: &crate::invocation::AgentTarget,
    own: Option<&Own>,
    until: &[AgentWaitCondition],
    after_revision: Option<AgentSafeInteger>,
    timeout_ms: Option<u32>,
    selected: Option<&orchbee_workbench_protocol::WorkbenchClientId>,
    mut armed: ArmedSignals,
    acquire: impl FnOnce(Instant, Option<BorrowedFd<'_>>) -> Result<LocalClient, AgentAdmissionError>,
) -> Result<WaitAttempt, AgentQueryError> {
    let attempt = {
        agent_wait_span(
            total,
            start,
            read_budget,
            target,
            own,
            until,
            after_revision,
            timeout_ms,
            selected,
            &mut armed,
            acquire,
        )
    };
    match armed.finish() {
        Err(_) => Err(match attempt {
            WaitAttempt::Admission(_) => {
                AgentQueryError::Admission(Failure::new(FailureKind::InternalFailure))
            }
            _ => AgentQueryError::Read(Failure::new(FailureKind::InternalFailure)),
        }),
        Ok(Finish::Cancelled { finalization, .. }) => {
            Err(AgentQueryError::Cancelled(Box::new(AgentCancelled {
                // A cancelled wait carries no source: only a trustworthy
                // semantic answer may publish the correlated request
                // identity.
                failure: Failure::new(FailureKind::Cancelled)
                    .details(agent_read_details(AgentReadOperation::Wait)),
                finalization,
            })))
        }
        Ok(Finish::Clear) => Ok(attempt),
    }
}

/// The armed wait span's retained raw outcome — the same arbitration
/// discipline as `AgentAttempt`: nothing projects to a `Failure` before
/// the signal owner's single arbitration, so a provisional wake marker
/// survives intact to that point.
enum WaitAttempt {
    /// The span never reached an admitted session — generic failure family.
    Admission(AgentAdmissionError),
    /// The wake descriptor reported readiness during a backoff or an
    /// exchange surfaced a provisional wake marker — the owner's
    /// arbitration decides; `Clear` classifies it as `internal-failure`.
    Wake,
    /// A settled outcome: the decisive Get's identity plus the matched
    /// document, or an already-classified wait failure.
    Done(Result<(ObapRequestId, AgentWaitDoc), Failure>),
    TerminalDone(Result<Box<crate::cli::results::terminal_agent::Matched>, Failure>),
}

/// Facts the last completed observation carried, for honest timeout
/// details — absent entirely when zero observations completed, never
/// invented.
struct WaitObservation {
    status: &'static str,
    freshness: AgentObservationFreshness,
    revision: AgentSafeInteger,
}

/// Why a wait ended at a deadline — two distinct honest reasons, never
/// conflated into one generic timeout.
#[derive(Clone, Copy)]
enum WaitDeadlineReason {
    /// `now >= total`: admission, every read, and every backoff together
    /// spent the whole shared budget.
    Total,
    /// The per-read bound `min(now + read_budget, total)` fired while
    /// `total` still had room. The held session is already retired by the
    /// exchange and is never re-admitted; the details record the budget
    /// actually admitted so the early stop is explicit — it does NOT mean
    /// the requested conditions were absent for the whole wait.
    Read { budget_ms: u64 },
}

/// One look for the Agent `target` names, on a new connection where the last one ended, with the
/// snapshot it was found in where the wait `keeps` that.
fn look(
    client: &mut LocalClient,
    target: &crate::invocation::AgentTarget,
    keeps: bool,
    deadline: Instant,
    wake: Option<BorrowedFd<'_>>,
) -> Result<
    (
        Option<orchbee_workbench_protocol::Snapshot>,
        query::agent_target::NamedTarget,
    ),
    Failure,
> {
    if client.generation().is_none() {
        *client = query::reconnect_until(deadline, wake)?;
    }
    let snapshot = keeps
        .then(|| query::read_agent_snapshot(client, deadline, wake))
        .transpose()?;
    let resolved =
        query::agent_target::resolve_named(client, target, snapshot.as_ref(), deadline, wake)?;
    Ok((snapshot, resolved))
}

/// The armed wait span body: admission under the borrowed wake descriptor,
/// then per-poll `settle → Get → evaluate → backoff` — the session is
/// dropped before the caller's finish arbitration. Each Get mints its own
/// request identity and runs under `min(read_budget, remaining total)`;
/// a session-retiring or ambiguous exchange is a definite typed outcome,
/// never a re-admission.
#[expect(clippy::too_many_arguments)]
fn agent_wait_span(
    total: WaitDeadline,
    start: Instant,
    read_budget: Duration,
    target: &crate::invocation::AgentTarget,
    own: Option<&Own>,
    until: &[AgentWaitCondition],
    after_revision: Option<AgentSafeInteger>,
    timeout_ms: Option<u32>,
    selected: Option<&orchbee_workbench_protocol::WorkbenchClientId>,
    signals: &mut ArmedSignals,
    acquire: impl FnOnce(Instant, Option<BorrowedFd<'_>>) -> Result<LocalClient, AgentAdmissionError>,
) -> WaitAttempt {
    let extended =
        crate::cli::execution::admit(crate::cli::execution::Capability::AgentProjection).is_ok();
    let admission = match total.step(Instant::now(), query::ADMITS) {
        Ok(deadline) => deadline,
        Err(failure) => return WaitAttempt::Admission(AgentAdmissionError::Preamble(failure)),
    };
    let mut client = match acquire(admission, signals.poll_fd()) {
        Err(error) => return WaitAttempt::Admission(error),
        Ok(client) => client,
    };
    let mut resolve_deadline = match total.step(Instant::now(), read_budget) {
        Ok(deadline) => deadline,
        Err(failure) => return WaitAttempt::Done(Err(failure)),
    };
    // A look for the Agent that shows nothing is made again for as long as the wait would go on
    // later: a change elsewhere outran it, the Agent's machine did not answer, or the connection
    // ended.
    let patient = match total.step(Instant::now(), PATIENCE) {
        Ok(deadline) => deadline,
        Err(failure) => return WaitAttempt::Done(Err(failure)),
    };
    let mut snapshot = None;
    let session_id = if extended {
        let mut silent = None;
        let resolved = loop {
            let looked = look(
                &mut client,
                target,
                selected.is_some(),
                resolve_deadline,
                signals.poll_fd(),
            );
            let failure = match looked {
                Ok((seen, resolved)) => {
                    snapshot = seen;
                    break Ok(resolved);
                }
                Err(failure) => failure,
            };
            let outrun = crate::cli::stale_retry::stale(&failure);
            if !outrun
                && !agent_projection::broke_off(&failure)
                && failure.kind != FailureKind::Timeout
                && client.generation().is_some()
            {
                break Err(failure);
            }
            silent = silent_machine(&failure).or(silent);
            if total.expired(Instant::now()) {
                break Err(unfound(until, timeout_ms, start, silent));
            }
            if Instant::now() >= patient {
                break Err(failure);
            }
            let pause = if outrun {
                WAIT_POLL_INITIAL
            } else {
                WAIT_POLL_MAXIMUM
            };
            if wait_backoff(signals.poll_fd(), total.backoff(Instant::now(), pause)) {
                return WaitAttempt::Wake;
            }
            resolve_deadline = match total.step(Instant::now(), read_budget) {
                Ok(deadline) => deadline,
                Err(failure) => return WaitAttempt::Done(Err(failure)),
            };
        };
        match resolved {
            Ok(resolved) => match resolved.target {
                orchbee_agent_observation_protocol::AgentNameTarget::Session { session_id } => {
                    session_id
                }
                orchbee_agent_observation_protocol::AgentNameTarget::Terminal { binding } => {
                    return WaitAttempt::TerminalDone(terminal::admit(until).and_then(|()| {
                        terminal::observe(
                            &mut client,
                            terminal::Options {
                                selected,
                                target,
                                own,
                                binding: &binding,
                                until,
                                after_revision,
                                timeout_ms,
                                acts_within: terminal::READ_BUDGET,
                                start,
                                total,
                            },
                            None,
                            signals,
                        )
                        .map(Box::new)
                    }));
                }
            },
            Err(failure) => return WaitAttempt::Done(Err(failure)),
        }
    } else {
        if selected.is_some() {
            snapshot = match query::read_agent_snapshot(
                &mut client,
                resolve_deadline,
                signals.poll_fd(),
            ) {
                Ok(snapshot) => Some(snapshot),
                Err(failure) => return WaitAttempt::Done(Err(failure)),
            };
        }
        match query::agent_target::resolve_on_session(
            &mut client,
            target,
            snapshot.as_ref(),
            resolve_deadline,
            signals.poll_fd(),
        ) {
            Ok(resolved) => resolved.session_id,
            Err(failure) => return WaitAttempt::Done(Err(failure)),
        }
    };
    let session_id = &session_id;
    let mut observations: u64 = 0;
    let mut last: Option<WaitObservation> = None;
    let mut backoff = WAIT_POLL_INITIAL;
    let mut first_evaluation = true;
    let mut journal = extended.then(AgentJournal::default);

    let outcome = loop {
        // Post-step total settlement before any new step: an expired
        // shared budget is always the wait's own timeout.
        if total.expired(Instant::now()) {
            break wait_timeout(
                until,
                WaitDeadlineReason::Total,
                timeout_ms,
                start,
                observations,
                last.as_ref(),
            );
        }
        let historical = if let Some(journal) = journal.as_mut() {
            let now = Instant::now();
            let deadline = match total.step(now, read_budget) {
                Ok(deadline) => deadline,
                Err(failure) => break WaitAttempt::Done(Err(failure)),
            };
            let result = journal.read(&mut client, deadline, signals.poll_fd());
            if total.expired(Instant::now()) {
                break wait_timeout(
                    until,
                    WaitDeadlineReason::Total,
                    timeout_ms,
                    start,
                    observations,
                    last.as_ref(),
                );
            }
            match result {
                Ok((source, changes)) => changes.into_iter().find_map(|change| {
                    if change.session.session_id != *session_id
                        || after_revision
                            .is_some_and(|fence| change.revision.value() <= fence.value())
                    {
                        return None;
                    }
                    let conditions: Vec<_> = until
                        .iter()
                        .copied()
                        .filter(|condition| {
                            status_matches(
                                *condition,
                                change.session.observation.freshness,
                                &change.session.status,
                            )
                        })
                        .collect();
                    (!conditions.is_empty()).then_some((source.clone(), change, conditions))
                }),
                Err(JournalError::Failure(failure)) => {
                    break WaitAttempt::Done(Err(failure));
                }
                Err(JournalError::Exchange(error)) => {
                    if wait_wake_marker(&error) {
                        break WaitAttempt::Wake;
                    }
                    if wait_deadline_elapsed(&error) {
                        break wait_timeout(
                            until,
                            WaitDeadlineReason::Read {
                                budget_ms: deadline.duration_since(now).as_millis() as u64,
                            },
                            timeout_ms,
                            start,
                            observations,
                            last.as_ref(),
                        );
                    }
                    break WaitAttempt::Done(Err(classify_agent_read(
                        error,
                        AgentReadOperation::Wait,
                    )));
                }
            }
        } else {
            None
        };
        let request_id = match obap_request_id() {
            Ok(request_id) => request_id,
            Err(failure) => break WaitAttempt::Done(Err(failure)),
        };
        let now = Instant::now();
        let read_deadline = match total.step(now, read_budget) {
            Ok(deadline) => deadline,
            Err(failure) => break WaitAttempt::Done(Err(failure)),
        };
        // The budget this poll's Get was actually admitted with: the
        // read-deadline reason records it verbatim.
        let attention = if let (Some(selected), Some(snapshot)) = (selected, snapshot.as_ref()) {
            let client_start = Instant::now();
            let client_deadline = read_deadline.min(client_start + Duration::from_secs(2));
            match crate::cli::agent_view::workflow::read(
                &mut client,
                snapshot,
                selected,
                session_id,
                client_deadline,
                signals,
            ) {
                Ok(read) => Some(read),
                Err(failure) => {
                    break client_wait_failure(
                        failure,
                        until,
                        total,
                        timeout_ms,
                        start,
                        observations,
                        last.as_ref(),
                        client_deadline
                            .saturating_duration_since(client_start)
                            .as_millis() as u64,
                    );
                }
            }
        } else {
            None
        };
        // The poll's own `min(read_budget, remaining)` bound as admitted at `now`; the Client
        // read above spends from it but does not change what was admitted.
        let read_budget_ms = read_deadline
            .saturating_duration_since(now)
            .as_millis()
            .max(1) as u64;
        let result = client.submit_agent_read_before_cancellable(
            AgentReadRequest::Get {
                request_id: request_id.clone(),
                session_id: session_id.clone(),
            },
            read_deadline,
            signals.poll_fd(),
        );
        // Post-step total settlement before the outcome may match or
        // classify — never a late success.
        let settled = total.expired(Instant::now());
        match result {
            Ok(AgentReadResult::Get {
                request_id: answered,
                result,
            }) => {
                observations += 1;
                if let AgentGetOutcome::Found {
                    revision,
                    session: ref detail,
                } = result.outcome
                {
                    last = Some(WaitObservation {
                        status: status_kind(&detail.status),
                        freshness: detail.snapshot.observation.freshness,
                        revision,
                    });
                }
                if settled {
                    break wait_timeout(
                        until,
                        WaitDeadlineReason::Total,
                        timeout_ms,
                        start,
                        observations,
                        last.as_ref(),
                    );
                }
                match result.outcome {
                    AgentGetOutcome::Found { revision, session } => {
                        if journal
                            .as_ref()
                            .and_then(AgentJournal::observed_through)
                            .is_some_and(|head| head.value() > revision.value())
                        {
                            break WaitAttempt::Done(Err(agent_protocol_invalid(
                                AgentReadOperation::Wait,
                            )));
                        }
                        if session.snapshot.session_id != *session_id {
                            break WaitAttempt::Done(Err(agent_protocol_invalid(
                                AgentReadOperation::Wait,
                            )));
                        }
                        let (session, client_view) = {
                            let canonical = query::AgentObservationRead {
                                request_id: answered.clone(),
                                revision,
                                session,
                            };
                            let joined = match (attention, snapshot.as_ref()) {
                                (Some(attention), Some(snapshot)) => match attention.corroborate(
                                    &mut client,
                                    snapshot,
                                    &canonical,
                                    read_deadline,
                                    signals,
                                ) {
                                    Ok(view) => Some(Box::new(view)),
                                    Err(failure) => {
                                        break client_wait_failure(
                                            failure,
                                            until,
                                            total,
                                            timeout_ms,
                                            start,
                                            observations,
                                            last.as_ref(),
                                            read_budget_ms,
                                        );
                                    }
                                },
                                _ => None,
                            };
                            (canonical.session, joined)
                        };
                        // The canonical fence refuses only against the
                        // FIRST returned revision — it can never fire
                        // later (revision is monotonic); if it ever did,
                        // the same arm still answers honestly.
                        if first_evaluation {
                            first_evaluation = false;
                            if let Some(fence) = after_revision
                                && fence.value() > revision.value()
                            {
                                break WaitAttempt::Done(Err(Failure::new(FailureKind::Rejected)
                                    .details(revision_ahead_details(session_id, fence, revision))
                                    .source(agent_source(&answered))));
                            }
                        }
                        let eligible =
                            after_revision.is_none_or(|fence| revision.value() > fence.value());
                        if let Some((source, change, matched)) = historical {
                            if revision.value() < change.revision.value() {
                                break WaitAttempt::Done(Err(agent_protocol_invalid(
                                    AgentReadOperation::Wait,
                                )));
                            }
                            break WaitAttempt::Done(Ok((
                                source,
                                AgentWaitDoc {
                                    matched,
                                    revision,
                                    session,
                                    history: Some(AgentWaitHistory {
                                        matched_change: Some(change),
                                        client: client_view,
                                    }),
                                    until: until.to_vec(),
                                    after_revision,
                                    timeout_ms,
                                    observations,
                                    elapsed_ms: start.elapsed().as_millis() as u64,
                                },
                            )));
                        }
                        if eligible {
                            // Requested order is preserved: the canonical
                            // conditions.filter keeps the caller's order,
                            // never an invented canonical sort.
                            let matched: Vec<AgentWaitCondition> = until
                                .iter()
                                .copied()
                                .filter(|condition| condition_matches(*condition, &session))
                                .collect();
                            if !matched.is_empty() {
                                break WaitAttempt::Done(Ok((
                                    answered,
                                    AgentWaitDoc {
                                        matched,
                                        revision,
                                        session,
                                        history: extended.then_some(AgentWaitHistory {
                                            matched_change: None,
                                            client: client_view,
                                        }),
                                        until: until.to_vec(),
                                        after_revision,
                                        timeout_ms,
                                        observations,
                                        elapsed_ms: start.elapsed().as_millis() as u64,
                                    },
                                )));
                            }
                        }
                        if journal.as_ref().is_some_and(|journal| !journal.has_more())
                            && session.snapshot.lifecycle
                                == orchbee_agent_observation_protocol::AgentLifecycle::Ended
                        {
                            break WaitAttempt::Done(Err(Failure::new(FailureKind::Rejected)
                                .details(query::agent_rejection_details(
                                    AgentReadOperation::Wait,
                                    "session-ended",
                                ))
                                .source(agent_source(&answered))));
                        }
                    }
                    AgentGetOutcome::Rejected { reason } => {
                        break WaitAttempt::Done(Err(agent_session_rejection(
                            AgentReadOperation::Wait,
                            reason,
                            session_id,
                        )
                        .source(agent_source(&answered))));
                    }
                    AgentGetOutcome::Unavailable { .. } => {
                        break WaitAttempt::Done(Err(Failure::new(
                            FailureKind::ServiceUnavailable,
                        )
                        .details(agent_unavailable_details(AgentReadOperation::Wait))
                        .source(agent_source(&answered))));
                    }
                }
            }
            // A correlated non-Get answer is a protocol contradiction the
            // wire layer normally retires first; keep the honest arm.
            Ok(_) => {
                if settled {
                    break wait_timeout(
                        until,
                        WaitDeadlineReason::Total,
                        timeout_ms,
                        start,
                        observations,
                        last.as_ref(),
                    );
                }
                break WaitAttempt::Done(Err(agent_protocol_invalid(AgentReadOperation::Wait)));
            }
            Err(error) => {
                if settled {
                    break wait_timeout(
                        until,
                        WaitDeadlineReason::Total,
                        timeout_ms,
                        start,
                        observations,
                        last.as_ref(),
                    );
                }
                if wait_wake_marker(&error) {
                    break WaitAttempt::Wake;
                }
                if wait_deadline_elapsed(&error) {
                    // The per-read bound fired with total budget still
                    // open — the exchange already retired the session and
                    // the wait never reconnects.
                    break wait_timeout(
                        until,
                        WaitDeadlineReason::Read {
                            budget_ms: read_budget_ms,
                        },
                        timeout_ms,
                        start,
                        observations,
                        last.as_ref(),
                    );
                }
                break WaitAttempt::Done(Err(classify_agent_read(error, AgentReadOperation::Wait)));
            }
        }
        // Bounded interruptible backoff: the wake descriptor joins the
        // sleep so a captured signal ends the wait promptly instead of at
        // the next poll boundary.
        if journal.as_ref().is_some_and(AgentJournal::has_more) {
            continue;
        }
        let remaining = total.backoff(Instant::now(), backoff);
        if !remaining.is_zero() {
            if wait_backoff(signals.poll_fd(), backoff.min(remaining)) {
                break WaitAttempt::Wake;
            }
            backoff = (backoff.saturating_mul(2)).min(WAIT_POLL_MAXIMUM);
        }
    };
    // The held Client Connection is fully dropped before the owner arbitrates.
    drop(client);
    outcome
}

#[expect(
    clippy::too_many_arguments,
    reason = "a Client step timeout projects every observed fact of the wait span"
)]
fn client_wait_failure(
    mut failure: Failure,
    until: &[AgentWaitCondition],
    total: WaitDeadline,
    timeout_ms: Option<u32>,
    start: Instant,
    observations: u64,
    last: Option<&WaitObservation>,
    read_budget_ms: u64,
) -> WaitAttempt {
    if failure.kind == FailureKind::Timeout || total.expired(Instant::now()) {
        return wait_timeout(
            until,
            if total.expired(Instant::now()) {
                WaitDeadlineReason::Total
            } else {
                WaitDeadlineReason::Read {
                    budget_ms: read_budget_ms,
                }
            },
            timeout_ms,
            start,
            observations,
            last,
        );
    }
    if failure.failure_schema.is_none() {
        failure.failure_schema = Some(crate::cli::schema::FAILURE_ID);
    }
    WaitAttempt::Done(Err(failure))
}

/// Classify a cleared wait attempt the existing way: admission outcomes
/// keep the generic failure family, an unread wake marker is an internal
/// contradiction, and the settled outcome carries its own document or
/// classified failure.
fn classify_wait_attempt(
    attempt: WaitAttempt,
) -> Result<(serde_json::Value, Projection), AgentQueryError> {
    match attempt {
        WaitAttempt::Admission(AgentAdmissionError::Preamble(failure)) => {
            Err(AgentQueryError::Admission(failure))
        }
        WaitAttempt::Admission(AgentAdmissionError::Connect(error)) => {
            Err(AgentQueryError::Admission(classify_connect(error)))
        }
        WaitAttempt::Wake => Err(AgentQueryError::Read(Failure::new(
            FailureKind::InternalFailure,
        ))),
        WaitAttempt::Done(result) => result
            .map(|(request_id, doc)| (agent_source(&request_id), Projection::AgentWait(doc)))
            .map_err(AgentQueryError::Read),
        WaitAttempt::TerminalDone(result) => result
            .map(|doc| (doc.read.source.clone(), Projection::AgentTerminalWait(doc)))
            .map_err(AgentQueryError::Read),
    }
}

/// The canonical match predicate over ONE returned session detail:
/// freshness conditions match the observation's freshness directly;
/// every status condition requires `fresh` freshness. `idle` asks whether
/// the Agent rests at its prompt, which it also does after a finished turn;
/// `done` and `blocked` name their status kinds; any other condition needs a
/// status kind equal to its canonical name.
pub(crate) fn condition_matches(
    condition: AgentWaitCondition,
    session: &AgentSessionDetail,
) -> bool {
    status_matches(
        condition,
        session.snapshot.observation.freshness,
        &session.status,
    )
}

pub(crate) fn status_matches(
    condition: AgentWaitCondition,
    freshness: AgentObservationFreshness,
    status: &AgentSemanticStatus,
) -> bool {
    match condition {
        AgentWaitCondition::Blocked => {
            status_matches(AgentWaitCondition::NeedsAttention, freshness, status)
        }
        AgentWaitCondition::Idle => {
            freshness == AgentObservationFreshness::Fresh
                && (matches!(status, AgentSemanticStatus::Idle { .. })
                    || status_matches(AgentWaitCondition::Done, freshness, status))
        }
        AgentWaitCondition::Done => {
            freshness == AgentObservationFreshness::Fresh
                && matches!(
                    status,
                    AgentSemanticStatus::Succeeded { .. }
                        | AgentSemanticStatus::Failed { .. }
                        | AgentSemanticStatus::Canceled { .. }
                        | AgentSemanticStatus::Interrupted { .. }
                )
        }
        AgentWaitCondition::Fresh => freshness == AgentObservationFreshness::Fresh,
        AgentWaitCondition::Stale => freshness == AgentObservationFreshness::Stale,
        AgentWaitCondition::Disconnected => freshness == AgentObservationFreshness::Disconnected,
        _ => {
            freshness == AgentObservationFreshness::Fresh
                && status_kind(status) == condition.as_str()
        }
    }
}

/// The canonical kebab-case status-kind name a semantic status carries —
/// the same names the wait conditions and emitted documents use.
fn status_kind(status: &AgentSemanticStatus) -> &'static str {
    match status {
        AgentSemanticStatus::NeedsAttention { .. } => "needs-attention",
        AgentSemanticStatus::Failed { .. } => "failed",
        AgentSemanticStatus::Succeeded { .. } => "succeeded",
        AgentSemanticStatus::Canceled { .. } => "canceled",
        AgentSemanticStatus::Interrupted { .. } => "interrupted",
        AgentSemanticStatus::Working { .. } => "working",
        AgentSemanticStatus::Idle { .. } => "idle",
        AgentSemanticStatus::Unknown { .. } => "unknown",
        AgentSemanticStatus::Ended { .. } => "ended",
    }
}

/// The canonical freshness name for observed-fact fields.
fn freshness_kind(freshness: AgentObservationFreshness) -> &'static str {
    match freshness {
        AgentObservationFreshness::Fresh => "fresh",
        AgentObservationFreshness::Stale => "stale",
        AgentObservationFreshness::Disconnected => "disconnected",
    }
}

/// The io carrier inside a failed exchange, when one exists — the shared
/// wake-marker and deadline probes inspect the same error the single-read
/// classifier weighs.
fn wait_io_error(error: &AgentExchangeError) -> Option<&std::io::Error> {
    match error {
        AgentExchangeError::RequestNotSubmitted(error) => Some(error),
        AgentExchangeError::Failed { reason, .. } => match reason {
            AgentExchangeFailure::Write(error) | AgentExchangeFailure::ResponseDeadline(error) => {
                Some(error)
            }
            AgentExchangeFailure::Response(AgentWireError::Io(error)) => Some(error),
            AgentExchangeFailure::Response(_)
            | AgentExchangeFailure::UnexpectedResponse
            | AgentExchangeFailure::CorrelationMismatch { .. } => None,
        },
        AgentExchangeError::ConnectionUnavailable | AgentExchangeError::RequestEncoding(_) => None,
    }
}

/// A provisional wake marker surviving inside the exchange error: the
/// loop stops and the owner's arbitration decides — never classified
/// here.
fn wait_wake_marker(error: &AgentExchangeError) -> bool {
    wait_io_error(error)
        .is_some_and(|error| exchange_wake_ready(error) || exchange_wake_fault(error))
}

/// A deadline-elapsed exchange error: the per-read bound fired before the
/// shared total — the caller decides which of the two deadlines reports.
fn wait_deadline_elapsed(error: &AgentExchangeError) -> bool {
    wait_io_error(error).is_some_and(is_deadline_elapsed)
}

pub(crate) use crate::agent_runtime::wait_backoff;

/// The `revision-ahead` refusal details: the incoherent fence is a
/// rejection, never a wait — `{stage:"agent-read", operation:"wait",
/// sessionId, afterRevision, revision}`.
fn revision_ahead_details(
    session_id: &AgentSessionId,
    after_revision: AgentSafeInteger,
    revision: AgentSafeInteger,
) -> serde_json::Map<String, serde_json::Value> {
    let mut details = agent_session_details(AgentReadOperation::Wait, session_id.as_str());
    details.insert("afterRevision".to_owned(), json!(after_revision.value()));
    details.insert("revision".to_owned(), json!(revision.value()));
    details
}

/// The wait timeout arm: `{stage:"agent-read", operation:"wait",
/// timeoutMs, elapsedMs, reason, completedObservations}` plus the honest
/// observed facts — `readBudgetMs` only under `read-deadline`, `last*`
/// only when at least one observation completed. The awaited conditions
/// reach the localized diagnostic only.
fn wait_timeout(
    until: &[AgentWaitCondition],
    deadline: WaitDeadlineReason,
    timeout_ms: Option<u32>,
    start: Instant,
    observations: u64,
    last: Option<&WaitObservation>,
) -> WaitAttempt {
    let step_budget_ms = match deadline {
        WaitDeadlineReason::Total => None,
        WaitDeadlineReason::Read { budget_ms } => Some(budget_ms),
    };
    WaitAttempt::Done(Err(timed_out(
        deadline,
        timeout_ms,
        start,
        observations,
        last,
    )
    .wait_display(WaitDisplay {
        until: until.to_vec(),
        step_budget_ms,
        agents: Vec::new(),
    })))
}

/// The machine `failure` names as not answering, and the presentation of its terminal.
fn silent_machine(failure: &Failure) -> Option<(String, String)> {
    let terminal = failure.silent_terminal()?;
    Some((failure.silent_machine()?.to_owned(), terminal.to_owned()))
}

/// The failure of a wait whose own time ended before it found its Agent, which names the machine
/// that was `silent` meanwhile.
fn unfound(
    until: &[AgentWaitCondition],
    timeout_ms: Option<u32>,
    start: Instant,
    silent: Option<(String, String)>,
) -> Failure {
    let failure = timed_out(WaitDeadlineReason::Total, timeout_ms, start, 0, None);
    match silent {
        Some((machine, terminal)) => failure.machine_silent(machine, &terminal),
        None => failure.wait_display(WaitDisplay {
            until: until.to_vec(),
            step_budget_ms: None,
            agents: Vec::new(),
        }),
    }
}

/// The failure of a wait that `deadline` ended, without what only a text adds.
fn timed_out(
    deadline: WaitDeadlineReason,
    timeout_ms: Option<u32>,
    start: Instant,
    observations: u64,
    last: Option<&WaitObservation>,
) -> Failure {
    let mut details = agent_read_details(AgentReadOperation::Wait);
    details.insert("timeoutMs".to_owned(), json!(timeout_ms));
    details.insert(
        "elapsedMs".to_owned(),
        json!(start.elapsed().as_millis() as u64),
    );
    let reason = match deadline {
        WaitDeadlineReason::Total => "wait-deadline",
        WaitDeadlineReason::Read { .. } => "read-deadline",
    };
    details.insert("reason".to_owned(), json!(reason));
    if let WaitDeadlineReason::Read { budget_ms } = deadline {
        details.insert("readBudgetMs".to_owned(), json!(budget_ms));
    }
    details.insert("completedObservations".to_owned(), json!(observations));
    if let Some(observed) = last {
        details.insert("lastStatusKind".to_owned(), json!(observed.status));
        details.insert(
            "lastFreshness".to_owned(),
            json!(freshness_kind(observed.freshness)),
        );
        details.insert("lastRevision".to_owned(), json!(observed.revision.value()));
    }
    Failure::new(FailureKind::Timeout).details(details)
}

mod condition;
pub(in crate::cli) mod several;
pub(in crate::cli) mod terminal;

#[cfg(test)]
mod tests;
