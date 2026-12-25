//! Typed Agent startup shared by the CLI adapter and native Client surfaces.
//!
//! Without a name, the workflow types the command once at the Panel's confirmed
//! prompt and ends after a short check for the shell's own answer; from then on
//! the Agent is observed like one typed by hand. With a name, it owns the
//! reserve -> one input submission -> readiness sequence that binds the name:
//! readiness is canonical, or observed from the terminal's process identity and
//! published state while no canonical Session has reported. Callers inject an
//! exact Panel terminal, one absolute deadline, and an optional cancellation wake.
//! Presentation, process-wide signals, and surface generations remain with their
//! callers.

// module-layer: workflow

use std::time::Instant;

use crate::agent_runtime::startup::send;
pub use failure::{ExchangeFailure, Failure, StartFailure};
use orchbee_agent_observation_protocol::{
    AgentLaunchReservation, AgentName, AgentProviderId, AgentSessionId, ObapRequestId,
};
use orchbee_client_server_protocol::SendPromptState;
use std::sync::Arc;

mod command;
mod failure;
mod workflow;

/// One already-validated startup intent. Panel selection is deliberately not
/// part of this value: the caller supplies the exact [`Target`] resolved for the
/// admitted Snapshot.
#[derive(Clone, Debug)]
pub struct Request {
    /// The name to bind once the Agent's integration reports its Session; `None` starts the
    /// Agent without reserving anything.
    pub name: Option<AgentName>,
    pub provider: AgentProviderId,
    pub(crate) args: Box<[String]>,
    /// The Panel's new shell was launched with this Agent as its first command, which the Server
    /// delivers and watches: the workflow never types it and only reads which shell took it.
    pub(crate) start_command: bool,
}

/// The exact terminal a start runs in: a Panel's main terminal, or one child terminal of it.
#[derive(Clone, Debug)]
pub struct Target {
    pub panel: orchbee_workbench_protocol::WorkbenchPanelId,
    /// The child terminal; `None` names the Panel's main terminal.
    pub child: Option<orchbee_workbench_protocol::TerminalPresentationId>,
}

impl Target {
    /// The Panel's main terminal.
    #[must_use]
    pub const fn main(panel: orchbee_workbench_protocol::WorkbenchPanelId) -> Self {
        Self { panel, child: None }
    }
}

impl Request {
    pub fn new(name: Option<AgentName>, provider: AgentProviderId, args: Vec<String>) -> Self {
        Self {
            name,
            provider,
            args: args.into_boxed_slice(),
            start_command: false,
        }
    }

    /// The Panel's new shell was launched with this Agent as its first command and the caller
    /// does not wait for the Agent: once that shell is seen to take it, the start ends with nothing
    /// typed. The Server types it into a marked cmd; a shell that takes no start command refuses
    /// at once as not idle.
    #[must_use]
    pub const fn started_as_command_unwatched(mut self) -> Self {
        self.start_command = true;
        self
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ReservationState {
    None,
    Pending,
    Unknown,
    Released,
    Completed,
}

/// What the startup workflow can prove about the one terminal input
/// submission. This remains separate from the workflow verdict: a later
/// readiness failure cannot erase input that was already accepted.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DeliveryDisposition {
    /// No record reached the Host queue, or submission never began.
    NotApplied,
    /// Every record reached the Host queue.
    Applied,
    /// A non-empty prefix reached the Host queue.
    PartiallyApplied,
    /// Transport loss left the delivery frontier unknown.
    Unknown,
}

impl DeliveryDisposition {
    pub(crate) const fn possibly_applied(self) -> bool {
        !matches!(self, Self::NotApplied)
    }
}

impl ReservationState {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Pending => "pending",
            Self::Unknown => "unknown",
            Self::Released => "released",
            Self::Completed => "completed",
        }
    }
}

/// Retain the sole input attempt's typed receipt or failure independently of startup readiness.
#[derive(Debug)]
pub enum Submission {
    Sent(Box<send::Receipt>),
    Failed(Arc<send::Error>),
}

