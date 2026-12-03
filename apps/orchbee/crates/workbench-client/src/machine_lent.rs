//! The reads behind Settings › Machines' Lent group and `orchbee lent list`, and the group's
//! reclaims: the terminals other computers' Sessions run on this computer. Each read asks every
//! such node's Terminal Host and may take a second, so the page's reads run on a thread of their
//! own, at most every two seconds while it shows, and wake the interface when they end. A node's
//! processor share comes from its last two reads. A reclaim ends one node's processes on a thread
//! of its own as well; once it ends, the node's row goes until a read that started after it lists
//! the node again. A build that runs no remote nodes reads and reclaims nothing.
//! `apps/orchbee/docs/machines.md#lent` owns the rules.

// module-layer: workflow

use crate::machine_settings::Lent;
use crate::ui_wakeup::UiWakeup;
use orchbee_local_runtime::{DataRoot, HostUsage, LentNode, NodeName, lent_nodes, reclaim_node};
use std::{
    io,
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
/// How long a reclaim waits for the node's processes to end.
pub const RECLAIM: Duration = Duration::from_secs(10);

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
    /// The nodes whose reclaim runs.
    reclaiming: Vec<NodeName>,
    /// Each node reclaimed, and when its reclaim ended: a read that started before then may still
    /// list it.
    reclaimed: Vec<(NodeName, Instant)>,
    /// The Session whose reclaim failed last, until the page says so.
    failed: Option<Lent>,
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
                let began = Instant::now();
                let nodes = DataRoot::resolve(|name| std::env::var_os(name))
                    .ok()
                    .and_then(|root| lent_nodes(&root, Instant::now() + READ).ok());
                let ended = Instant::now();
                if let Ok(mut shared) = shared.lock() {
                    shared.reading = false;
                    if let Some(nodes) = nodes {
                        shared.lent = shared.readings.settle(nodes, ended);
                        // This read shows what each reclaim that ended before it left.
                        shared
                            .reclaimed
                            .retain(|(_, reclaimed)| *reclaimed >= began);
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

    /// The nodes the last read found, in the group's order, less each reclaimed since that read
    /// started.
    pub fn lent(&self) -> Vec<Lent> {
        self.shared
            .lock()
            .map(|shared| {
                shared
                    .lent
                    .iter()
                    .filter(|lent| !shared.reclaimed.iter().any(|(node, _)| *node == lent.node))
                    .map(|lent| Lent {
                        reclaiming: shared.reclaiming.contains(&lent.node),
                        ..lent.clone()
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// The person reclaims `node`'s terminals: its processes end on a thread of their own, unless
    /// a reclaim of it runs already; `wakeup` wakes the interface once it ends. A node that no
    /// longer runs here counts as reclaimed.
    pub fn reclaim(&mut self, node: NodeName, wakeup: Option<&UiWakeup>) {
        if !orchbee_machine_hub_client::nodes() {
            return;
        }
        let lent = match self.shared.lock() {
            Ok(mut shared) if !shared.reclaiming.contains(&node) => {
                shared.reclaiming.push(node.clone());
                shared.lent.iter().find(|lent| lent.node == node).cloned()
            }
            _ => return,
        };
        let shared = Arc::clone(&self.shared);
        let wakeup = wakeup.cloned();
        let reclaimed = node.clone();
        let failed = lent.clone();
        let spawned = thread::Builder::new()
            .name("orchbee-lent-reclaim".to_owned())
            .spawn(move || {
                let ended = reclaim(&reclaimed);
                let at = Instant::now();
                if let Ok(mut shared) = shared.lock() {
                    shared.reclaiming.retain(|listed| *listed != reclaimed);
                    match ended {
                        Err(error) if error.kind() != io::ErrorKind::NotFound => {
                            shared.failed = failed;
                        }
                        _ => shared.reclaimed.push((reclaimed, at)),
                    }
                }
                if let Some(wakeup) = wakeup {
                    wakeup.signal();
                }
            });
        if spawned.is_err()
            && let Ok(mut shared) = self.shared.lock()
        {
            shared.reclaiming.retain(|listed| *listed != node);
            shared.failed = lent;
        }
    }

    /// The Session whose reclaim failed last, once.
    pub fn take_failed(&self) -> Option<Lent> {
        self.shared.lock().ok()?.failed.take()
    }
}

/// Reclaims `node`'s terminals for this computer's person, waiting at most [`RECLAIM`] for its
/// processes to end; an error of kind `NotFound` says that no such node runs here.
///
/// # Errors
///
/// Returns an error when the data folder cannot be found, or as
/// [`orchbee_local_runtime::reclaim_node`] does.
pub fn reclaim(node: &NodeName) -> io::Result<()> {
    let root = DataRoot::resolve(|name| std::env::var_os(name))
        .map_err(|_| io::Error::other("the data folder cannot be found"))?;
    reclaim_node(&root, node, Instant::now() + RECLAIM)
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
                reclaiming: false,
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
