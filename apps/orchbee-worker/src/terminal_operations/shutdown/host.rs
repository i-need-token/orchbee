//! Bounded Host disposal uses typed inventory facts and never retries an uncertain exchange; it
//! asks again only after the Host refused a disposal because an outcome is not yet published, or a
//! step of settling what a move left here, which any Host takes again unchanged.
use super::super::old_copies::{self, OldCopy, Undone};
use crate::{
    host_connection::{HostBrokerConnection, HostExchange, HostFailure, PeerFailure},
    session_keeper::token,
};
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity, OperationId, ShutdownFailure,
    ShutdownStage,
};
use orchbee_local_ipc::LocalStream;
use orchbee_terminal_protocol::{
    CURRENT_PROTOCOL_VERSION, ConnectionControl, CorrelationId, Envelope, HandoverControl,
    HandoverState, InventoryControl, LifecycleControl, ListTerminals, MessageRole, PayloadEncoding,
    TerminalId, TerminalIdentity, TerminalSummary, TerminalTarget, TypedFailure,
    decode_connection_control, decode_inventory_control, decode_lifecycle_control,
    decode_transport_envelope, encode_inventory_control, encode_lifecycle_control,
    encode_transport_envelope,
};
use std::time::{Duration, Instant};

/// The Host refuses to dispose a settled terminal until its next event poll publishes the outcome;
/// the refusal is retryable and leaves the terminal unchanged.
const OUTCOME_PUBLICATION_PENDING: &str = "outcome-publication-pending";
const KEEPER_RELEASE_PENDING: &str = "keeper-release-pending";
/// One step of settling what a move left here, which waits on the Keeper; a Host bounds that wait
/// at 2 seconds.
const SETTLE_BUDGET: Duration = Duration::from_secs(3);
/// How long after a refused resume the next one is asked, since each one a Host refuses is recorded.
const SETTLE_SPACING: Duration = Duration::from_millis(250);

pub(super) struct Failure {
    pub(super) stage: ShutdownStage,
    pub(super) failure: ShutdownFailure,
    /// Why the Host refused, when that ended the attempt.
    pub(super) reason: Option<&'static str>,
    pub(super) retire: bool,
}

fn failed(stage: ShutdownStage, failure: ShutdownFailure, retire: bool) -> Failure {
    Failure {
        stage,
        failure,
        reason: None,
        retire,
    }
}

fn refused(stage: ShutdownStage, reason: &str) -> Failure {
    Failure {
        reason: Some(token(reason)),
        ..failed(stage, ShutdownFailure::HostRefused, false)
    }
}

/// A terminal a Host still holds.
struct Listed {
    identity: TerminalIdentity,
    state: State,
}

/// What a stop does with a terminal.
enum State {
    /// It ended or never started, so the Host disposes of it.
    Disposable,
    /// Its program runs, or its end has not settled.
    Running,
    /// A move left it here: an import nobody claimed yet, or the copy of a terminal in the Host it
    /// was moving from.
    Moving(HandoverState),
}

/// What became of the copy a move left in its old Host.
enum Settled {
    /// The Host reads the terminal again, or dropped the copy.
    Yes,
    /// Another Host claimed the terminal, and this one keeps its copy for as long as it runs.
    Kept,
    /// The Host cannot tell yet whether another one claimed it, for this reason.
    Refused(&'static str),
}

struct Exchange<'a> {
    host: &'a HostBrokerConnection,
    server: &'a LocalStream,
    deadline: Instant,
    correlation: CorrelationId,
}

