//! Physical Agent waits hold one Client Connection and consume contiguous semantic history; after
//! an update, `rejoin` finds the same Agent again within the wait's own deadline.
//! They never infer canonical outcomes or Client acknowledgements from terminal reports.
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::{AgentLaunchBinding, AgentNameTarget, AgentSafeInteger};
use orchbee_workbench_protocol::{PanelAgentState, Snapshot, WorkbenchRevision};
use serde_json::json;

use crate::cli::agent_inbox::Inbox;
use crate::cli::agent_wait::{Own, condition};
use crate::cli::console_interrupt::SignalWatch;
use crate::cli::query::terminal_agent::{self, failure as error};
use crate::cli::results::terminal_agent::{Matched, Shown, TerminalAgentRead};
use crate::cli::wait_deadline::WaitDeadline;
use crate::cli::{Failure, FailureKind, agent_name, agent_peer, agent_screen, session_machines};
use crate::cli_outcome::{AgentDisplay, WaitDisplay, WaitedAgent, WaitedState};
use crate::invocation::{AgentTarget, AgentWaitCondition};
use crate::local_client::LocalClient;

mod rejoin;
mod state;
pub(in crate::cli) use state::admit;

pub(super) const READ_BUDGET: Duration = Duration::from_secs(5);
/// The pause before a sample that an unrelated change outran is read again.
const OUTRUN_PAUSE: Duration = Duration::from_millis(50);

pub(in crate::cli) struct Options<'a> {
    pub selected: Option<&'a orchbee_workbench_protocol::WorkbenchClientId>,
    pub target: &'a AgentTarget,
    /// Where the wait runs, whose Agent it refuses to wait for and for whose messages it ends; none
    /// within another command.
    pub own: Option<&'a Own>,
    pub binding: &'a AgentLaunchBinding,
    pub until: &'a [AgentWaitCondition],
    pub after_revision: Option<AgentSafeInteger>,
    pub timeout_ms: Option<u32>,
    /// How long the first look may take, or an Agent that got a prompt until it is seen to act on it.
    pub acts_within: Duration,
    pub start: Instant,
    pub total: WaitDeadline,
}