/// Startup completion or its terminal failure, with the last failed read retained as a separate cause.
/// Delivery and reservation facts in the Report remain authoritative even when this verdict fails.
#[derive(Debug)]
pub enum Verdict {
    /// The canonical Session the Agent's integration reported is ready and holds the name.
    Started { session: AgentSessionId },
    /// Before any canonical Session reported, the Server's process identity named the requested
    /// provider in `panel` and its published state was idle, or blocked for a caller that reports
    /// progress. No name is bound and the reservation was released.
    Observed {
        panel: orchbee_workbench_protocol::WorkbenchPanelId,
    },
    /// Without a name, the command was typed at the confirmed prompt of `panel` and the shell did
    /// not come back to that prompt during the early check. Nothing waits for readiness: the
    /// Server shows the Agent as opening once its process is seen. When the Panel's new shell ran
    /// the Agent as its first command, nothing was typed and the Report holds no submission.
    Sent {
        panel: orchbee_workbench_protocol::WorkbenchPanelId,
    },
    Failed {
        failure: Failure,
        read_cause: Option<Box<Failure>>,
    },
}

/// Independently known reservation and delivery facts survive every later observation failure.
#[derive(Debug)]
pub struct Report {
    pub name: Option<AgentName>,
    pub provider: AgentProviderId,
    pub reservation: Option<ObapRequestId>,
    pub last_observed: Option<AgentLaunchReservation>,
    pub reservation_state: ReservationState,
    pub submission: Option<Submission>,
    pub(crate) delivery: DeliveryDisposition,
    /// The new shell takes no start command, so a not-idle refusal there is final.
    pub(crate) shell_refused: bool,
    /// The terminal the start ran in, once the Snapshot showed it bound.
    pub terminal: Option<orchbee_client_server_protocol::TerminalId>,
    /// The mark the typed line carries, which its shell echoes when the command starts and ends;
    /// `None` when nothing was typed or the shell takes no mark.
    pub run_token: Option<orchbee_agent_observation_protocol::AgentRunToken>,
    pub elapsed_ms: u64,
    pub verdict: Verdict,
}
impl Report {
    /// Record a failure before reservation or input, preserving the caller's elapsed-time origin.
    pub(crate) fn preflight(request: Request, started: Instant, failure: Failure) -> Self {
        Self {
            name: request.name,
            provider: request.provider,
            reservation: None,
            last_observed: None,
            reservation_state: ReservationState::None,
            submission: None,
            delivery: DeliveryDisposition::NotApplied,
            shell_refused: false,
            terminal: None,
            run_token: None,
            elapsed_ms: elapsed_ms(started),
            verdict: Verdict::Failed {
                failure,
                read_cause: None,
            },
        }
    }

    fn prompt_retryable(&self, failure: &Failure) -> bool {
        !self.shell_refused
            && !failure.unknown()
            && !failure.cancelled()
            && !matches!(
                self.reservation_state,
                ReservationState::Pending | ReservationState::Unknown
            )
            && !self.delivery.possibly_applied()
    }

    /// Whether the start typed nothing only because its new terminal is not ready yet: it is not
    /// bound yet, or its shell shows no idle, confirmed prompt yet. Nothing was delivered and no
    /// reservation is left pending, so starting again on that terminal is safe. A shell that takes
    /// no start command is never ready.
    #[must_use]
    pub fn awaits_new_shell(&self) -> bool {
        let Verdict::Failed { failure, .. } = &self.verdict else {
            return false;
        };
        self.prompt_retryable(failure)
            && matches!(
                failure,
                Failure::Terminal(_)
                    | Failure::Start(
                        StartFailure::TerminalNotIdle | StartFailure::PromptUnconfirmed(_)
                    )
            )
    }