impl Exchange<'_> {
    /// One request and its exact reply; a Host refusal is returned as data for the caller to judge.
    fn send(
        &self,
        stage: ShutdownStage,
        kind: u16,
        payload: &[u8],
    ) -> Result<Result<Vec<u8>, TypedFailure>, Failure> {
        if Instant::now() >= self.deadline {
            return Err(failed(stage, ShutdownFailure::Deadline, false));
        }
        let invalid = || failed(stage, ShutdownFailure::Protocol, true);
        let request = encode_transport_envelope(&Envelope {
            correlation_id: Some(self.correlation),
            host_epoch: Some(self.host.host_epoch()),
            kind,
            optional_message: false,
            payload,
            payload_encoding: PayloadEncoding::ControlJson,
            protocol: CURRENT_PROTOCOL_VERSION,
            role: MessageRole::Request,
        })
        .map_err(|_| invalid())?;
        let mut exchange = HostExchange::before(self.host, self.server, self.deadline);
        let response = exchange
            .prepare()
            .and_then(|()| exchange.round_trip(&request))
            .map_err(|failure| {
                failed(
                    stage,
                    if exchange.deadline_elapsed() {
                        ShutdownFailure::Deadline
                    } else if failure == PeerFailure::Protocol {
                        ShutdownFailure::Protocol
                    } else {
                        ShutdownFailure::Transport
                    },
                    true,
                )
            })?;
        let envelope = decode_transport_envelope(&response).map_err(|_| invalid())?;
        if envelope.role != MessageRole::Response
            || envelope.protocol != CURRENT_PROTOCOL_VERSION
            || envelope.correlation_id != Some(self.correlation)
            || envelope.host_epoch != Some(self.host.host_epoch())
            || envelope.optional_message
            || envelope.payload_encoding != PayloadEncoding::ControlJson
        {
            return Err(invalid());
        }
        if let Ok(ConnectionControl::TypedFailure(refusal)) =
            decode_connection_control(envelope.kind, envelope.role, envelope.payload)
        {
            return Ok(Err(refusal));
        }
        Ok(Ok(response))
    }

    /// The first terminal the Host holds, but for the copy `kept`.
    fn first(&self, kept: Option<TerminalIdentity>) -> Result<Option<Listed>, Failure> {
        let invalid = || failed(ShutdownStage::Inventory, ShutdownFailure::Protocol, true);
        let maximum_terminals = if kept.is_some() { 2 } else { 1 };
        let control = encode_inventory_control(&InventoryControl::ListTerminals(ListTerminals {
            cursor: None,
            maximum_terminals,
        }))
        .map_err(|_| invalid())?;
        let record = self
            .send(ShutdownStage::Inventory, control.kind, &control.payload)?
            .map_err(|refusal| refused(ShutdownStage::Inventory, &refusal.code))?;
        let envelope = decode_transport_envelope(&record).map_err(|_| invalid())?;
        let InventoryControl::TerminalList(page) =
            decode_inventory_control(envelope.kind, envelope.role, envelope.payload)
                .map_err(|_| invalid())?
        else {
            return Err(invalid());
        };
        if page.terminals.len() > usize::from(maximum_terminals) {
            return Err(invalid());
        }
        let first = page
            .terminals
            .into_iter()
            .map(|summary| match summary {
                TerminalSummary::AwaitingStart { core }
                | TerminalSummary::Exited { core, .. }
                | TerminalSummary::Failed { core, .. } => (core, State::Disposable),
                TerminalSummary::Running { core, .. }
                | TerminalSummary::Finishing { core, .. }
                | TerminalSummary::ContainingFailure { core, .. } => (core, State::Running),
            })
            .find(|(core, _)| Some(core.identity) != kept);
        let Some((core, state)) = first else {
            // A page without another terminal is the Host's last.
            return if page.next_cursor.is_some() {
                Err(invalid())
            } else {
                Ok(None)
            };
        };
        if core.identity.host_epoch != self.host.host_epoch() {
            return Err(invalid());
        }
        Ok(Some(Listed {
            identity: core.identity,
            state: core.handover.map_or(state, State::Moving),
        }))
    }

    /// Settles the copy a move left in this Host as `terminal`. A quiesced one reads again unless
    /// the Keeper counts the terminal as claimed, so the stop ends its program here; the copy of a
    /// claimed one is dropped, which ends no program: the Host that runs it ends it, or, when none
    /// does, the Keeper's end.
    fn settle_copy(&self, terminal: TerminalId, state: HandoverState) -> Result<Settled, Failure> {
        let stage = ShutdownStage::Force;
        let mut ask = |control: &HandoverControl| {
            // An exchange cut short by the stop's deadline would end the connection.
            if self.deadline.saturating_duration_since(Instant::now()) < SETTLE_BUDGET {
                return Err(failed(stage, ShutdownFailure::Deadline, false));
            }
            old_copies::ask(self.host, self.server, SETTLE_BUDGET, control).map_err(|error| {
                let failure = match HostFailure::find(error.as_ref()) {
                    Some(failure) if failure.deadline => ShutdownFailure::Deadline,
                    Some(failure) if failure.class != PeerFailure::Protocol => {
                        ShutdownFailure::Transport
                    }
                    _ => ShutdownFailure::Protocol,
                };
                failed(stage, failure, true)
            })
        };
        if state == HandoverState::Quiesced {
            match old_copies::undo(terminal, None, &mut |_, control| ask(control))? {
                Undone::Whole => return Ok(Settled::Yes),
                Undone::Claimed(_) | Undone::Unclaimed => {}
                Undone::Refused { refused, .. } => return Ok(Settled::Refused(refused.reason())),
            }
        }
        Ok(match old_copies::end(terminal, true, &mut ask)? {
            OldCopy::Gone => Settled::Yes,
            OldCopy::Moved | OldCopy::Reads | OldCopy::Left { .. } => Settled::Kept,
        })
    }

    fn lifecycle(&self, identity: TerminalIdentity, dispose: bool) -> Result<(), Failure> {
        let stage = if dispose {
            ShutdownStage::Dispose
        } else {
            ShutdownStage::Force
        };
        let invalid = || failed(stage, ShutdownFailure::Protocol, true);
        let target = TerminalTarget {
            terminal_id: identity.terminal_id,
        };
        let control = encode_lifecycle_control(&if dispose {
            LifecycleControl::DisposeTerminal(target)
        } else {
            LifecycleControl::ForceTerminateTerminal(target)
        })
        .map_err(|_| invalid())?;
        let cleanup = if dispose {
            let identity = HostTerminalIdentity::new(
                HostCreationId::from_bytes(*identity.creation_id.as_bytes())
                    .map_err(|_| invalid())?,
                HostEpoch::from_bytes(*identity.host_epoch.as_bytes()).map_err(|_| invalid())?,
                HostTerminalId::from_bytes(*identity.terminal_id.as_bytes())
                    .map_err(|_| invalid())?,
            );
            Some(
                self.host
                    .prepare_target_cleanup(identity)
                    .map_err(|_| failed(stage, ShutdownFailure::HostRefused, false))?,
            )
        } else {
            None
        };
        let record = loop {
            match self.send(stage, control.kind, &control.payload)? {
                Ok(record) => break record,
                // The inventory read settled this terminal; the Host's next event poll publishes
                // its outcome, or the disposal started a Keeper's release, which settles within
                // the Keeper's reply deadline. Either way the same disposal is asked again within
                // the stop's deadline.
                Err(refusal)
                    if dispose
                        && (refusal.code == OUTCOME_PUBLICATION_PENDING
                            || refusal.code == KEEPER_RELEASE_PENDING) =>
                {
                    if !super::pause(super::POLL_SPACING, self.deadline) {
                        return Err(failed(stage, ShutdownFailure::Deadline, false));
                    }
                }
                Err(refusal) => return Err(refused(stage, &refusal.code)),
            }
        };
        let envelope = decode_transport_envelope(&record).map_err(|_| invalid())?;
        let control = decode_lifecycle_control(envelope.kind, envelope.role, envelope.payload)
            .map_err(|_| invalid())?;
        match (dispose, control) {
            (true, LifecycleControl::DisposeTerminalAccepted(actual))
            | (false, LifecycleControl::ForceTerminateTerminalAccepted(actual))
                if actual == target => {}
            // This lifecycle exchange requires its exact target-bearing acknowledgment; other control records cannot confirm it.
            _ => return Err(invalid()),
        }
        if let Some(cleanup) = cleanup {
            self.host.commit_target_cleanup(cleanup);
        }
        Ok(())
    }
}

