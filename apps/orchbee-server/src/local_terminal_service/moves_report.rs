//! What the handshake `query` answer reports of the moves of the Worker generation that serves now:
//! how its last move turn left its moves, what that turn waited for, and the product terminals still
//! running on Hosts older than it, each with its Host's version. A replacement generation moves
//! again, so its turns speak for themselves.

use super::LocalTerminalService;
use crate::terminal_coordinator::WorkerPlacement;
use orchbee_capability_node_protocol::{QueriedHost, TerminalId, TerminalMoveToken};
use orchbee_connection_handshake::ProductVersion;
use std::{cmp::Ordering, sync::Mutex, time::Instant};

/// How a Worker generation's last move turn left its moves.
#[derive(Clone, Copy)]
pub(crate) enum MovesEnd {
    /// Every terminal left has been refused at `step` for `reason` for long. Turns go on, further
    /// apart, so one of them may still move it.
    Stopped {
        step: TerminalMoveToken,
        reason: TerminalMoveToken,
    },
    /// The Worker moves no terminal that is left, or answers no more turns.
    Settled,
}

/// The Worker generation whose moves a turn left so, and how.
#[derive(Default)]
pub(super) struct MovesEnded(Mutex<Option<(WorkerPlacement, MovesEnd)>>);

/// The Worker generation whose last move turn waited, and what for.
#[derive(Default)]
pub(super) struct MovesWaiting(Mutex<Option<(WorkerPlacement, TerminalMoveToken)>>);

impl LocalTerminalService {
    /// Records that the last move turn of `worker` left its moves as `end`, or, with `None`, that
    /// they go on.
    pub(crate) fn record_moves_end(&self, worker: WorkerPlacement, end: Option<MovesEnd>) {
        if let Ok(mut ended) = self.moves_ended.0.lock() {
            *ended = end.map(|end| (worker, end));
        }
    }

    /// Records what the last move turn of `worker` waited for, or `None` when it did not wait.
    pub(crate) fn record_moves_waiting(
        &self,
        worker: WorkerPlacement,
        reason: Option<TerminalMoveToken>,
    ) {
        if let Ok(mut waiting) = self.moves_waiting.0.lock() {
            *waiting = reason.map(|reason| (worker, reason));
        }
    }

    /// What the last move turn of the Worker generation that serves now waited for; `None` when it
    /// did not wait, or while no generation serves.
    pub(crate) fn moves_waiting(&self) -> Option<TerminalMoveToken> {
        let serving = WorkerPlacement::of(&self.workers.lock().ok()?.request_handle()?)?;
        let (worker, reason) = (*self.moves_waiting.0.lock().ok()?)?;
        (worker == serving).then_some(reason)
    }

    /// How the last move turn of the Worker generation that serves now left its moves; `None` while
    /// they go on, or while no generation serves.
    pub(crate) fn moves_end(&self) -> Option<MovesEnd> {
        let serving = WorkerPlacement::of(&self.workers.lock().ok()?.request_handle()?)?;
        let (worker, end) = (*self.moves_ended.0.lock().ok()?)?;
        (worker == serving).then_some(end)
    }

    /// The product terminals of the Worker generation that serves now that still run on a Host
    /// older than it, as the Workbench names them, from its Hosts as listed before `deadline`.
    pub(crate) fn left_behind_terminals(
        &self,
        deadline: Instant,
    ) -> Vec<orchbee_workbench_protocol::TerminalId> {
        let hosts = self.connected_hosts(deadline);
        self.left_behind(&hosts, env!("CARGO_PKG_VERSION"))
            .into_iter()
            .filter_map(|(terminal, _)| {
                orchbee_workbench_protocol::TerminalId::parse(&format!(
                    "{:032x}",
                    u128::from_be_bytes(terminal.as_bytes())
                ))
                .ok()
            })
            .collect()
    }

    /// The product terminals of the Worker generation that serves now that run on a Host of
    /// `hosts` older than `version`, the Worker's, each with that Host's version.
    pub(crate) fn left_behind(
        &self,
        hosts: &[QueriedHost],
        version: &str,
    ) -> Vec<(TerminalId, ProductVersion)> {
        let older: Vec<_> = hosts
            .iter()
            .filter(|host| {
                orchbee_local_runtime::compare_product_versions(
                    host.entry.product_version.as_str(),
                    version,
                ) == Ordering::Less
            })
            .collect();
        if older.is_empty() {
            return Vec::new();
        }
        let Some(serving) = self
            .workers
            .lock()
            .ok()
            .and_then(|workers| workers.request_handle())
            .and_then(|handle| WorkerPlacement::of(&handle))
        else {
            return Vec::new();
        };
        let Ok(coordinator) = self.coordinator.lock() else {
            return Vec::new();
        };
        coordinator
            .worker_terminals(serving)
            .into_iter()
            .filter_map(|(terminal, epoch)| {
                let host = older.iter().find(|host| host.epoch == epoch)?;
                Some((terminal, host.entry.product_version.clone()))
            })
            .collect()
    }
}
