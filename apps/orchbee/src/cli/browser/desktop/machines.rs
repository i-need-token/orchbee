//! The remote Machines whose pages the window holds: one attachment to the hub that watches their
//! states, and a loopback front of each, the proxy every page of that Machine names. Main names the
//! Machines; the process tells Main each one's front and whether its pages reach the network now.
//! Nothing falls back to this computer: a Machine without its front, or one that is not `online`,
//! leaves its pages no way out, and its pages show its card.

use orchbee_machine_hub_client::{
    AttachFailure, Attached, Attachment, HubClient, Notice, OpenCancel, Opening, PageProxy,
};
use orchbee_machine_protocol::{
    MachineId,
    hub::{Event, MachineState},
};
use orchbee_workbench_client::application::machines::hub_target;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    mem,
    net::SocketAddr,
    sync::{Arc, mpsc},
    thread,
    time::{Duration, Instant},
};

/// The bound on reaching the hub, waiting for one somebody else starts included.
const ATTACH: Duration = Duration::from_secs(10);
/// How long the process waits before it attaches again once an attachment failed or ended, doubled
/// after each failure up to the longest.
const REATTACH: Duration = Duration::from_secs(1);
const LONGEST_REATTACH: Duration = Duration::from_secs(30);
/// How long the process waits before it starts a front that could not start.
const RESTART_FRONT: Duration = Duration::from_secs(1);

/// Watching the hub needs no hold of it: Desktop's bundled Client holds it for Desktop's life, and
/// the Session's Server while it runs, so this process starts no hub and no attempt, keeps no
/// Machine, and never restarts a hub that was asked to stop.
const WATCH: Attachment = Attachment {
    presence: false,
    asks: false,
    watch: true,
    session_server: false,
};

/// Whether a Machine's pages reach the network now, as Main shows them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Reach {
    /// `online`, through its front.
    Online,
    /// The Machine's Orchbee is of a release that carries no pages: the hub says it needs an
    /// update, or its helper refused a page's connection `unsupported`.
    TooOld,
    /// Anything else: not `online`, its state not known yet, no hub, or no front.
    Unreachable,
}

impl Reach {
    const fn name(self) -> &'static str {
        match self {
            Self::Online => "online",
            Self::TooOld => "too-old",
            Self::Unreachable => "unreachable",
        }
    }
}

/// What the hub's state of a Machine means for its pages.
#[derive(Clone, Copy, Eq, PartialEq)]
enum Condition {
    Online,
    NeedsUpdate,
    Away,
}

impl Condition {
    const fn of(state: &MachineState) -> Self {
        match state {
            MachineState::Online => Self::Online,
            MachineState::NeedsUpdate { .. } => Self::NeedsUpdate,
            _ => Self::Away,
        }
    }
}

/// What Main last heard of one Machine.
#[derive(Clone, Copy, Eq, PartialEq)]
struct Told {
    proxy: Option<SocketAddr>,
    reach: Reach,
}

type Opened = Result<(HubClient, Attached), AttachFailure>;

/// The process's attachment to the hub.
enum Hub {
    /// None; the next may begin at `at`.
    Detached {
        at: Instant,
    },
    /// An attachment in progress on a thread of its own, which sends its outcome.
    Attaching(mpsc::Receiver<Opened>),
    Attached(Arc<HubClient>),
}

pub(super) struct Machines {
    /// The remote Machines whose pages the window holds, as Main last named them.
    wanted: BTreeSet<MachineId>,
    hub: Hub,
    /// How long the next attachment waits after this one fails.
    reattach: Duration,
    /// Each listed Machine's condition, as the hub said since the attachment.
    conditions: BTreeMap<MachineId, Condition>,
    /// The front of each wanted Machine while the process is attached.
    fronts: BTreeMap<MachineId, PageProxy>,
    /// When a front that could not start is tried again.
    restart_fronts: Option<Instant>,
    told: BTreeMap<MachineId, Told>,
}

