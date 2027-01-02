//! Submits and observes an exact retained Worktree operation, preserving independent
//! Git, Workspace, and restoration outcomes in its receipt. It does not execute Git locally or
//! replay a mutation after unknown delivery.

use super::{Answer, Observation, Wait, emit, removal, together};
use crate::cli_text::CliText;
use crate::{
    cli::{
        Failure, FailureKind,
        command_interrupt::{ArmedSignals, Finish},
        console_interrupt::SignalWatch,
        failure_output,
        operation::Probe,
        query, repository_survey,
    },
    invocation::{OutputFormat, WorktreeCommand, WorktreeStartKind},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    SessionId, WorkbenchRequestId, WorkbenchWorktreeAction, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeRequest, WorktreeOperationPhase, WorktreeOperationStatus,
};
use std::{
    io::Write as _,
    thread,
    time::{Duration, Instant},
};

/// How long a wait for a checkout's files lasts before standard error says what it waits for.
const LONG_WAIT: Duration = Duration::from_secs(3);

pub(super) fn run(
    command: &WorktreeCommand,
    operation_id: WorkbenchRequestId,
    format: OutputFormat,
    locale: Locale,
) -> Probe {
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(signals) => signals,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            )
            .into();
        }
    };
    let mut answer = Answer::new(
        operation_id,
        Observation::Unavailable {
            reason: "not-submitted",
        },
    );
    answer.post_open = matches!(command, WorktreeCommand::Start(start) if start.focus)
        .then(super::post_open::Receipt::new);
    let mut session_id = None;
    let result = observe(command, &mut answer, &mut session_id, &mut signals, locale);
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            if answer
                .post_open
                .as_ref()
                .is_some_and(|receipt| !receipt.complete())
                || result.is_err()
                || answer.pending()
                || matches!(
                    answer.observation,
                    Observation::Unknown { .. } | Observation::Unavailable { .. }
                )
            {
                answer.wait = Some(Wait::Cancelled);
            }
            Ok(())
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let result = if result.is_err()
        && matches!(
            answer.observation,
            Observation::Server { .. } | Observation::Unknown { .. }
        ) {
        answer.wait = Some(Wait::ObservationFailed);
        Ok(())
    } else {
        result
    };
    let held = (result.is_ok() && finalization.is_none())
        .then(|| answer.held())
        .flatten();
    let mut output = match result {
        Ok(()) => emit(session_id.as_ref(), answer, format, locale),
        Err(error) => failure_output(error, Some(format), locale),
    };
    output.finalization = finalization;
    Probe::new(held, output)
}

