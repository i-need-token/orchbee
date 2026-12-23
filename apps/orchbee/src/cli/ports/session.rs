//! One Session as the `port` and `process` commands ask it, on one connection and under one
//! deadline. Its first answer may come before a machine's first reading, so a read asks again
//! while that is on its way and leaves enough of the deadline to name what it lists.

use super::places::Places;
use crate::{
    agent_runtime::wait_backoff,
    cli::{
        Failure, FailureKind, caller_context::CallerTerminal, command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch, query, results, stage_reason_details,
    },
    invocation::Target,
    local_client::{LocalClient, ProcessesExchangeError},
    localization::Locale,
};
use orchbee_connection_handshake::WORKBENCH_PROCESSES;
use orchbee_workbench_protocol::{
    ProcessesAction, ProcessesFailure, ProcessesMachineState, ProcessesOutcome, ProcessesReport,
    ProcessesRequest, ProcessesView, ProtocolVersion, Snapshot, TerminalPresentationId,
    WorkbenchPlacement,
};
use std::{
    collections::BTreeSet,
    time::{Duration, Instant},
};

/// The longest the Session keeps one read for its machines' readings, with its way there and back.
const READING: Duration = Duration::from_millis(5_500);
/// What a read leaves of the deadline for the names of what it lists.
const NAMING: Duration = Duration::from_secs(1);
const PAUSE: Duration = Duration::from_millis(250);

pub(super) struct Session<'a> {
    client: LocalClient,
    pub(super) snapshot: Snapshot,
    pub(super) places: Places,
    caller: Option<CallerTerminal>,
    deadline: Instant,
    signals: &'a mut ArmedSignals,
}

impl<'a> Session<'a> {
    /// The Session's current snapshot, on a connection that serves these commands.
    pub(super) fn open(deadline: Instant, signals: &'a mut ArmedSignals) -> Result<Self, Failure> {
        // The caller is read before any runtime access, as every caller-mode command reads it.
        let caller = CallerTerminal::read_optional(|name| std::env::var_os(name))?;
        signals.check_before(deadline)?;
        let connected = query::stream_snapshot(deadline, signals.poll_fd());
        signals.check_before(deadline)?;
        let (client, snapshot) = connected?;
        if !client.server_serves(WORKBENCH_PROCESSES) {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", WORKBENCH_PROCESSES)));
        }
        let places = Places::new(&snapshot, caller.as_ref())
            .map_err(|failure| failure.source(results::snapshot_source(&snapshot)))?;
        Ok(Self {
            client,
            snapshot,
            places,
            caller,
            deadline,
            signals,
        })
    }

    /// The Workspace `target` names, by its ID.
    pub(super) fn workspace(&self, target: Option<&Target>) -> Result<Option<String>, Failure> {
        target
            .map(|target| {
                results::resolve_workspace(&self.snapshot, target)
                    .map(|workspace| workspace.workspace_id.as_str().to_owned())
            })
            .transpose()
    }

    /// The terminal `target` names, by its presentation.
    pub(super) fn terminal(&self, target: Option<&Target>) -> Result<Option<String>, Failure> {
        target
            .map(|target| {
                results::terminal_select(&self.snapshot, target).map(|row| row.presentation_id)
            })
            .transpose()
    }

    /// `failure` with the snapshot it was found against, unless it names another source.
    pub(super) fn sourced(&self, failure: Failure) -> Failure {
        if failure.source.is_some() {
            return failure;
        }
        failure.source(results::snapshot_source(&self.snapshot))
    }

    /// The report of `view`, asked again while a machine that `matters` has no first reading yet
    /// and the deadline leaves time for one.
    pub(super) fn report(
        &mut self,
        view: ProcessesView,
        others: bool,
        matters: impl Fn(&WorkbenchPlacement) -> bool,
    ) -> Result<ProcessesReport, Failure> {
        let mut report = self.read(view, others)?;
        while report.machines().iter().any(|row| {
            matches!(row.state, ProcessesMachineState::Reading {}) && matters(&row.machine)
        }) && Instant::now() + PAUSE + READING + NAMING <= self.deadline
        {
            self.pause(PAUSE)?;
            match self.read(view, others) {
                Ok(newer) => report = newer,
                Err(failure) if failure.kind == FailureKind::Cancelled => return Err(failure),
                // What was read stands, with the machine named as still being read.
                Err(_) => break,
            }
        }
        Ok(report)
    }

    /// One read of `view`.
    pub(super) fn read(
        &mut self,
        view: ProcessesView,
        others: bool,
    ) -> Result<ProcessesReport, Failure> {
        let outcome = self
            .ask(ProcessesAction::Read { view, others })?
            .map_err(|error| {
                Failure::new(match error {
                    ProcessesExchangeError::Unavailable => FailureKind::ServiceUnavailable,
                    ProcessesExchangeError::Encoding => FailureKind::InternalFailure,
                    ProcessesExchangeError::Protocol => FailureKind::ProtocolInvalid,
                    ProcessesExchangeError::Transport => FailureKind::TransportLoss,
                    ProcessesExchangeError::Timeout => FailureKind::Timeout,
                })
            })?;
        match outcome {
            ProcessesOutcome::Current { report } if report.view() == view => Ok(report),
            ProcessesOutcome::Failed {
                reason: ProcessesFailure::Denied,
            } => Err(Failure::new(FailureKind::Denied)),
            ProcessesOutcome::Failed {
                reason: ProcessesFailure::Unavailable,
            } => Err(Failure::new(FailureKind::ServiceUnavailable)),
            _ => Err(Failure::new(FailureKind::ProtocolInvalid)),
        }
    }

    /// Sends `action` once. The outer failure is an interrupt or the deadline, before or after.
    fn ask(
        &mut self,
        action: ProcessesAction,
    ) -> Result<Result<ProcessesOutcome, ProcessesExchangeError>, Failure> {
        self.signals.check_before(self.deadline)?;
        let request = ProcessesRequest {
            protocol_version: ProtocolVersion,
            request_id: query::request_id()?,
            session_id: self.snapshot.session_id.clone(),
            action,
        };
        let result = self
            .client
            .processes(request, self.deadline, self.signals.poll_fd());
        self.signals.check_before(self.deadline)?;
        Ok(result.map(|result| result.outcome))
    }

    /// Reads the names of `terminals`, from a newer snapshot when this one lacks a terminal that
    /// opened since.
    pub(super) fn name(
        &mut self,
        terminals: &BTreeSet<TerminalPresentationId>,
        locale: Locale,
    ) -> Result<(), Failure> {
        if terminals.iter().any(|id| !self.places.knows(id))
            && let Ok(snapshot) = query::refresh_snapshot(
                &mut self.client,
                &self.snapshot.session_id,
                self.snapshot.revision,
                self.deadline,
                self.signals,
            )
        {
            self.places = Places::new(&snapshot, self.caller.as_ref())?;
            self.snapshot = snapshot;
        }
        self.places.name(
            &mut self.client,
            &self.snapshot,
            terminals,
            locale,
            (self.deadline, self.signals),
        );
        if self.signals.requested() {
            return Err(Failure::new(FailureKind::Cancelled));
        }
        Ok(())
    }

    fn pause(&self, pause: Duration) -> Result<(), Failure> {
        if wait_backoff(self.signals.poll_fd(), pause) {
            Err(Failure::new(FailureKind::Cancelled))
        } else {
            Ok(())
        }
    }
}