    /// Whether an existing terminal (`--here`) has reported only zero initial prompt marks since
    /// launch, so waiting briefly for the shell's first prompt is safe without retrying busy or
    /// non-shell failures.
    #[must_use]
    pub fn awaits_unmarked(&self) -> bool {
        let Verdict::Failed { failure, .. } = &self.verdict else {
            return false;
        };
        self.prompt_retryable(failure)
            && matches!(
                failure,
                Failure::Start(StartFailure::PromptUnconfirmed(SendPromptState::Unmarked))
            )
    }
}
fn elapsed_ms(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

pub use workflow::{shell_is_idle, step_deadline};

/// Run startup against the exact terminal in the caller's admitted Snapshot and owned Client.
/// Native admission precedes startup effects. Every path drops the Client before returning,
/// so the caller may then finalize its process-wide signal source without a live lane.
/// Failures preserve reservation and delivery facts in the returned Report; input is never replayed.
/// The Client is local, so this machine's observation channel and this environment's own Capsule
/// evidence decide the canonical head start.
pub fn run_on_client(
    request: Request,
    started: Instant,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    client: crate::local_client::LocalClient,
    snapshot: orchbee_workbench_protocol::Snapshot,
    target: Target,
) -> Report {
    workflow::run_admitted(
        &request,
        started,
        deadline,
        wake,
        client,
        snapshot,
        target,
        None,
        workflow::observation_delay(workflow::local_hook_may_report()),
    )
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Progress {
    Observing,
    WaitingInput,
}

/// Open one lane on the supplied origin and run startup within the original clock and deadline.
/// Native admission precedes lane creation. Progress callbacks describe observations only;
/// callers retain signal finalization and surface-generation ownership after this returns.
#[allow(clippy::too_many_arguments)]
pub(crate) fn run_on_origin(
    request: Request,
    started: Instant,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    origin: &crate::local_client::LocalClientOrigin,
    clock: crate::local_client::LocalOperationClock,
    panel: orchbee_workbench_protocol::WorkbenchPanelId,
    progress: &dyn Fn(Progress),
) -> Report {
    workflow::run_on_origin(
        request, started, deadline, wake, origin, clock, panel, progress,
    )
}
/// Has the Session look again for a provider with more than one edition, Qoder CLI, where its last
/// lookup found none, and waits for the answer, from which the Server names the command of a start
/// it delivers. A provider with one edition asks nothing, and a Session that does not answer
/// leaves the start as it is.
pub fn look_up_editions(
    client: &mut crate::local_client::LocalClient,
    snapshot: &orchbee_workbench_protocol::Snapshot,
    provider: orchbee_workbench_protocol::AgentStartSelector,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) {
    if let Ok(step) = step_deadline(deadline) {
        crate::agent_runtime::startup::edition::other(
            client,
            snapshot,
            provider.agent().id(),
            step,
            wake,
        );
    }
}

pub fn command_valid(request: &Request) -> bool {
    command::fits(request.provider.as_str(), &request.args)
}

/// Field-for-field `Report` fixture the application's tests build values from, for a start whose
/// shell took its command.
#[cfg(any(test, feature = "test-support"))]
pub struct ReportFixture {
    pub name: Option<AgentName>,
    pub provider: AgentProviderId,
    pub reservation: Option<ObapRequestId>,
    pub last_observed: Option<AgentLaunchReservation>,
    pub reservation_state: ReservationState,
    pub submission: Option<Submission>,
    pub delivery: DeliveryDisposition,
    pub elapsed_ms: u64,
    pub verdict: Verdict,
}

#[cfg(any(test, feature = "test-support"))]
impl From<ReportFixture> for Report {
    fn from(fixture: ReportFixture) -> Self {
        let ReportFixture {
            name,
            provider,
            reservation,
            last_observed,
            reservation_state,
            submission,
            delivery,
            elapsed_ms,
            verdict,
        } = fixture;
        Self {
            name,
            provider,
            reservation,
            last_observed,
            reservation_state,
            submission,
            delivery,
            shell_refused: false,
            terminal: None,
            run_token: None,
            elapsed_ms,
            verdict,
        }
    }
}
