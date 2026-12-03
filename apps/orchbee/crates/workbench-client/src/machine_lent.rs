//! The reads behind Settings › Machines' Lent group and `orchbee lent list`: the terminals other
//! computers' Sessions run on this computer. Each read asks every such node's Terminal Host and may
//! take a second, so the page's reads run on a thread of their own, at most every two seconds while
//! it shows, and wake the interface when they end. A node's processor share comes from its last two
//! reads. A build that runs no remote nodes reads nothing. `apps/orchbee/docs/machines.md#lent`
//! owns the rules.

// module-layer: workflow

use crate::machine_settings::Lent;
use crate::ui_wakeup::UiWakeup;
use orchbee_local_runtime::{DataRoot, HostUsage, LentNode, NodeName, lent_nodes};
use std::{
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

/// How often the group is read while the page shows.
const EVERY: Duration = Duration::from_secs(2);
/// How long one read may take.
const READ: Duration = Duration::from_secs(3);
/// The oldest read a processor share is taken from: one from before the page last showed would
/// average over the time it did not.
const FRESH: Duration = Duration::from_secs(10);

/// The Lent group's last read and the read under way.
#[derive(Debug, Default)]
pub struct Watch {
    shared: Arc<Mutex<Shared>>,
    /// When the last read started.
    started: Option<Instant>,
}

#[derive(Debug, Default)]
struct Shared {
    lent: Vec<Lent>,
    readings: Readings,
    reading: bool,
}

/// Reads of the nodes one after another, each one's processor shares taken from the read before.
#[derive(Debug, Default)]
pub struct Readings {
    /// Each node's usage at the last read, and when that read ended.
    previous: Vec<(NodeName, HostUsage, Instant)>,
}

impl Watch {
    /// Settings › Machines shows: starts a read when none runs and the last one started at least
    /// two seconds ago; `wakeup` wakes the interface once it ends.
    pub fn sample(&mut self, now: Instant, wakeup: Option<&UiWakeup>) {
        if !orchbee_machine_hub_client::nodes()
            || self.started.is_some_and(|started| now < started + EVERY)
        {
            return;
        }
        match self.shared.lock() {
            Ok(mut shared) if !shared.reading => shared.reading = true,
            _ => return,
        }
        self.started = Some(now);
        let shared = Arc::clone(&self.shared);
        let wakeup = wakeup.cloned();
        let spawned = thread::Builder::new()
            .name("orchbee-lent-read".to_owned())
            .spawn(move || {
                let nodes = DataRoot::resolve(|name| std::env::var_os(name))
                    .ok()
                    .and_then(|root| lent_nodes(&root, Instant::now() + READ).ok());
                let ended = Instant::now();
                if let Ok(mut shared) = shared.lock() {
                    shared.reading = false;
                    if let Some(nodes) = nodes {
                        shared.lent = shared.readings.settle(nodes, ended);
                    }
                }
                if let Some(wakeup) = wakeup {
                    wakeup.signal();
                }
            });
        if spawned.is_err()
            && let Ok(mut shared) = self.shared.lock()
        {
            shared.reading = false;
        }
    }

    /// The nodes the last read found, in the group's order.
    pub fn lent(&self) -> Vec<Lent> {
        self.shared
            .lock()
            .map(|shared| shared.lent.clone())
            .unwrap_or_default()
    }
}

impl Readings {
    /// Takes the read that ended at `ended`: its nodes in the Lent group's order, each with the
    /// processor share it used since the read before, when that one is no older than 10 seconds.
    pub fn settle(&mut self, nodes: Vec<LentNode>, ended: Instant) -> Vec<Lent> {
        let processors = orchbee_local_runtime::host_capacity::logical_processors();
        let mut lent: Vec<Lent> = nodes
            .iter()
            .map(|node| Lent {
                node: node.name.clone(),
                computer: node.borrower.computer.clone(),
                label: node.borrower.label.clone(),
                terminals: node.terminals,
                processor: node.usage.zip(processors).and_then(|(usage, processors)| {
                    let (_, earlier, at) =
                        self.previous.iter().find(|(name, ..)| *name == node.name)?;
                    let elapsed = ended
                        .checked_duration_since(*at)
                        .filter(|elapsed| *elapsed <= FRESH)?;
                    usage.processor_percent_since(*earlier, elapsed, processors)
                }),
                memory: node.usage.map(|usage| usage.memory_bytes),
            })
            .collect();
        lent.sort_by(Lent::order);
        self.previous = nodes
            .into_iter()
            .filter_map(|node| Some((node.name, node.usage?, ended)))
            .collect();
        lent
    }
}