impl Machines {
    pub(super) fn new() -> Self {
        Self {
            wanted: BTreeSet::new(),
            hub: Hub::Detached { at: Instant::now() },
            reattach: REATTACH,
            conditions: BTreeMap::new(),
            fronts: BTreeMap::new(),
            restart_fronts: None,
            told: BTreeMap::new(),
        }
    }

    /// Main's Machines: a front stops once its Machine has no page, and the attachment once no
    /// Machine has one.
    pub(super) fn want(&mut self, machines: Vec<MachineId>) {
        self.wanted = machines.into_iter().collect();
        self.told.retain(|machine, _| self.wanted.contains(machine));
        let (kept, gone) = mem::take(&mut self.fronts)
            .into_iter()
            .partition(|(machine, _)| self.wanted.contains(machine));
        self.fronts = kept;
        let mut client = None;
        if self.wanted.is_empty()
            && let Hub::Attached(attached) =
                mem::replace(&mut self.hub, Hub::Detached { at: Instant::now() })
        {
            client = Some(attached);
            self.conditions.clear();
            self.reattach = REATTACH;
        }
        retire(gone.into_values().collect(), client);
    }

    /// Follows the hub and the fronts, and returns Main's lines for each wanted Machine whose
    /// front or reach changed.
    pub(super) fn poll(&mut self, now: Instant) -> Vec<Value> {
        self.follow_hub(now);
        if let Hub::Attached(client) = &self.hub {
            let client = client.clone();
            self.start_fronts(&client, now);
        }
        let mut lines = Vec::new();
        for machine in &self.wanted {
            let told = self.reach(machine);
            if self.told.get(machine) != Some(&told) {
                self.told.insert(machine.clone(), told);
                lines.push(json!({
                    "version": 1,
                    "kind": "machine",
                    "machine": machine.as_str(),
                    "proxy": told.proxy.map(|proxy| proxy.to_string()),
                    "state": told.reach.name(),
                }));
            }
        }
        lines
    }

    /// When the process should next look, for an attachment or a front that waits.
    pub(super) fn due(&self) -> Option<Instant> {
        if self.wanted.is_empty() {
            return None;
        }
        let attach = match self.hub {
            Hub::Detached { at } => Some(at),
            Hub::Attaching(_) | Hub::Attached(_) => None,
        };
        attach.into_iter().chain(self.restart_fronts).min()
    }

    /// Ends every front and the attachment as the process ends.
    pub(super) fn end(mut self) {
        let fronts = mem::take(&mut self.fronts);
        for front in fronts.into_values() {
            front.stop();
        }
        if let Hub::Attached(client) =
            mem::replace(&mut self.hub, Hub::Detached { at: Instant::now() })
            && let Ok(client) = Arc::try_unwrap(client)
        {
            client.close();
        }
    }

    /// Attaches while a Machine has pages, takes the hub's notices, and detaches once the
    /// attachment ended, until the next attempt.
    fn follow_hub(&mut self, now: Instant) {
        match &self.hub {
            Hub::Detached { at } if !self.wanted.is_empty() && now >= *at => {
                self.hub = attach().map_or(
                    Hub::Detached {
                        at: now + self.reattach,
                    },
                    Hub::Attaching,
                );
            }
            Hub::Attaching(opened) => match opened.try_recv() {
                Ok(Ok((client, _))) if !self.wanted.is_empty() => {
                    self.reattach = REATTACH;
                    self.hub = Hub::Attached(Arc::new(client));
                }
                // No Machine has pages any more.
                Ok(Ok((client, _))) => {
                    retire(Vec::new(), Some(Arc::new(client)));
                    self.hub = Hub::Detached { at: now };
                }
                Ok(Err(_)) | Err(mpsc::TryRecvError::Disconnected) => self.detach(now),
                Err(mpsc::TryRecvError::Empty) => {}
            },
            Hub::Detached { .. } | Hub::Attached(_) => {}
        }
        let Hub::Attached(client) = &self.hub else {
            return;
        };
        let client = client.clone();
        while let Some(notice) = client.next(now) {
            match notice {
                Notice::Event(Event::Catalog(catalog)) => {
                    let listed = catalog.machines();
                    self.conditions
                        .retain(|machine, _| listed.contains(machine));
                }
                Notice::Event(Event::Machine(event)) if !event.draft => {
                    let condition = Condition::of(&event.state);
                    let before = self.conditions.insert(event.machine.clone(), condition);
                    // A Machine back `online` may run another release now: its old front's
                    // `unsupported` no longer tells anything, so a new front starts.
                    if condition == Condition::Online
                        && before != Some(Condition::Online)
                        && self
                            .fronts
                            .get(&event.machine)
                            .is_some_and(PageProxy::unsupported)
                        && let Some(front) = self.fronts.remove(&event.machine)
                    {
                        retire(vec![front], None);
                    }
                }
                Notice::Event(_) => {}
                // Every state is read again from the events that follow.
                Notice::Reattached(_) => self.conditions.clear(),
                Notice::Ended(_) => {
                    self.detach(now);
                    return;
                }
            }
        }
    }

