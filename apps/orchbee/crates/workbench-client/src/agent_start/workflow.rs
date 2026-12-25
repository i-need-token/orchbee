//! Agent startup workflow. One absolute budget covers admission, the single send and the early
//! check; with a name it also covers reservation, readiness observation and best-effort name
//! release.

use super::command::Shell;
use super::failure::ExchangeFailure;
use super::{DeliveryDisposition, Report, Request, ReservationState, Target, Verdict, elapsed_ms};
use super::{Failure, StartFailure, Submission};
use crate::agent_runtime::startup as agent_start_runtime;
use crate::agent_runtime::startup::binding::StartTerminal;
use crate::local_client::{
    LocalClient,
    agent::{AgentExchangeError, AgentExchangeFailure},
    workbench::metadata_exchange::MetadataExchangeReason,
};
use orchbee_agent_observation_protocol::{
    AgentHostEpoch, AgentHostTerminalId, AgentLaunchOutcome, AgentLaunchReceipt,
    AgentLaunchRequest, AgentLaunchReservation, AgentLifecycle, AgentObservationFreshness,
    AgentPresentationId, AgentReportProvider, AgentRunToken, AgentSafeInteger, AgentSemanticStatus,
    AgentSessionId, ObapRequestId, ShellRoot, idle_shell_only,
};
use orchbee_local_ipc::LocalIo;
use orchbee_terminal_protocol::{TerminalLaunchKind, TerminalProcess, TerminalProcessInfo};
use orchbee_workbench_protocol::{AgentStartSelector, PanelAgentState, Snapshot, WorkbenchPanelId};
use std::sync::Arc;
use std::time::{Duration, Instant};

const READ_BUDGET: Duration = Duration::from_secs(5);
/// How long after submission a shell back at its prompt means the command ended: the early check
/// of a start without a name, and the exit rule of a named start's observation.
const SETTLE: Duration = Duration::from_millis(3000);
/// How long after submission observation waits while an integration may report the canonical
/// Session, so an enabled hook binds the name before observation confirms without one.
const CANONICAL_HEAD_START: Duration = Duration::from_secs(10);

#[cfg(test)]
mod tests;

struct Workflow<'a> {
    progress: Option<&'a dyn Fn(super::Progress)>,
    observe_after: Duration,
    request: &'a Request,
    started: Instant,
    deadline: Instant,
    reservation: Option<ObapRequestId>,
    last_observed: Option<AgentLaunchReservation>,
    state: ReservationState,
    submission: Option<Submission>,
    delivery: DeliveryDisposition,
    last_read_failure: Option<Box<Failure>>,
    /// The new shell takes no start command, so its not-idle refusal is final.
    shell_refused: bool,
    /// The terminal the start runs in, once the Snapshot shows it bound.
    terminal: Option<orchbee_client_server_protocol::TerminalId>,
    /// The mark of the line a start without a name typed, where its shell takes one.
    run_token: Option<AgentRunToken>,
}

#[allow(clippy::too_many_arguments)]
pub(super) fn run_on_origin(
    request: Request,
    started: Instant,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
    origin: &crate::local_client::LocalClientOrigin,
    clock: crate::local_client::LocalOperationClock,
    panel: orchbee_workbench_protocol::WorkbenchPanelId,
    progress: &dyn Fn(super::Progress),
) -> Report {
    let admitted = step_deadline(deadline).and_then(|step| {
        agent_start_runtime::snapshot_from_origin(origin, clock, step, wake)
            .map_err(|error| Failure::Admission(Box::new(error)))
    });
    // A remote origin's integrations live on its host, where this Client's Capsule evidence says
    // nothing, so the canonical Session keeps its head start there.
    let observe_after = observation_delay(!origin.is_local() || local_hook_may_report());
    match settle_cancellation(admitted, wake) {
        Ok((client, snapshot)) => run_admitted(
            &request,
            started,
            deadline,
            wake,
            client,
            snapshot,
            Target::main(panel),
            Some(progress),
            observe_after,
        ),
        Err(failure) => Report::preflight(request, started, failure),
    }
}

/// Cap one startup exchange at five seconds without extending the caller's absolute budget.
///
/// # Errors
/// Returns a deadline failure when no part of the original budget remains.
pub fn step_deadline(deadline: Instant) -> Result<Instant, Failure> {
    let now = Instant::now();
    if now >= deadline {
        return Err(Failure::Start(StartFailure::Deadline));
    }
    Ok(deadline.min(now + READ_BUDGET))
}

