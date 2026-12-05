//! Removing a saved machine: before Settings › Machines removes its record,
//! the Session releases the machine, ending its terminals there while the machine's node serves
//! them, and reaches the machine no more. This owner keeps the one release under way until its
//! reply or deadline, then hands the removal on with how the release ended. The Server owns the
//! change, which its next snapshot and terminal runtime show.

use super::WorkbenchClientUi;
use crate::{
    local_client::LocalOperationClock,
    machine_settings::{Facts, Release, Request as MachineRequest, SessionTerminals},
    workbench_port::{PendingReply, WorkbenchPort},
};
use orchbee_connection_handshake::MACHINE_RELEASE;
use orchbee_workbench_protocol::{
    MachineReleaseOutcome, ProtocolVersion, Snapshot, TerminalRuntimeMachine, TerminalRuntimeStop,
    WorkbenchMachineId, WorkbenchMachineReleaseRequest, WorkbenchPlacement, WorkbenchRequest,
    WorkbenchResponse,
};
use std::rc::Rc;
use std::time::{Duration, Instant};

/// The Server spends up to fifteen seconds ending the terminals; the rest admits and carries.
const REPLY: Duration = Duration::from_secs(25);

#[derive(Default)]
pub(super) struct MachineRelease {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The release under way, while it waits for its reply.
    flight: Option<Flight>,
}

struct Flight {
    /// The saved machine the person removes.
    machine: String,
    sent: WorkbenchMachineReleaseRequest,
    request: Box<dyn PendingReply>,
    deadline: Instant,
}

/// Why a removal does not wait for a release.
enum Unsent {
    /// The Session cannot release a machine, as an earlier release's cannot: the record goes, and
    /// its terminals there keep running, as removing a record always left them.
    Unserved,
    /// The request did not go out, so the record stays.
    Failed,
}

impl MachineRelease {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    /// When the release under way gives up without a reply: its deadline.
    pub(super) fn wake(&self) -> Option<Instant> {
        self.flight.as_ref().map(|flight| flight.deadline)
    }

    /// Asks the Session to release `machine`.
    fn start(&mut self, machine: &str, clock: &LocalOperationClock) -> Result<(), Unsent> {
        // Without a connection the Session cannot be asked at all.
        let origin = self.origin.as_ref().ok_or(Unsent::Failed)?;
        let capabilities = origin.session_capabilities().ok_or(Unsent::Failed)?;
        if !capabilities.contains(MACHINE_RELEASE) {
            return Err(Unsent::Unserved);
        }
        let sent = WorkbenchMachineReleaseRequest {
            protocol_version: ProtocolVersion,
            request_id: crate::machine_observation::request_id().map_err(|()| Unsent::Failed)?,
            machine: WorkbenchMachineId::parse(machine).map_err(|_| Unsent::Failed)?,
        };
        let deadline = clock.now() + REPLY;
        let request = origin
            .request(
                &WorkbenchRequest::MachineRelease(sent.clone()),
                deadline,
                clock.clone(),
            )
            .map_err(|_| Unsent::Failed)?;
        self.flight = Some(Flight {
            machine: machine.to_owned(),
            sent,
            request,
            deadline,
        });
        Ok(())
    }

    /// The removal whose release ended, with how it ended; `None` while none ended. A release the
    /// Session refused, or that ended without its reply, keeps the record.
    fn settle(&mut self) -> Option<MachineRequest> {
        let flight = self.flight.as_ref()?;
        let release = match flight.request.poll()? {
            Ok(WorkbenchResponse::MachineRelease(result)) if result.answers(&flight.sent) => {
                match result.outcome {
                    MachineReleaseOutcome::Released { ended, .. } => Release::Released { ended },
                    MachineReleaseOutcome::Unavailable {} => Release::Unasked,
                    MachineReleaseOutcome::Denied {} => Release::Failed,
                }
            }
            _ => Release::Failed,
        };
        let flight = self.flight.take()?;
        Some(MachineRequest::Remove {
            machine: flight.machine,
            release,
        })
    }
}

impl WorkbenchClientUi {
    /// The next request of Settings › Machines for its exchange. A removal waits for the Session's
    /// release of its machine where the Session can release one, and goes on once it ended.
    pub(in crate::workbench_client) fn take_machine_settings_request(
        &mut self,
    ) -> Option<MachineRequest> {
        if let Some(removal) = self.machine_release.settle() {
            self.settings.editor.observe_machine_release(None);
            return Some(removal);
        }
        match self.settings.editor.take_machine_request()? {
            MachineRequest::Remove {
                machine,
                release: Release::Unasked,
            } => self.release_then_remove(machine),
            request => Some(request),
        }
    }

    /// Hands Settings › Machines the facts its exchange read, with this Session's terminals on
    /// each machine.
    pub(in crate::workbench_client) fn observe_machine_settings(
        &mut self,
        mut facts: Facts,
    ) -> bool {
        if let Some(state) = self.state.as_ref() {
            let snapshot = state.cache().canonical_snapshot();
            for machine in &mut facts.machines {
                machine.session_terminals = Some(session_terminals(
                    snapshot,
                    &machine.id,
                    &self.terminal_machines,
                    &self.terminal_stops,
                ));
            }
        }
        self.settings.editor.observe_machines(facts)
    }

    fn release_then_remove(&mut self, machine: String) -> Option<MachineRequest> {
        // One removal at a time: the page offers Remove only while none runs.
        if self.machine_release.flight.is_some() {
            return None;
        }
        let release = match self.machine_release.start(&machine, &self.clock) {
            Ok(()) => {
                self.settings.editor.observe_machine_release(Some(machine));
                return None;
            }
            Err(Unsent::Unserved) => Release::Unasked,
            Err(Unsent::Failed) => Release::Failed,
        };
        Some(MachineRequest::Remove { machine, release })
    }
}

/// This Session's terminals on the saved machine `machine` in `snapshot`: each bound Presentation
/// whose terminal runs there, by its own machine or else its Workspace's, less those whose terminal
/// never started and those a machine stopped for good. They are reachable unless the terminal
/// runtime names the machine, whose node then serves none of them.
fn session_terminals(
    snapshot: &Snapshot,
    machine: &str,
    unserved: &[TerminalRuntimeMachine],
    stops: &[TerminalRuntimeStop],
) -> SessionTerminals {
    let count = snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| {
            let workspace = snapshot
                .navigation
                .context_placement(&context.terminal_context_id);
            super::presentation_facts::context_presentations(context)
                .into_iter()
                .filter(move |presentation| {
                    matches!(
                        presentation.placement(&workspace),
                        WorkbenchPlacement::Machine(placed) if placed.as_str() == machine
                    )
                })
        })
        .filter(|presentation| {
            presentation.binding.is_some()
                && presentation.launch_failure.is_none()
                && !stops
                    .iter()
                    .any(|stop| stop.presentation_id == presentation.presentation_id)
        })
        .count();
    SessionTerminals {
        count,
        reachable: !unserved
            .iter()
            .any(|named| named.machine.as_str() == machine),
    }
}
