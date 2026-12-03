//! A Session stop's end of the Session's terminals on its remote nodes: once this computer's Worker
//! exited, each node whose Worker serves disposes them as that Worker did, all nodes side by side.
//! A node that does not serve, or whose disposal does not end them, keeps them running, and the
//! stop never fails for it: the binding record keeps them as stops for the Session's next start.

use crate::{
    worker_obcn_carrier::{WorkerOperationRequest, WorkerOperationResult, WorkerRequestHandle},
    worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::{
    OperationId, ShutdownBudget, ShutdownTerminals, WorkerGeneration, WorkerId,
    WorkerShutdownOutcome, WorkerShutdownRequest,
};
use orchbee_local_runtime::{LogLevel, LogValue, log_event};
use std::{
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

/// The most of a stop attempt a node's Worker may spend disposing its terminals and stopping its
/// Host.
const NODE_STOP_BUDGET: Duration = Duration::from_secs(15);

/// What the nodes' disposal did.
#[derive(Default)]
pub(super) struct Disposal {
    /// The terminals they disposed.
    pub(super) disposed: u32,
    /// The Worker id of each node whose Worker answered that its Host stopped, or that it had none.
    pub(super) ended: Vec<WorkerId>,
}

/// Has the Worker of each node that serves dispose its terminals and stop its Host, under the stop
/// `operation` and within `deadline`.
pub(super) fn dispose(
    registry: &Mutex<WorkerRegistry>,
    operation: [u8; 16],
    deadline: Instant,
) -> Disposal {
    let handles = registry
        .lock()
        .map(|registry| registry.node_handles())
        .unwrap_or_default();
    if handles.is_empty() {
        return Disposal::default();
    }
    let budget = deadline
        .saturating_duration_since(Instant::now())
        .min(NODE_STOP_BUDGET);
    thread::scope(|scope| {
        let disposing: Vec<_> = handles
            .iter()
            .map(|handle| scope.spawn(move || (handle, dispose_one(handle, operation, budget))))
            .collect();
        let mut disposal = Disposal::default();
        for one in disposing {
            let Ok((handle, (disposed, ended))) = one.join() else {
                continue;
            };
            disposal.disposed += disposed;
            if ended && let Ok(worker) = WorkerId::from_bytes(handle.worker_id().as_bytes()) {
                disposal.ended.push(worker);
            }
        }
        disposal
    })
}

/// Has the serving Worker of one node, `handle`, dispose its terminals and stop its Host under
/// `operation`, as a Session stop has each node's; whether it answered that its Host stopped or
/// that it had none.
pub(in crate::local_worker_service::managed) fn dispose_node(
    handle: &WorkerRequestHandle,
    operation: [u8; 16],
) -> bool {
    dispose_one(handle, operation, NODE_STOP_BUDGET).1
}

/// The terminals one node's Worker disposed, and whether it answered that its Host stopped.
fn dispose_one(handle: &WorkerRequestHandle, operation: [u8; 16], budget: Duration) -> (u32, bool) {
    let request = || {
        Some(WorkerShutdownRequest {
            operation_id: OperationId::from_bytes(operation).ok()?,
            worker_id: WorkerId::from_bytes(handle.worker_id().as_bytes()).ok()?,
            worker_generation: WorkerGeneration::new(handle.generation()),
            budget: ShutdownBudget::new(u32::try_from(budget.as_millis()).ok()?).ok()?,
            terminals: ShutdownTerminals::Dispose,
        })
    };
    let answer = request().map(|request| handle.request(WorkerOperationRequest::Shutdown(request)));
    let (outcome, disposed) = match answer {
        Some(Ok(WorkerOperationResult::Shutdown(result))) => match result.outcome {
            WorkerShutdownOutcome::NoHost => ("stopped", 0),
            WorkerShutdownOutcome::Stopped {
                disposed_terminals, ..
            } => ("stopped", disposed_terminals),
            WorkerShutdownOutcome::Incomplete {
                disposed_terminals, ..
            } => ("incomplete", disposed_terminals),
            WorkerShutdownOutcome::Refused(_) => ("refused", 0),
            // Only a Keep shutdown is released, and this request disposes.
            WorkerShutdownOutcome::Released { .. } => ("protocol", 0),
        },
        Some(Ok(_)) => ("protocol", 0),
        Some(Err(_)) | None => ("unavailable", 0),
    };
    let level = if outcome == "stopped" {
        LogLevel::Info
    } else {
        LogLevel::Warning
    };
    log_event(
        level,
        "remote-node-stop",
        &[("outcome", LogValue::Token(outcome))],
    );
    (disposed, outcome == "stopped")
}