/// Revalidate the original selector and physical identity in the same bounded read span.
pub(in crate::cli) fn read_pinned(
    client: &mut LocalClient,
    target: &AgentTarget,
    binding: &AgentLaunchBinding,
    after: Option<WorkbenchRevision>,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(Snapshot, TerminalAgentRead), Failure> {
    interrupt(signals)?;
    let snapshot = crate::cli::query::read_agent_snapshot(client, deadline, signals.poll_fd())?;
    let read = terminal_agent::read(
        client,
        &snapshot,
        binding,
        after,
        deadline,
        signals.poll_fd(),
    )?;
    let resolved = crate::cli::query::agent_target::resolve_named(
        client,
        target,
        Some(&snapshot),
        deadline,
        signals.poll_fd(),
    )?;
    if resolved.target
        != (AgentNameTarget::Terminal {
            binding: binding.clone(),
        })
    {
        return Err(error(FailureKind::NotFound, "binding-changed"));
    }
    interrupt(signals)?;
    if Instant::now() >= deadline {
        return Err(error(FailureKind::Timeout, "read-deadline"));
    }
    Ok((snapshot, read))
}

/// `initial` is the checkpoint immediately before accepted prompt submission; absent for plain wait.
pub(in crate::cli) fn observe(
    client: &mut LocalClient,
    options: Options<'_>,
    initial: Option<TerminalAgentRead>,
    signals: &mut impl SignalWatch,
) -> Result<Matched, Failure> {
    let prompt = initial.is_some();
    let mut effect = options.total.step(Instant::now(), options.acts_within)?;
    let patient = options.total.step(Instant::now(), super::PATIENCE)?;
    let mut observations = 0_u64;
    let mut seen = None;
    let mut inbox = Inbox::default();
    let first = match initial {
        Some(read) => read,
        None => loop {
            match read_pinned(
                client,
                options.target,
                options.binding,
                None,
                effect,
                signals,
            ) {
                Ok((snapshot, read)) => {
                    observations += 1;
                    seen = shown(&snapshot, &read);
                    inbox = Inbox::of(options.own.and_then(Own::terminal), &snapshot);
                    let own = options
                        .own
                        .and_then(Own::refused)
                        .and_then(|caller| caller.presentation(&snapshot));
                    if own.as_deref() == Some(options.binding.presentation_id.as_str()) {
                        return Err(super::own_agent(seen.map(|own| own.agent.agent)));
                    }
                    break read;
                }
                Err(failure) if outrun(&failure) && Instant::now() < effect => {
                    back_off(signals, options.total.backoff(Instant::now(), OUTRUN_PAUSE))?;
                }
                // The connection ended or the Agent's machine was lost since the Agent was found.
                Err(failure) if unseen(client, &failure) && Instant::now() < patient => {
                    back_off(
                        signals,
                        options.total.backoff(Instant::now(), rejoin::PAUSE),
                    )?;
                    effect = options.total.step(Instant::now(), options.acts_within)?;
                    if client.generation().is_none()
                        && let Ok(next) =
                            crate::cli::query::reconnect_until(effect, signals.poll_fd())
                    {
                        *client = next;
                    }
                }
                Err(failure)
                    if unseen(client, &failure) && options.total.expired(Instant::now()) =>
                {
                    return Err(timeout(&options, "wait-deadline", observations, seen));
                }
                Err(failure) => {
                    return Err(read_failure(
                        failure,
                        &options,
                        false,
                        effect,
                        observations,
                        seen,
                    ));
                }
            }
        },
    };
    if options.total.expired(Instant::now()) {
        return Err(timeout(&options, "wait-deadline", observations, seen));
    }
    let mut state = state::State::new(&first, options.until, options.after_revision, prompt)?;
    let mut rest = None;
    // With a selected Client, read its acknowledgement before the next pinned Server sample.
    // The pre-send checkpoint remains exclusively the prompt activity fence.
    if options.selected.is_none()
        && let Some(matched) = state.initial_match(&first)
    {
        let at_once = ends_at_once(&options, prompt, &first, &matched);
        let result = matched_result(&options, first, matched, observations, seen.clone());
        if at_once {
            return Ok(result);
        }
        rest = Some(Rest {
            since: Instant::now(),
            result,
        });
    }
    let mut backoff = Duration::from_millis(50);
    let mut target = std::borrow::Cow::Borrowed(options.target);
    let mut answered = Instant::now();
    loop {
        let now = Instant::now();
        let gated = prompt && !state.active;
        if options.total.expired(now) {
            // At its deadline the wait takes the state as it is.
            return rest.map_or_else(
                || Err(timeout(&options, "wait-deadline", observations, seen)),
                |rest| Ok(rest.result),
            );
        }
        if gated && now >= effect {
            return Err(timeout(&options, "effect-deadline", observations, seen));
        }
        let mut deadline = options.total.step(now, READ_BUDGET)?;
        if gated {
            deadline = deadline.min(effect);
        }
        let sample = options
            .selected
            .map(|selected| {
                let snapshot =
                    crate::cli::query::read_agent_snapshot(client, deadline, signals.poll_fd())?;
                crate::cli::agent_view::workflow::terminal_attention::read(
                    client,
                    &snapshot,
                    selected,
                    &state.binding,
                    deadline,
                    signals,
                )
            })
            .transpose()
            // Paired with whether the Agent may still be there: an answer about the selected Client
            // ends the wait.
            .map_err(|failure| (client.generation().is_none(), failure))
            .and_then(|attention| {
                read_pinned(
                    client,
                    &target,
                    &state.binding,
                    Some(state.sequence),
                    deadline,
                    signals,
                )
                .map(|(snapshot, read)| (attention, snapshot, read))
                .map_err(|failure| (true, failure))
            });
        let (attention, snapshot, read) = match sample {
            Ok(sample) => sample,
            // A change elsewhere in the workbench outran this sample's reads before it observed
            // anything; the next sample reads a fresh view under the same deadlines.
            Err((_, failure)) if outrun(&failure) => {
                back_off(signals, options.total.backoff(Instant::now(), OUTRUN_PAUSE))?;
                continue;
            }
            Err((true, failure)) if rejoin::interrupted(client, &failure) => {
                let found = rejoin::rejoin(
                    client,
                    &state.binding,
                    &state.agent,
                    failure,
                    options.total,
                    answered + super::PATIENCE,
                    signals,
                );
                match found {
                    Ok(rejoin::Found::Kept(binding)) => state.binding = binding,
                    Ok(rejoin::Found::StartedOver { read, target: same }) => {
                        state.start_over(&read);
                        target = std::borrow::Cow::Owned(same);
                    }
                    Err(failure) => {
                        return Err(read_failure(
                            failure,
                            &options,
                            false,
                            effect,
                            observations,
                            seen,
                        ));
                    }
                }
                rest = None;
                // The effect of a prompt could not be seen while its Agent was away.
                effect = options.total.step(Instant::now(), options.acts_within)?;
                backoff = Duration::from_millis(50);
                continue;
            }
            Err((_, failure)) => {
                return Err(read_failure(
                    failure,
                    &options,
                    gated,
                    effect,
                    observations,
                    seen,
                ));
            }
        };
        answered = Instant::now();
        observations = observations.saturating_add(1);
        // The last sample that shows the Agent names it, also once it has left its terminal.
        seen = shown(&snapshot, &read).or(seen);
        let client_view = attention.map(|a| a.corroborate(&read));
        let now = Instant::now();
        if rest.is_none() && options.total.expired(now) {
            return Err(timeout(&options, "wait-deadline", observations, seen));
        }
        if gated && now >= effect {
            return Err(timeout(&options, "effect-deadline", observations, seen));
        }
        match state.observe(&read) {
            Ok(Some(matched)) => {
                let at_once = ends_at_once(&options, prompt, &read, &matched);
                let holds = holds(options.until, &read);
                let mut result =
                    matched_result(&options, read, matched, observations, seen.clone());
                result.client_view = client_view;
                if at_once {
                    return Ok(result);
                }
                rest = match (holds, rest) {
                    (Holds::No, _) => None,
                    (Holds::Still, Some(rest)) => Some(rest.goes_on(result)),
                    (Holds::Still | Holds::Again, _) => Some(Rest { since: now, result }),
                };
            }
            Ok(None) => rest = None,
            Err(failure) => return Err(gone(failure, seen)),
        }
        if let Some(rest) = rest.take_if(|rest| now >= rest.since + condition::LASTS) {
            return Ok(rest.result);
        }
        if inbox.ends_wait(client, deadline, signals.poll_fd()) && rest.is_none() {
            return Err(timeout(&options, "message-arrived", observations, seen));
        }
        let mut pause = options.total.backoff(now, backoff);
        if prompt && !state.active {
            pause = pause.min(effect.saturating_duration_since(now));
        }
        if super::wait_backoff(signals.poll_fd(), pause) {
            return Err(error(FailureKind::InternalFailure, "interrupted"));
        }
        backoff = (backoff * 2).min(Duration::from_millis(500));
    }
}

/// A state the wait is for, which has yet to last.
struct Rest {
    since: Instant,
    result: Matched,
}

impl Rest {
    /// The same rest in a later sample, `result`, with the change that began it.
    fn goes_on(self, mut result: Matched) -> Self {
        result.change = self.result.change.or(result.change);
        Self {
            since: self.since,
            result,
        }
    }
}

/// Whether an awaited state lasts at a sample.
enum Holds {
    /// The sample shows no awaited state.
    No,
    /// It does, and did all the time since the sample before.
    Still,
    /// It does, after another state in between.
    Again,
}

fn holds(until: &[AgentWaitCondition], read: &TerminalAgentRead) -> Holds {
    let awaited = |state| !condition::met(until, state).is_empty();
    if !awaited(read.observation.view.state) {
        Holds::No
    } else if read
        .observation
        .changes
        .iter()
        .all(|change| awaited(change.state))
    {
        Holds::Still
    } else {
        Holds::Again
    }
}

/// Whether `matched` ends the wait without having to last: a state an Agent does not rest in, one
/// of a prompt's wait, which began with the Agent's work on it, and any change after the revision
/// the caller had, which may have passed.
fn ends_at_once(
    options: &Options<'_>,
    prompt: bool,
    read: &TerminalAgentRead,
    matched: &state::Match,
) -> bool {
    let state = matched
        .change
        .as_ref()
        .map_or(read.observation.view.state, |change| change.state);
    prompt || options.after_revision.is_some() || !condition::rests(state)
}

/// Whether a sample's reads were outrun by a change that left nothing observed, such as a Tab
/// opened in another Workspace while the Agent projection was read.
fn outrun(failure: &Failure) -> bool {
    crate::cli::stale_retry::stale(failure)
}

/// Whether `failure` kept the first look from showing anything: the connection ended, or nothing
/// serves the Agent's terminal now.
fn unseen(client: &LocalClient, failure: &Failure) -> bool {
    failure.kind != FailureKind::NotFound && rejoin::interrupted(client, failure)
}

fn back_off(signals: &mut impl SignalWatch, pause: Duration) -> Result<(), Failure> {
    if super::wait_backoff(signals.poll_fd(), pause) {
        Err(error(FailureKind::InternalFailure, "interrupted"))
    } else {
        Ok(())
    }
}

pub(in crate::cli) fn interrupt(signals: &mut impl SignalWatch) -> Result<(), Failure> {
    if super::wait_backoff(signals.poll_fd(), Duration::from_millis(1)) {
        Err(error(FailureKind::InternalFailure, "interrupted"))
    } else {
        Ok(())
    }
}

/// The Agent `read` shows, as a text names it; none where `read` shows no Agent.
fn shown(snapshot: &Snapshot, read: &TerminalAgentRead) -> Option<Shown> {
    let binding = &read.observation.binding;
    let view = &read.observation.view;
    let presentation = binding.presentation_id.as_str();
    Some(Shown {
        machine: agent_name::machine(snapshot, presentation)?,
        terminal: crate::cli::query::named_terminal::terminal_row(snapshot, binding)
            .ok()?
            .terminal_id,
        agent: WaitedAgent {
            agent: AgentDisplay {
                address: agent_peer::address(snapshot, presentation)?,
                product: crate::agent_provider::product_name(view.agent.as_deref()?).to_owned(),
                screen: Vec::new(),
                unreachable: None,
            },
            state: WaitedState::Is(view.state),
            answer: None,
        },
    })
}

/// `failure` with the Agent the wait followed, where that Agent is no longer in its terminal, and
/// what the terminal shows instead.
fn gone(failure: Failure, seen: Option<Shown>) -> Failure {
    match seen {
        Some(seen) if failure.kind == FailureKind::NotFound => {
            failure.agent_display(AgentDisplay {
                screen: agent_screen::visible(&seen.terminal),
                ..left_at(seen).agent
            })
        }
        _ => failure,
    }
}

/// The Agent a wait followed, as the end of the wait shows it.
fn left_at(seen: Shown) -> WaitedAgent {
    let mut agent = seen.agent;
    agent.agent.unreachable = session_machines::away(&seen.machine);
    agent
}

fn matched_result(
    options: &Options<'_>,
    read: TerminalAgentRead,
    matched: state::Match,
    observations: u64,
    mut shown: Option<Shown>,
) -> Matched {
    if let Some(shown) = &mut shown
        && let Some(change) = &matched.change
        && change.state != PanelAgentState::Working
        && read.observation.view.state == PanelAgentState::Working
    {
        shown.agent.state = WaitedState::Was(change.state);
    }
    Matched {
        client_view: None,
        shown,
        read,
        conditions: matched.conditions,
        change: matched.change,
        until: options.until.to_vec(),
        after_revision: options.after_revision,
        timeout_ms: options.timeout_ms,
        observations,
        elapsed_ms: u64::try_from(options.start.elapsed().as_millis()).unwrap_or(u64::MAX),
    }
}
fn timeout(
    options: &Options<'_>,
    reason: &'static str,
    observations: u64,
    seen: Option<Shown>,
) -> Failure {
    let mut failure = error(FailureKind::Timeout, reason);
    let details = failure.details.get_or_insert_default();
    details.insert("timeoutMs".into(), json!(options.timeout_ms));
    details.insert(
        "elapsedMs".into(),
        json!(u64::try_from(options.start.elapsed().as_millis()).unwrap_or(u64::MAX)),
    );
    details.insert("completedObservations".into(), json!(observations));
    let step_budget_ms = match reason {
        "read-deadline" => Some(READ_BUDGET),
        "effect-deadline" => Some(options.acts_within),
        _ => None,
    }
    .map(|step| u64::try_from(step.as_millis()).unwrap_or(u64::MAX));
    failure.wait_display(WaitDisplay {
        until: options.until.to_vec(),
        step_budget_ms,
        agents: seen.into_iter().map(left_at).collect(),
    })
}
fn read_failure(
    failure: Failure,
    options: &Options<'_>,
    gated: bool,
    effect: Instant,
    observations: u64,
    seen: Option<Shown>,
) -> Failure {
    if failure.kind != FailureKind::Timeout {
        return gone(failure, seen);
    }
    let now = Instant::now();
    timeout(
        options,
        if options.total.expired(now) {
            "wait-deadline"
        } else if gated && now >= effect {
            "effect-deadline"
        } else {
            "read-deadline"
        },
        observations,
        seen,
    )
}