/// Whether a hook on this machine may report a start's canonical Session: an integration may have
/// been enabled here, and the platform keeps the Agent observation channel. Windows withdrew it, so
/// no start there waits for a hook.
pub(super) fn local_hook_may_report() -> bool {
    cfg!(not(windows)) && orchbee_local_runtime::agent_integration_may_have_been_enabled()
}

/// How long after submission observation may confirm a start without a canonical Session: the
/// settling period, or the canonical head start while an integration may have been enabled.
pub(super) const fn observation_delay(integration_may_be_enabled: bool) -> Duration {
    if integration_may_be_enabled {
        CANONICAL_HEAD_START
    } else {
        SETTLE
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn run_admitted(
    request: &Request,
    started: Instant,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
    mut client: LocalClient,
    snapshot: Snapshot,
    target: Target,
    progress: Option<&dyn Fn(super::Progress)>,
    observe_after: Duration,
) -> Report {
    let mut workflow = Workflow {
        progress,
        observe_after,
        request,
        started,
        deadline,
        reservation: None,
        last_observed: None,
        state: ReservationState::None,
        submission: None,
        delivery: DeliveryDisposition::NotApplied,
        last_read_failure: None,
        shell_refused: false,
        terminal: None,
        run_token: None,
    };
    // Only a Session that types the line at a confirmed prompt may receive it; there is no
    // ungated fallback. The line this platform's shells read must fit before anything is read.
    let result = if client.server_serves(orchbee_connection_handshake::PROMPT_GATED_INPUT) {
        if super::command::fits(request.provider.as_str(), &request.args) {
            workflow.span(&mut client, &snapshot, &target, wake)
        } else {
            Err(Failure::Start(StartFailure::CommandTooLong))
        }
    } else {
        Err(Failure::Start(StartFailure::SessionTooOld))
    };
    let result = settle_cancellation(result, wake);
    drop(client);
    workflow.finish(result, target.panel)
}

fn settle_cancellation<T>(
    result: Result<T, Failure>,
    wake: Option<LocalIo<'_>>,
) -> Result<T, Failure> {
    match result {
        Err(failure)
            if !failure.unknown()
                && agent_start_runtime::wait_backoff(wake, Duration::from_millis(1)) =>
        {
            Err(Failure::Start(StartFailure::Cancelled))
        }
        result => result,
    }
}

impl Workflow<'_> {
    fn step(&self) -> Result<Instant, Failure> {
        let now = Instant::now();
        if now >= self.deadline {
            return Err(Failure::Start(StartFailure::Deadline));
        }
        Ok(self.deadline.min(now + READ_BUDGET))
    }

    fn span(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        target: &Target,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Confirmed, Failure> {
        let terminal =
            agent_start_runtime::binding::terminal(snapshot, &target.panel, target.child.as_ref())
                .map_err(Failure::Terminal)?;
        self.terminal = Some(terminal.binding.terminal.clone());
        let answer = self.launch_on_session(client, snapshot, &terminal, wake);
        if answer.is_err() && self.state == ReservationState::Pending {
            self.release(client);
        }
        answer
    }

    fn launch_on_session(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        terminal: &StartTerminal,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Confirmed, Failure> {
        let sample = self.sample(client, terminal, wake)?;
        if self.request.start_command {
            // The Server delivers and watches the start of a creation that carried one: managed
            // PowerShell, zsh, bash or fish runs it as its first command, a marked cmd gets the
            // line once at its first confirmed prompt, and any other shell gets nothing. This
            // Client never types it and reserves nothing.
            if sample.info.launch_kind == Some(TerminalLaunchKind::ManagedPowershell) {
                return Ok(Confirmed::Sent);
            }
            return match root_shell(&sample.info)? {
                ShellRoot::Interactive => Ok(Confirmed::Sent),
                ShellRoot::Other | ShellRoot::Unreadable => {
                    self.shell_refused = true;
                    Err(Failure::Start(StartFailure::TerminalNotIdle))
                }
            };
        }
        let shell = idle_shell(&sample.info)?;
        // The Host's own launch record, not the root's command line, selects the command format;
        // the idle-shell check above admits only the shells named here.
        let family = match sample.info.launch_kind {
            Some(TerminalLaunchKind::ManagedPowershell) => Shell::Powershell,
            Some(
                TerminalLaunchKind::ManagedZsh
                | TerminalLaunchKind::ManagedBash
                | TerminalLaunchKind::ManagedFish,
            ) => Shell::Posix,
            _ => Shell::Cmd,
        };
        let provider = self.request.provider.as_str();
        let arguments = self.arguments(client, snapshot, wake)?;
        let edition = if terminal.in_catalog {
            agent_start_runtime::edition::other(client, snapshot, provider, self.step()?, wake)
        } else {
            None
        };
        let session = super::command::launch_session(provider, &arguments);
        let text =
            super::command::launch(provider, edition, &arguments, session.as_deref(), family)
                .ok_or(Failure::Start(StartFailure::CommandTooLong))?;
        let Some(name) = self.request.name.clone() else {
            // Without a name nothing is reserved: the line goes once to the confirmed prompt and
            // the early check reads only the shell's own answer.
            interrupted(wake)?;
            // The line still carries a run prefix where the shell strips one: only a prefixed
            // line stays out of the person's history. Nothing reserved this token, so no receipt
            // is read for it.
            let run_token = (family != Shell::Cmd).then(mint_run_token).flatten();
            let submitted = self.submit(
                client,
                snapshot,
                terminal,
                &text,
                family,
                run_token.as_ref(),
                wake,
            )?;
            self.run_token = run_token;
            return self.check_early(client, terminal, submitted, wake);
        };
        let before = shell.clone();
        let epoch = AgentHostEpoch::parse(&sample.epoch.to_text()).map_err(|_| invalid())?;
        let physical = AgentHostTerminalId::parse(&sample.info.terminal_id.to_text())
            .map_err(|_| invalid())?;
        let presentation =
            AgentPresentationId::parse(terminal.presentation.as_str()).map_err(|_| invalid())?;
        let ttl = self
            .deadline
            .saturating_duration_since(Instant::now())
            .as_millis();
        if ttl <= 3000 {
            return Err(Failure::Start(StartFailure::Deadline));
        }
        interrupted(wake)?;
        let reservation_id = agent_start_runtime::obap_identity().map_err(|_| Failure::Identity)?;
        self.reservation = Some(reservation_id.clone());
        // Once a mutating exchange starts, only its correlated reply can settle
        // this knowledge. A lost reply is never followed by another reserve.
        self.state = ReservationState::Unknown;
        let outcome = exchange(
            client,
            AgentLaunchRequest::Reserve {
                request_id: reservation_id.clone(),
                name: name.clone(),
                provider_id: self.request.provider.clone(),
                presentation_id: presentation.clone(),
                host_epoch: epoch.clone(),
                host_terminal_id: physical.clone(),
                ttl_ms: AgentSafeInteger::new(u64::try_from(ttl).map_err(|_| invalid())?),
            },
            self.step()?,
            wake,
        )?;
        let (reservation, run_token) = match outcome {
            AgentLaunchOutcome::Reserved {
                reservation,
                run_token,
            } if reservation.reservation_id == reservation_id
                && reservation.name == name
                && reservation.provider_id == self.request.provider
                && reservation.binding.presentation_id == presentation
                && reservation.binding.host_epoch == epoch
                && reservation.binding.host_terminal_id == physical =>
            {
                (reservation, run_token)
            }
            outcome @ (AgentLaunchOutcome::Rejected { .. }
            | AgentLaunchOutcome::Unavailable { .. }) => {
                self.state = ReservationState::None;
                return Err(refusal(outcome));
            }
            // This Agent launch phase consumes its corresponding receipt; other outcomes cannot establish that phase.
            _ => return Err(Failure::Start(StartFailure::ReplyNotConfirmed)),
        };
        self.state = ReservationState::Pending;
        self.last_observed = Some(reservation.clone());
        let latest = self.sample(client, terminal, wake)?;
        let latest_shell = idle_shell(&latest.info)?;
        // Both observations use the same frozen presentation binding. Recheck
        // the live Host incarnation and shell process before the one input send.
        if latest.epoch != sample.epoch
            || latest.info.terminal_id != sample.info.terminal_id
            || latest_shell.pid != before.pid
            || latest_shell.creation_time != before.creation_time
            || latest_shell.image != before.image
            || latest_shell.command_line != before.command_line
        {
            return Err(Failure::Start(StartFailure::BindingChanged));
        }
        interrupted(wake)?;
        let submitted = self.submit(
            client,
            snapshot,
            terminal,
            &text,
            family,
            Some(&run_token),
            wake,
        )?;
        self.observe(client, snapshot, terminal, &reservation, submitted, wake)
    }

    /// What the line passes to the provider: the person's launch settings, which the Server adds
    /// to a start in a new terminal, and the start's own arguments.
    fn arguments(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Vec<String>, Failure> {
        interrupted(wake)?;
        let provider =
            AgentStartSelector::parse(self.request.provider.as_str()).ok_or_else(invalid)?;
        let settings = agent_start_runtime::settings::launch(
            client,
            snapshot,
            agent_start_runtime::workbench_request_id().map_err(|_| Failure::Identity)?,
            provider,
            self.step()?,
            wake,
        )
        .map_err(|error| self.read_failure(unread_settings(&error)))?;
        super::command::with_settings(provider, &settings, &self.request.args)
            .map_err(|_| invalid())
    }

    /// Types the one launch line at the confirmed prompt and records its receipt; a refusal
    /// typed nothing. `run_token` marks the line for the receipt of a shell that strips the mark.
    #[allow(clippy::too_many_arguments)]
    fn submit(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        terminal: &StartTerminal,
        text: &str,
        shell: Shell,
        run_token: Option<&AgentRunToken>,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Instant, Failure> {
        let text = super::command::typed_line(text, shell, run_token);
        let receipt = match agent_start_runtime::send::submit_prompt(
            client,
            &terminal.binding,
            snapshot.revision,
            &text,
            // PowerShell takes a Right before Enter to flush its paste handling; zsh, bash and
            // fish take the pasted line and Enter as they are.
            shell == Shell::Powershell,
            self.step()?,
            wake,
        ) {
            Ok(receipt) => receipt,
            Err(error) => {
                let failure = Arc::new(error);
                let failed = Failure::Send(Arc::clone(&failure));
                self.delivery = if failed.unknown() {
                    DeliveryDisposition::Unknown
                } else {
                    DeliveryDisposition::NotApplied
                };
                self.submission = Some(Submission::Failed(failure));
                return Err(failed);
            }
        };
        let submitted = Instant::now();
        self.delivery = delivery_disposition(receipt.verdict());
        // Preserve the actual input receipt independently of subsequent readiness.
        let refusal = receipt.refusal();
        self.submission = Some(Submission::Sent(Box::new(receipt)));
        if let Some(reason) = refusal {
            return Err(Failure::Start(match reason {
                agent_start_runtime::send::InputFailure::PromptUnconfirmed(state) => {
                    StartFailure::PromptUnconfirmed(state)
                }
                agent_start_runtime::send::InputFailure::HostGateUnsupported => {
                    StartFailure::TerminalTooOld
                }
                reason => StartFailure::InputNotAccepted(reason),
            }));
        }
        if let Some(progress) = self.progress {
            progress(super::Progress::Observing);
        }
        Ok(submitted)
    }

    /// The early check of a start without a name. The command was typed at `submitted`; this reads
    /// only whether the shell came back to its prompt within [`SETTLE`]: after a process of the
    /// requested provider was seen, the Agent exited; without one, the command was not found or
    /// failed before the Agent appeared. A shell that runs a function or looks for a program has
    /// no process of its own to show, so one that marks its commands must also have reported the
    /// end of this one. A shell still running something at the end, or a Panel this check can no
    /// longer read, leaves the start sent.
    fn check_early(
        &mut self,
        client: &mut LocalClient,
        terminal: &StartTerminal,
        submitted: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Confirmed, Failure> {
        let request = self.request;
        let requested = request.provider.as_str();
        let mut seen = false;
        loop {
            let process = match self.sample(client, terminal, wake) {
                Ok(process) => process,
                Err(failure) if failure.cancelled() => return Err(failure),
                Err(_) => return Ok(Confirmed::Sent),
            };
            seen |= agent_start_runtime::interpret(&process.info)
                .iter()
                .any(|process| process.provider == Some(requested));
            let settled = submitted.elapsed() >= SETTLE;
            if idle_shell(&process.info).is_ok()
                && (seen || settled)
                && !self.still_runs(client, terminal, wake)
            {
                return Err(Failure::Start(if seen {
                    StartFailure::AgentExited
                } else {
                    StartFailure::CommandNotFound
                }));
            }
            if settled {
                return Ok(Confirmed::Sent);
            }
            let delay = Duration::from_millis(100)
                .min(self.deadline.saturating_duration_since(Instant::now()));
            if agent_start_runtime::wait_backoff(wake, delay) {
                return Err(Failure::Start(StartFailure::Cancelled));
            }
        }
    }

    /// Whether the shell of `terminal` marks its commands and has not reported the end of the one
    /// this start typed.
    fn still_runs(
        &self,
        client: &mut LocalClient,
        terminal: &StartTerminal,
        wake: Option<LocalIo<'_>>,
    ) -> bool {
        let (Some(token), Ok(step)) = (&self.run_token, self.step()) else {
            return false;
        };
        agent_start_runtime::typed_command::ended(client, &terminal.binding, token, step, wake)
            == Some(false)
    }

    fn observe(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        terminal: &StartTerminal,
        reservation: &AgentLaunchReservation,
        submitted: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Confirmed, Failure> {
        loop {
            interrupted(wake)?;
            let outcome = exchange(
                client,
                AgentLaunchRequest::Inspect {
                    request_id: agent_start_runtime::obap_identity()
                        .map_err(|_| Failure::Identity)?,
                    reservation_id: reservation.reservation_id.clone(),
                },
                self.step()?,
                wake,
            )
            .map_err(|failure| self.read_failure(failure))?;
            let (pending, candidate, receipt) = match outcome {
                AgentLaunchOutcome::Pending {
                    reservation: pending,
                    candidate_session_id,
                    receipt,
                } if same_reservation(reservation, &pending) => {
                    (pending, candidate_session_id, receipt)
                }
                other => return Err(refusal(other)),
            };
            self.last_observed = Some(pending.clone());
            // The launched command already returned to the managed PowerShell prompt.
            if let AgentLaunchReceipt::Finished { succeeded } = receipt {
                return Err(Failure::Start(if succeeded {
                    StartFailure::AgentExited
                } else {
                    StartFailure::LaunchFailed
                }));
            }
            let process = self.sample(client, terminal, wake)?;
            if process.epoch.to_text() != reservation.binding.host_epoch.as_str()
                || process.info.terminal_id.to_text()
                    != reservation.binding.host_terminal_id.as_str()
                || terminal.presentation.as_str() != reservation.binding.presentation_id.as_str()
            {
                return Err(Failure::Start(StartFailure::BindingChanged));
            }
            let identified = agent_start_runtime::identity::read(
                client,
                snapshot,
                &terminal.presentation,
                reservation.binding.host_terminal_id.as_str(),
                self.step()?,
                wake,
            );
            // The Server's run is the only foreground; without its answer this step selects none.
            let foreground =
                identified.map(|server| agent_start_runtime::foreground(&process.info, server));
            match foreground.map(|foreground| (foreground.selection, foreground.provider)) {
                Some((agent_start_runtime::Selection::Ambiguous, _)) => {
                    return Err(Failure::Start(StartFailure::RuntimeAmbiguous));
                }
                Some((agent_start_runtime::Selection::AgentChain, provider))
                    if provider != Some(self.request.provider.as_str()) =>
                {
                    // The Server settled another provider in this Terminal generation.
                    return Err(Failure::Start(StartFailure::ProviderMismatch));
                }
                Some((agent_start_runtime::Selection::Unavailable, _)) => {
                    return Err(Failure::Start(StartFailure::AgentExited));
                }
                _ => {}
            }
            if submitted.elapsed() >= SETTLE && idle_shell(&process.info).is_ok() {
                return Err(Failure::Start(StartFailure::AgentExited));
            }
            let requested = foreground.is_some_and(|foreground| {
                foreground.selection == agent_start_runtime::Selection::AgentChain
                    && foreground.provider == Some(self.request.provider.as_str())
            });
            // Without a canonical Session, the Server's process identity for the requested
            // provider and its published idle or blocked state confirm the start. No name binds
            // without that Session, so the reservation is released.
            if candidate.is_none() && requested && submitted.elapsed() >= self.observe_after {
                let published = agent_start_runtime::state::read(
                    client,
                    snapshot,
                    &terminal.presentation,
                    &reservation.binding,
                    self.step()?,
                    wake,
                )
                .filter(|published| observed_ready(published, &self.request.provider));
                if let Some(published) = published {
                    // A caller without progress keeps the blocked-start refusal it applies to a
                    // canonical attention request: its result promises an Agent ready for input.
                    if self.progress.is_none() && published.state == PanelAgentState::Blocked {
                        return Err(Failure::Start(StartFailure::AgentBlocked));
                    }
                    interrupted(wake)?;
                    self.release(client);
                    return Ok(Confirmed::Observed);
                }
            }
            if let Some(session_id) = candidate {
                let observed =
                    agent_start_runtime::observation::read(client, &session_id, self.step()?, wake)
                        .map_err(|error| {
                            self.read_failure(Failure::Observation(Box::new(error)))
                        })?;
                let detail = &observed.session;
                let pinned = detail.snapshot.provider_id == self.request.provider
                    && detail.snapshot.lifecycle == AgentLifecycle::Live
                    && detail
                        .snapshot
                        .presentation_attachments
                        .iter()
                        .any(|attachment| {
                            attachment.navigable
                                && attachment.presentation_id == reservation.binding.presentation_id
                                && attachment.generation == reservation.binding.generation
                        });
                if !pinned {
                    return Err(Failure::Start(StartFailure::BindingChanged));
                }
                let waiting = !detail.snapshot.pending_requests.is_empty()
                    || matches!(detail.status, AgentSemanticStatus::NeedsAttention { .. });
                if let Some(progress) = self.progress {
                    progress(if waiting {
                        super::Progress::WaitingInput
                    } else {
                        super::Progress::Observing
                    });
                } else if waiting {
                    return Err(Failure::Start(StartFailure::AgentBlocked));
                }
                let ready = !waiting
                    && detail.snapshot.observation.freshness == AgentObservationFreshness::Fresh
                    && matches!(
                        detail.status,
                        AgentSemanticStatus::Idle { .. }
                            | AgentSemanticStatus::Succeeded { .. }
                            | AgentSemanticStatus::Failed { .. }
                            | AgentSemanticStatus::Canceled { .. }
                            | AgentSemanticStatus::Interrupted { .. }
                    );
                if ready
                    && requested
                    && submitted.elapsed() >= SETTLE
                    && pending.settle_remaining_ms.value() == 0
                {
                    interrupted(wake)?;
                    self.state = ReservationState::Unknown;
                    let outcome = exchange(
                        client,
                        AgentLaunchRequest::Complete {
                            request_id: agent_start_runtime::obap_identity()
                                .map_err(|_| Failure::Identity)?,
                            reservation_id: reservation.reservation_id.clone(),
                            session_id: session_id.clone(),
                        },
                        self.step()?,
                        wake,
                    )?;
                    match outcome {
                        AgentLaunchOutcome::Completed {
                            reservation_id,
                            name,
                            session_id: confirmed,
                        } if reservation_id == reservation.reservation_id
                            && name == reservation.name
                            && confirmed == session_id =>
                        {
                            self.state = ReservationState::Completed;
                            return Ok(Confirmed::Canonical(session_id));
                        }
                        AgentLaunchOutcome::Rejected {
                            reason:
                                orchbee_agent_observation_protocol::AgentLaunchRejectionReason::NotReady,
                        } => self.state = ReservationState::Pending,
                        other @ (AgentLaunchOutcome::Rejected { .. }
                        | AgentLaunchOutcome::Unavailable { .. }) => {
                            self.state = ReservationState::Pending;
                            return Err(refusal(other));
                        }
                        // This Agent launch phase consumes its corresponding receipt; other outcomes cannot establish that phase.
                        _ => return Err(Failure::Start(StartFailure::ReplyNotConfirmed)),
                    }
                }
            }
            let delay = Duration::from_millis(100)
                .min(self.deadline.saturating_duration_since(Instant::now()));
            if agent_start_runtime::wait_backoff(wake, delay) {
                return Err(Failure::Start(StartFailure::Cancelled));
            }
        }
    }

    fn release(&mut self, client: &mut LocalClient) {
        let Some(reservation_id) = self.reservation.clone() else {
            return;
        };
        let Ok(deadline) = self.step() else {
            return;
        };
        let Ok(request_id) = agent_start_runtime::obap_identity() else {
            return;
        };
        self.state = ReservationState::Unknown;
        // A signal has already stopped startup. Give the name-release exchange
        // at most one second of the ORIGINAL budget, without its latched wake.
        let outcome = exchange(
            client,
            AgentLaunchRequest::Cancel {
                request_id,
                reservation_id: reservation_id.clone(),
            },
            deadline.min(Instant::now() + Duration::from_secs(1)),
            None,
        );
        match outcome {
            Ok(AgentLaunchOutcome::Released {
                reservation_id: confirmed,
            }) if confirmed == reservation_id => self.state = ReservationState::Released,
            Ok(AgentLaunchOutcome::Rejected {
                reason:
                    orchbee_agent_observation_protocol::AgentLaunchRejectionReason::ReservationNotFound,
            }) => self.state = ReservationState::Released,
            // This Agent launch phase consumes its corresponding receipt; other outcomes cannot establish that phase.
            _ => {}
        }
    }

    fn sample(
        &mut self,
        client: &mut LocalClient,
        terminal: &StartTerminal,
        wake: Option<LocalIo<'_>>,
    ) -> Result<agent_start_runtime::processes::Observation, Failure> {
        loop {
            interrupted(wake)?;
            let result =
                agent_start_runtime::processes::read(client, self.step()?, &terminal.binding, wake)
                    .map_err(|error| Failure::Process(Box::new(error)));
            match result {
                Err(failure) if failure.transient_sample() => {
                    self.last_read_failure = Some(Box::new(failure));
                    let delay = Duration::from_millis(50)
                        .min(self.deadline.saturating_duration_since(Instant::now()));
                    if agent_start_runtime::wait_backoff(wake, delay) {
                        return Err(Failure::Start(StartFailure::Cancelled));
                    }
                }
                other => {
                    if other.is_ok() {
                        self.last_read_failure = None;
                    }
                    return other.map_err(|failure| self.read_failure(failure));
                }
            }
        }
    }

    fn read_failure(&mut self, failure: Failure) -> Failure {
        // Read transports may report a closed pipe when their deadline fires.
        // The startup deadline governs these observations, but never rewrites
        // the uncertainty of a mutation or an input receipt.
        if Instant::now() >= self.deadline && (failure.transport_lost() || failure.timed_out()) {
            self.last_read_failure = Some(Box::new(failure));
            Failure::Start(StartFailure::Deadline)
        } else {
            failure
        }
    }

    fn finish(self, result: Result<Confirmed, Failure>, panel: WorkbenchPanelId) -> Report {
        let verdict = match result {
            Ok(Confirmed::Canonical(session)) => Verdict::Started { session },
            Ok(Confirmed::Observed) => Verdict::Observed { panel },
            Ok(Confirmed::Sent) => Verdict::Sent { panel },
            Err(failure) => Verdict::Failed {
                failure,
                read_cause: self.last_read_failure,
            },
        };
        Report {
            name: self.request.name.clone(),
            provider: self.request.provider.clone(),
            reservation: self.reservation,
            last_observed: self.last_observed,
            reservation_state: self.state,
            submission: self.submission,
            delivery: self.delivery,
            shell_refused: self.shell_refused,
            terminal: self.terminal,
            run_token: self.run_token,
            elapsed_ms: elapsed_ms(self.started),
            verdict,
        }
    }
}

/// Whether the published state shows the requested provider's Agent waiting for its user: idle,
/// or blocked on a prompt such as trust or login. Working, unknown and ended states never confirm.
fn observed_ready(
    published: &agent_start_runtime::state::Published,
    provider: &orchbee_agent_observation_protocol::AgentProviderId,
) -> bool {
    matches!(
        published.state,
        PanelAgentState::Idle | PanelAgentState::Blocked
    ) && published
        .agent
        .as_deref()
        .and_then(AgentReportProvider::lookup)
        .map(AgentReportProvider::native_provider_id)
        == Some(provider.as_str())
}

/// A fresh run token from OS entropy for a line no reservation covers; without entropy the line
/// goes unprefixed rather than with a predictable token.
fn mint_run_token() -> Option<AgentRunToken> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    AgentRunToken::parse(&format!("{:032x}", u128::from_be_bytes(bytes))).ok()
}

/// The evidence that settled a start.
enum Confirmed {
    Canonical(AgentSessionId),
    Observed,
    /// A start without a name passed its early check.
    Sent,
}

const fn delivery_disposition(verdict: agent_start_runtime::SendVerdict) -> DeliveryDisposition {
    match verdict {
        agent_start_runtime::SendVerdict::Quiet
        | agent_start_runtime::SendVerdict::AcceptedCleanupUnconfirmed => {
            DeliveryDisposition::Applied
        }
        agent_start_runtime::SendVerdict::PartialAccepted => DeliveryDisposition::PartiallyApplied,
        agent_start_runtime::SendVerdict::OutcomeUnknown => DeliveryDisposition::Unknown,
        agent_start_runtime::SendVerdict::Rejected
        | agent_start_runtime::SendVerdict::Unavailable => DeliveryDisposition::NotApplied,
    }
}

fn same_reservation(a: &AgentLaunchReservation, b: &AgentLaunchReservation) -> bool {
    a.reservation_id == b.reservation_id
        && a.name == b.name
        && a.provider_id == b.provider_id
        && a.binding == b.binding
}

/// How the sample's root reads as an interactive shell, from the Host's own launch record rather
/// than its command line. Only a shell the Host started with prompt marks can have its prompt
/// confirmed; a sample without a launch kind comes from a Host that predates the prompt gate.
fn root_shell(sample: &TerminalProcessInfo) -> Result<ShellRoot, Failure> {
    match sample.launch_kind {
        Some(
            TerminalLaunchKind::ManagedPowershell
            | TerminalLaunchKind::Cmd
            | TerminalLaunchKind::ManagedZsh
            | TerminalLaunchKind::ManagedBash
            | TerminalLaunchKind::ManagedFish,
        ) => Ok(ShellRoot::Interactive),
        Some(TerminalLaunchKind::Other) => Ok(ShellRoot::Other),
        None => Err(Failure::Start(StartFailure::TerminalTooOld)),
    }
}

/// Whether the terminal's shell runs nothing, by the rule that lets a start type into it.
#[must_use]
pub fn shell_is_idle(sample: &TerminalProcessInfo) -> bool {
    idle_shell(sample).is_ok()
}

fn idle_shell(sample: &TerminalProcessInfo) -> Result<&TerminalProcess, Failure> {
    let refuse = || Failure::Start(StartFailure::TerminalNotIdle);
    let interpreted = agent_start_runtime::interpret(sample);
    if !idle_shell_only(
        root_shell(sample)?,
        sample.processes.len() < orchbee_terminal_protocol::MAXIMUM_PROCESS_SAMPLE_ROWS,
        interpreted
            .iter()
            .filter(|p| p.facts.pid != sample.root_pid)
            .map(|p| p.facts.image.as_deref()),
    ) {
        return Err(refuse());
    }
    sample
        .processes
        .iter()
        .find(|p| p.pid == sample.root_pid)
        .ok_or_else(refuse)
}

fn interrupted(wake: Option<LocalIo<'_>>) -> Result<(), Failure> {
    if agent_start_runtime::wait_backoff(wake, Duration::from_millis(1)) {
        Err(Failure::Start(StartFailure::Cancelled))
    } else {
        Ok(())
    }
}
fn invalid() -> Failure {
    Failure::Start(StartFailure::InvalidProtocol)
}

fn unread_settings(error: &agent_start_runtime::settings::Error) -> Failure {
    use agent_start_runtime::settings::Error;
    Failure::Start(match error {
        Error::Unavailable => StartFailure::RuntimeUnavailable,
        Error::Exchange(
            MetadataExchangeReason::Deadline | MetadataExchangeReason::ResponseDeadline,
        ) => StartFailure::Exchange(ExchangeFailure::Timeout),
        Error::Exchange(
            MetadataExchangeReason::ConnectionUnavailable
            | MetadataExchangeReason::NotSubmitted
            | MetadataExchangeReason::Write
            | MetadataExchangeReason::Read,
        ) => StartFailure::Exchange(ExchangeFailure::Transport),
        Error::Exchange(MetadataExchangeReason::Encoding) => {
            StartFailure::Exchange(ExchangeFailure::Internal)
        }
        Error::Exchange(MetadataExchangeReason::Correlation | MetadataExchangeReason::Protocol) => {
            StartFailure::InvalidProtocol
        }
    })
}

fn refusal(outcome: AgentLaunchOutcome) -> Failure {
    match outcome {
        AgentLaunchOutcome::Rejected { reason } => Failure::Start(StartFailure::Rejected(reason)),
        AgentLaunchOutcome::Unavailable { .. } => Failure::Start(StartFailure::RuntimeUnavailable),
        AgentLaunchOutcome::Status { .. }
        | AgentLaunchOutcome::Reserved { .. }
        | AgentLaunchOutcome::Pending { .. }
        | AgentLaunchOutcome::Completed { .. }
        | AgentLaunchOutcome::Released { .. } => invalid(),
    }
}
fn exchange(
    client: &mut LocalClient,
    request: AgentLaunchRequest,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<AgentLaunchOutcome, Failure> {
    let mutating = !matches!(request, AgentLaunchRequest::Inspect { .. });
    client
        .submit_agent_launch_before_cancellable(request, deadline, wake)
        .map(|result| result.outcome().clone())
        .map_err(|failure| match failure {
            AgentExchangeError::Failed { .. } if mutating => {
                Failure::Start(StartFailure::ReplyNotConfirmed)
            }
            AgentExchangeError::Failed {
                reason:
                    AgentExchangeFailure::Write(io)
                    | AgentExchangeFailure::ResponseDeadline(io)
                    | AgentExchangeFailure::Response(
                        orchbee_agent_observation_protocol::AgentWireError::Io(io),
                    ),
                ..
            }
            | AgentExchangeError::RequestNotSubmitted(io) => Failure::Start(
                StartFailure::Exchange(if io.kind() == std::io::ErrorKind::TimedOut {
                    ExchangeFailure::Timeout
                } else {
                    ExchangeFailure::Transport
                }),
            ),
            AgentExchangeError::Failed { .. } => invalid(),
            // Only the explicitly recognized protocol failures have a more specific transport classification here.
            _ => Failure::Start(StartFailure::Exchange(ExchangeFailure::Internal)),
        })
}