/// Ends every terminal `host` runs and disposes of it. Returns whether the Host still keeps the copy
/// of a terminal another Host claimed, so it never exits on its own.
pub(super) fn drain(
    host: &HostBrokerConnection,
    server: &LocalStream,
    operation: OperationId,
    deadline: Instant,
    disposed: &mut u32,
) -> Result<bool, Failure> {
    let exchange = Exchange {
        host,
        server,
        deadline,
        correlation: CorrelationId::from_bytes(operation.as_bytes()).expect("nonzero operation"),
    };
    // Why the Host last refused to settle a copy, which an attempt that runs out of time names.
    let mut refusal = None;
    drain_each(&exchange, disposed, &mut refusal).map_err(|failure| Failure {
        reason: failure.reason.or(refusal),
        ..failure
    })
}

fn drain_each(
    exchange: &Exchange<'_>,
    disposed: &mut u32,
    refusal: &mut Option<&'static str>,
) -> Result<bool, Failure> {
    let mut forced = None;
    // A Host exports one terminal at a time, so it keeps one such copy at most.
    let mut kept = None;
    loop {
        let Some(Listed { identity, state }) = exchange.first(kept)? else {
            return Ok(kept.is_some());
        };
        if let Some(previous) = forced
            && previous != identity
        {
            return Err(failed(
                ShutdownStage::Inventory,
                ShutdownFailure::Protocol,
                true,
            ));
        }
        let wait = match state {
            State::Disposable => {
                if *disposed == u32::MAX {
                    return Err(failed(
                        ShutdownStage::Dispose,
                        ShutdownFailure::HostRefused,
                        false,
                    ));
                }
                exchange.lifecycle(identity, true)?;
                *disposed += 1;
                forced = None;
                continue;
            }
            State::Running if forced.is_none() => {
                exchange.lifecycle(identity, false)?;
                forced = Some(identity);
                continue;
            }
            // The Host ends an import nobody claims at its own deadline.
            State::Running | State::Moving(HandoverState::Restored) => super::POLL_SPACING,
            State::Moving(state) => match exchange.settle_copy(identity.terminal_id, state)? {
                Settled::Yes => continue,
                Settled::Kept => {
                    kept = Some(identity);
                    continue;
                }
                Settled::Refused(reason) => {
                    *refusal = Some(reason);
                    SETTLE_SPACING
                }
            },
        };
        if !super::pause(wait, exchange.deadline) {
            return Err(failed(
                ShutdownStage::Inventory,
                ShutdownFailure::Deadline,
                false,
            ));
        }
    }
}