    /// The attachment failed or ended: the fronts go with it, and the next one waits.
    fn detach(&mut self, now: Instant) {
        let client = match mem::replace(
            &mut self.hub,
            Hub::Detached {
                at: now + self.reattach,
            },
        ) {
            Hub::Attached(client) => Some(client),
            Hub::Detached { .. } | Hub::Attaching(_) => None,
        };
        self.reattach = (self.reattach * 2).min(LONGEST_REATTACH);
        self.conditions.clear();
        retire(mem::take(&mut self.fronts).into_values().collect(), client);
    }

    /// Starts the front of each wanted Machine that has none.
    fn start_fronts(&mut self, client: &Arc<HubClient>, now: Instant) {
        if self.restart_fronts.is_some_and(|at| now < at) {
            return;
        }
        self.restart_fronts = None;
        for machine in &self.wanted {
            if self.fronts.contains_key(machine) {
                continue;
            }
            match PageProxy::start(client.clone(), machine.clone()) {
                Ok(front) => {
                    self.fronts.insert(machine.clone(), front);
                }
                Err(_) => {
                    self.restart_fronts = Some(now + RESTART_FRONT);
                    return;
                }
            }
        }
    }

    fn reach(&self, machine: &MachineId) -> Told {
        let attached = match &self.hub {
            Hub::Attached(client) => client.connected(),
            Hub::Detached { .. } | Hub::Attaching(_) => false,
        };
        let front = self.fronts.get(machine);
        let reach = match self.conditions.get(machine) {
            _ if !attached => Reach::Unreachable,
            Some(Condition::NeedsUpdate) => Reach::TooOld,
            Some(Condition::Online) if front.is_some_and(PageProxy::unsupported) => Reach::TooOld,
            Some(Condition::Online) if front.is_some() => Reach::Online,
            Some(Condition::Online | Condition::Away) | None => Reach::Unreachable,
        };
        Told {
            proxy: front.map(PageProxy::address),
            reach,
        }
    }
}

/// Begins an attachment on a thread of its own; `None` when no thread starts.
fn attach() -> Option<mpsc::Receiver<Opened>> {
    let (sender, opened) = mpsc::channel();
    thread::Builder::new()
        .name("desktop-pages-hub".to_owned())
        .spawn(move || {
            let attached = hub_target().and_then(|target| {
                let deadline = Instant::now() + ATTACH;
                let cancel = OpenCancel::default();
                HubClient::open_with(target, WATCH, deadline, Opening::Join, &cancel)
            });
            // A process that no longer waits drops the attachment here, which closes it.
            let _sent = sender.send(attached);
        })
        .ok()?;
    Some(opened)
}

/// Stops `fronts`, then lets go of `client`, on a thread of their own, since each waits for its
/// connections to end; here when no thread starts.
fn retire(fronts: Vec<PageProxy>, client: Option<Arc<HubClient>>) {
    if fronts.is_empty() && client.is_none() {
        return;
    }
    let _started = thread::Builder::new()
        .name("desktop-pages-retire".to_owned())
        .spawn(move || {
            for front in fronts {
                front.stop();
            }
            if let Some(client) = client.and_then(|client| Arc::try_unwrap(client).ok()) {
                client.close();
            }
        });
}
