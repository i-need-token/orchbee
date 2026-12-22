//! Physical Agent waits hold one Client Connection and consume contiguous semantic history; after
//! an update, `rejoin` finds the same Agent again within the wait's own deadline.
//! They never infer canonical outcomes or Client acknowledgements from terminal reports.
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::{AgentLaunchBinding, AgentNameTarget, AgentSafeInteger};
use orchbee_workbench_protocol::{Snapshot, WorkbenchRevision};
use serde_json::json;

use crate::cli::console_interrupt::SignalWatch;
use crate::cli::query::terminal_agent::{self, failure as error};
use crate::cli::results::terminal_agent::{Matched, TerminalAgentRead};
use crate::cli::wait_deadline::WaitDeadline;
use crate::cli::{Failure, FailureKind};
use crate::cli_outcome::WaitDisplay;
use crate::invocation::{AgentTarget, AgentWaitCondition};
use crate::local_client::LocalClient;

mod rejoin;
mod state;
pub(in crate::cli) use state::admit;

const READ_BUDGET: Duration = Duration::from_secs(5);
/// The pause before a sample that an unrelated change outran is read again.
const OUTRUN_PAUSE: Duration = Duration::from_millis(50);

pub(in crate::cli) struct Options<'a> {
    pub selected: Option<&'a orchbee_workbench_protocol::WorkbenchClientId>,
    pub target: &'a AgentTarget,
    pub binding: &'a AgentLaunchBinding,
    pub until: &'a [AgentWaitCondition],
    pub after_revision: Option<AgentSafeInteger>,
    pub timeout_ms: Option<u32>,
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
    let mut effect = options.total.step(Instant::now(), READ_BUDGET)?;
    let mut observations = 0_u64;
    let mut handle = None;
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
                    handle = presentation_handle(&snapshot, &read);
                    break read;
                }
                Err(failure) if outrun(&failure) && Instant::now() < effect => {
                    back_off(signals, options.total.backoff(Instant::now(), OUTRUN_PAUSE))?;
                }
                Err(failure) => {
                    return Err(read_failure(failure, &options, false, effect, observations));
                }
            }
        },
    };
    if options.total.expired(Instant::now()) {
        return Err(timeout(&options, "wait-deadline", observations));
    }
    let mut state = state::State::new(&first, options.until, options.after_revision, prompt)?;
    // With a selected Client, read its acknowledgement before the next pinned Server sample.
    // The pre-send checkpoint remains exclusively the prompt activity fence.
    if options.selected.is_none()
        && let Some(matched) = state.initial_match(&first)
    {
        return Ok(matched_result(
            &options,
            first,
            matched,
            observations,
            handle,
        ));
    }
    let mut backoff = Duration::from_millis(50);
    let mut target = std::borrow::Cow::Borrowed(options.target);
    let mut answered = Instant::now();
    loop {
        let now = Instant::now();
        let gated = prompt && !state.active;
        if options.total.expired(now) {
            return Err(timeout(&options, "wait-deadline", observations));
        }
        if gated && now >= effect {
            return Err(timeout(&options, "effect-deadline", observations));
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
                    answered + rejoin::PATIENCE,
                    signals,
                );
                match found {
                    Ok(rejoin::Found::Kept(binding)) => state.binding = binding,
                    Ok(rejoin::Found::StartedOver { read, target: same }) => {
                        state.start_over(&read);
                        target = std::borrow::Cow::Owned(same);
                    }
                    Err(failure) => {
                        return Err(read_failure(failure, &options, false, effect, observations));
                    }
                }
                // The effect of a prompt could not be seen while its Agent was away.
                effect = options.total.step(Instant::now(), READ_BUDGET)?;
                backoff = Duration::from_millis(50);
                continue;
            }
            Err((_, failure)) => {
                return Err(read_failure(failure, &options, gated, effect, observations));
            }
        };
        answered = Instant::now();
        observations = observations.saturating_add(1);
        let client_view = attention.map(|a| a.corroborate(&read));
        let now = Instant::now();
        if options.total.expired(now) {
            return Err(timeout(&options, "wait-deadline", observations));
        }
        if gated && now >= effect {
            return Err(timeout(&options, "effect-deadline", observations));
        }
        if let Some(matched) = state.observe(&read)? {
            let handle = presentation_handle(&snapshot, &read);
            let mut result = matched_result(&options, read, matched, observations, handle);
            result.client_view = client_view;
            return Ok(result);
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

/// Whether a sample's reads were outrun by a change that left nothing observed, such as a Tab
/// opened in another Workspace while the Agent projection was read.
fn outrun(failure: &Failure) -> bool {
    crate::cli::stale_retry::stale(failure)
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

fn presentation_handle(snapshot: &Snapshot, read: &TerminalAgentRead) -> Option<String> {
    crate::cli::results::presentation_handle(
        snapshot,
        read.observation.binding.presentation_id.as_str(),
    )
}

fn matched_result(
    options: &Options<'_>,
    read: TerminalAgentRead,
    matched: state::Match,
    observations: u64,
    handle: Option<String>,
) -> Matched {
    Matched {
        client_view: None,
        handle,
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
fn timeout(options: &Options<'_>, reason: &'static str, observations: u64) -> Failure {
    let mut failure = error(FailureKind::Timeout, reason);
    let details = failure.details.get_or_insert_default();
    details.insert("timeoutMs".into(), json!(options.timeout_ms));
    details.insert(
        "elapsedMs".into(),
        json!(u64::try_from(options.start.elapsed().as_millis()).unwrap_or(u64::MAX)),
    );
    details.insert("completedObservations".into(), json!(observations));
    // Both the read and the prompt-effect deadlines are one READ_BUDGET step.
    let step_budget_ms = (reason != "wait-deadline")
        .then(|| u64::try_from(READ_BUDGET.as_millis()).unwrap_or(u64::MAX));
    failure.wait_display(WaitDisplay {
        until: options.until.to_vec(),
        step_budget_ms,
    })
}
fn read_failure(
    failure: Failure,
    options: &Options<'_>,
    gated: bool,
    effect: Instant,
    observations: u64,
) -> Failure {
    if failure.kind != FailureKind::Timeout {
        return failure;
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
    )
}