fn observe(
    command: &WorktreeCommand,
    answer: &mut Answer,
    session_id: &mut Option<SessionId>,
    signals: &mut ArmedSignals,
    locale: Locale,
) -> Result<(), Failure> {
    let (detached, timeout, read) = match command {
        WorktreeCommand::Start(start) => (start.detach, start.timeout_ms, false),
        WorktreeCommand::Resume {
            detach, timeout_ms, ..
        } => (*detach, *timeout_ms, false),
        WorktreeCommand::Status { .. } => (false, 5_000, true),
    };
    let deadline = Instant::now() + Duration::from_millis(u64::from(timeout));
    if interrupted(answer, signals, deadline)? {
        return Ok(());
    }
    let (mut client, _, snapshot) = query::snapshot_session_until(deadline)?;
    *session_id = Some(snapshot.session_id.clone());
    if interrupted(answer, signals, deadline)? {
        return Ok(());
    }
    if let WorktreeCommand::Start(start) = command
        && let WorktreeStartKind::Create {
            repositories: named,
            ..
        } = &start.kind
        && !named.is_empty()
    {
        repository_survey::served(&client)?;
    }
    // An explicit checkout path needs no configured root, and a Server with `worktrees-path`
    // names none: it places the checkout by its own rule.
    let root = if matches!(command, WorktreeCommand::Start(start) if matches!(start.kind, WorktreeStartKind::Create { path: None, .. }))
        && !client.server_serves(orchbee_connection_handshake::WORKTREES_PATH)
    {
        crate::cli::creation_defaults::worktree_root(
            &mut client,
            &snapshot.session_id,
            deadline,
            signals,
        )?
    } else {
        None
    };
    let mut selected = None;
    let action = match command {
        WorktreeCommand::Start(start) => {
            let (project_id, intent) = if let WorktreeStartKind::Remove(asked) = &start.kind {
                let settled =
                    removal::settle(start, asked, &mut client, &snapshot, (deadline, signals))?;
                answer.kept_branches = settled.kept_branches;
                (None, settled.intent)
            } else {
                let prepared = crate::cli::worktree_source::workflow::prepare(
                    crate::cli::worktree_source::workflow::Request {
                        project: &start.project,
                        workspace: &start.workspace,
                        cwd: &start.cwd,
                        client: start.client.as_ref(),
                        focus: start.focus,
                    },
                    &mut client,
                    &snapshot,
                    deadline,
                    signals,
                )?;
                selected = prepared.client;
                if let Some(receipt) = &mut answer.post_open {
                    receipt.client_id = selected.as_ref().map(|client| client.client_id.clone());
                }
                let mut configured = start.as_ref().clone();
                if let Some(root) = &root {
                    super::configured_path::Source {
                        client: &mut client,
                        snapshot: &snapshot,
                        deadline,
                        signals,
                    }
                    .prepare(
                        &mut configured,
                        &prepared.source,
                        &answer.operation_id,
                        root,
                    )?;
                }
                let repositories = together::settle(
                    &mut configured,
                    &prepared.source,
                    &mut client,
                    &snapshot,
                    (deadline, signals),
                )?;
                let intent = super::selection::intent(&configured, prepared.source, repositories)?;
                (prepared.project, intent)
            };
            answer.subject = super::subject(&start.kind, &intent, &snapshot);
            WorkbenchWorktreeAction::Start {
                operation_id: answer.operation_id.clone(),
                project_id,
                intent,
            }
        }
        WorktreeCommand::Status { .. } => WorkbenchWorktreeAction::Read {
            operation_id: answer.operation_id.clone(),
        },
        WorktreeCommand::Resume {
            expected_attempt, ..
        } => WorkbenchWorktreeAction::Resume {
            operation_id: answer.operation_id.clone(),
            expected_attempt: *expected_attempt,
        },
    };
    // Every exchange about the operation carries its operation ID, so each request ID printed for
    // it finds the operation again.
    let request = WorkbenchWorktreeRequest {
        protocol_version: snapshot.protocol_version,
        request_id: answer.operation_id.clone(),
        session_id: snapshot.session_id.clone(),
        action,
    };
    if interrupted(answer, signals, deadline)? {
        return Ok(());
    }
    match client.submit_worktree_operation(
        request,
        deadline.min(Instant::now() + Duration::from_secs(2)),
        signals.poll_fd(),
    ) {
        Ok(reply) => answer.observation = Observation::Server { reply },
        Err(error) => {
            answer.observation = if error.submitted && !read {
                Observation::Unknown {
                    reason: error.reason,
                }
            } else {
                Observation::Unavailable {
                    reason: error.reason,
                }
            };
            interrupted(answer, signals, deadline)?;
            return Ok(());
        }
    }
    if read {
        return Ok(());
    }
    if detached && answer.pending() {
        answer.wait = Some(Wait::Detached);
        return Ok(());
    }
    let accepted = Instant::now();
    let mut announced = false;
    while answer.pending() {
        if interrupted(answer, signals, deadline)? {
            return Ok(());
        }
        if !announced && accepted.elapsed() >= LONG_WAIT {
            announced = announce(answer, locale);
        }
        thread::sleep(
            Duration::from_millis(50).min(deadline.saturating_duration_since(Instant::now())),
        );
        if interrupted(answer, signals, deadline)? {
            return Ok(());
        }
        let request = WorkbenchWorktreeRequest {
            protocol_version: snapshot.protocol_version,
            request_id: answer.operation_id.clone(),
            session_id: snapshot.session_id.clone(),
            action: WorkbenchWorktreeAction::Read {
                operation_id: answer.operation_id.clone(),
            },
        };
        match client.submit_worktree_operation(
            request,
            deadline.min(Instant::now() + Duration::from_secs(2)),
            signals.poll_fd(),
        ) {
            Ok(reply) if same_attempt(&answer.observation, &reply) => {
                answer.observation = Observation::Server { reply }
            }
            Ok(_) => {
                answer.wait = Some(Wait::ObservationFailed);
                return Ok(());
            }
            Err(_) => {
                if !interrupted(answer, signals, deadline)? {
                    answer.wait = Some(Wait::TransportLost);
                }
                return Ok(());
            }
        }
    }
    if let (Some(receipt), Some(selected)) = (&mut answer.post_open, selected.as_ref())
        && let Some(workspace) = super::post_open::opened(&answer.observation)
    {
        receipt.stage = "focus-observation";
        if let Err(failure) = super::focus::execute(
            &mut client,
            &snapshot,
            workspace,
            selected,
            (deadline, signals),
            receipt,
        ) {
            receipt.failure = Some(failure.kind);
        }
    }
    Ok(())
}

/// Says once on standard error what a long wait waits for and how to find the operation again,
/// where the Server counts the checkout's files; answers whether it did.
fn announce(answer: &Answer, locale: Locale) -> bool {
    let Observation::Server { reply } = &answer.observation else {
        return false;
    };
    let WorkbenchWorktreeOutcome::Available { status, .. } = &reply.outcome else {
        return false;
    };
    let WorktreeOperationStatus::Pending { phase, progress } = status.as_ref() else {
        return false;
    };
    let Some(files) = progress.files else {
        return false;
    };
    let line = CliText::new(locale).cli_worktree_waiting(
        answer.operation_id.as_str(),
        *phase == WorktreeOperationPhase::Removing,
        files.total,
        progress.repository.as_deref(),
    );
    let mut stderr = std::io::stderr().lock();
    // A failed write changes nothing.
    let _ = stderr
        .write_all(line.as_bytes())
        .and_then(|()| stderr.flush());
    true
}

fn same_attempt(
    previous: &Observation,
    next: &orchbee_workbench_protocol::WorkbenchWorktreeResult,
) -> bool {
    use orchbee_workbench_protocol::WorkbenchWorktreeOutcome as Outcome;
    let Observation::Server { reply } = previous else {
        return false;
    };
    matches!((&reply.outcome, &next.outcome), (Outcome::Available {project_id: before_project, attempt: before_attempt, ..},
        Outcome::Available {project_id, attempt, ..}) if before_project == project_id && before_attempt == attempt)
}

fn interrupted(
    answer: &mut Answer,
    signals: &mut ArmedSignals,
    deadline: Instant,
) -> Result<bool, Failure> {
    if signals
        .take()
        .map_err(|_| Failure::new(FailureKind::InternalFailure))?
        .is_some()
    {
        answer.wait = Some(Wait::Cancelled);
        Ok(true)
    } else if Instant::now() >= deadline {
        answer.wait = Some(Wait::TimedOut);
        Ok(true)
    } else {
        Ok(false)
    }
}

#[cfg(test)]
mod tests;
