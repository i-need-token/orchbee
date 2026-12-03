//! The TUI's hold on the machine hub, the hub's state of each saved machine, and, where a saved
//! machine still joins that computer's own Session, one read-only observer per Machine the hub
//! reads `online`. The UI alone owns selection.

// module-layer: workflow

mod credentials;
mod hub;
mod policy;
pub use crate::machine_overview::{
    Blocked, Context, HubStatus, LoginState, Observation, Overview, display_label,
};
#[cfg(test)]
mod tests;
mod worker;
use crate::local_client::cancellation::Cancellation;
use crate::local_client::{LocalClient, LocalClientOrigin, LocalOperationClock};
use crate::machine_add::{Adding, Proposal, Stage};
use crate::machine_login::Notice as LoginNotice;
use crate::machine_login::{Act, Effect, Ending, Logins, Offered, Presented, Token};
use crate::machine_refusal::Refusal;
use crate::machine_status::{Explanation, Facts, Line};
use crate::machines::{Connection as MachineConnection, Profile, ProfileId};
use crate::ui_wakeup::UiWakeup;
use credentials::Credentials;
pub(crate) use credentials::Forgotten;
use hub::{Ask, Holder, Reach, Settled, View};
use orchbee_machine_protocol::{
    Id,
    capacity::Capacity,
    hub::{ConnectFailure, MachineState, MachineStateName, NeedsLoginCause, StopSessionOutcome},
};
#[cfg(any(test, feature = "test-support"))]
use orchbee_workbench_protocol::{SessionId, WorkbenchRevision};
use policy::{Phase, Policy};
use std::{
    io,
    time::{Duration, Instant},
};
use worker::{Event, Update, Worker};

#[derive(Clone)]
pub struct Connection {
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
}
impl Connection {
    /// Uses the carrier's shared application-progress deadline, including pending probe expiry.
    pub(crate) fn is_current(&self, now: Instant) -> bool {
        self.origin.is_current(now)
    }
    /// Distinguishes replacement carriers even when a saved profile's logical choice is unchanged.
    pub(crate) fn same_owner(&self, other: &Self) -> bool {
        self.origin.shares_connection(&other.origin)
    }
    pub(crate) fn watch_changes(
        &self,
    ) -> io::Result<crate::local_client::subscription::ChangeSubscription> {
        self.origin.watch_changes()
    }
    pub fn from_origin(origin: LocalClientOrigin, clock: LocalOperationClock) -> Self {
        Self { origin, clock }
    }
    pub(crate) const fn origin(&self) -> &LocalClientOrigin {
        &self.origin
    }
    pub(crate) fn clock(&self) -> LocalOperationClock {
        self.clock.clone()
    }
    pub fn reconnect(
        &self,
        deadline: Instant,
        cancel: Cancellation<'_>,
    ) -> io::Result<LocalClient> {
        self.origin
            .lane_before_cancellable(deadline, self.clock.clone(), cancel.wake())
            .map_err(crate::machine_carrier::admission_error)
    }
}
struct Ready {
    overview: Overview,
    connection: Connection,
}
struct Entry {
    profile: Profile,
    generation: u64,
    policy: Policy,
    worker: Option<Worker>,
    ready: Option<Ready>,
    /// The refusal of the latest failed attempt; a new attempt or a healthy carrier clears it.
    refusal: Option<Refusal>,
    retiring: bool,
}
impl Entry {
    fn accept(&mut self, update: Update) {
        if update.generation != self.generation {
            return;
        }
        match update.event {
            Event::Healthy {
                ready,
                online_since,
            } => {
                self.policy.healthy(online_since);
                self.ready = Some(ready);
                self.refusal = None;
            }
            Event::Failed {
                permanent,
                refusal,
                at,
            } => {
                self.ready = None;
                self.refusal = refusal;
                self.policy.fail(permanent, at);
                self.retiring = true;
            }
            Event::Reset => {
                self.ready = None;
                self.refusal = None;
                self.policy.recovering();
            }
        }
    }
    /// Ends the observer and starts the policy over, as the hub leaving `online` does.
    fn withdraw(&mut self, retired: &mut Vec<Worker>, now: Instant) {
        self.ready = None;
        self.retiring = false;
        self.policy = Policy::new(now);
        if let Some(worker) = self.worker.take() {
            worker.cancel();
            retired.push(worker);
        }
    }
}
/// The state word a refusal shows: the side that must change.
const fn refused(refusal: Refusal) -> MachineStateName {
    match refusal {
        Refusal::OtherEnvironment => MachineStateName::Incompatible,
        Refusal::ClientTooOld => MachineStateName::LocalNeedsUpdate,
        Refusal::SessionTooOld | Refusal::DevelopmentBuildMismatch => MachineStateName::NeedsUpdate,
    }
}
/// The `ssh` target of the Machine the catalog names `machine`, or of the add in progress.
fn ssh_target(entries: &[Entry], adding: Option<&Proposal>, machine: &str) -> Option<String> {
    entries
        .iter()
        .map(|entry| (&entry.profile.id, &entry.profile.draft))
        .chain(adding.map(|proposal| (&proposal.id, &proposal.draft)))
        .find(|(id, _)| id.as_str() == machine)
        .and_then(|(_, draft)| match &draft.connection {
            MachineConnection::Ssh { target } => Some(target.clone()),
            MachineConnection::Unsupported(_) => None,
        })
}

/// How a stop of a remote Session asked from this interface ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionStop {
    /// The Session stopped, or was not running.
    Stopped,
    /// The Machine was not `online`, so nothing was asked of its Session.
    NotOnline,
    /// The stop failed, or no answer said how it ended.
    Failed,
}
pub fn same_endpoint(a: &Profile, b: &Profile) -> bool {
    a.id == b.id && a.draft.connection == b.draft.connection && a.draft.session == b.draft.session
}
/// A discovery made with `Default` never holds a hub: tests drive its view directly.
#[derive(Default)]
pub struct Discovery {
    entries: Vec<Entry>,
    retired: Vec<Worker>,
    generation: u64,
    /// Present when this discovery may hold the hub.
    wakeup: Option<UiWakeup>,
    holds: bool,
    holder: Option<Holder>,
    /// The holder's view as the last tick copied it.
    hub: View,
    seen: u64,
    /// The login episode this TUI claimed for the person's selection.
    logins: Logins,
    /// The credential store remembered answers are written to and forgotten from.
    credentials: Credentials,
    /// The machine being added, checked as the hub's draft until it is saved or given up.
    adding: Option<Proposal>,
    /// When Settings › Machines last asked what the machines have free.
    sampled: Option<Instant>,
    /// The hub offers this client no command login: Desktop without a window.
    quiet: bool,
}
impl Discovery {
    /// A discovery that holds the hub once the catalog holds a Machine it can observe, and wakes
    /// `wakeup` when the hub reports a change.
    pub fn new(wakeup: UiWakeup) -> Self {
        Self {
            entries: Vec::new(),
            retired: Vec::new(),
            generation: 0,
            wakeup: Some(wakeup),
            holds: true,
            holder: None,
            hub: View::default(),
            seen: 0,
            logins: Logins::default(),
            credentials: Credentials::new(),
            adding: None,
            sampled: None,
            quiet: false,
        }
    }
    /// Reconciles the enabled profiles of the catalog of `revision`; `None` for an unreadable
    /// catalog, which suspends every observer.
    pub fn reconcile(&mut self, profiles: &[Profile], revision: Option<u64>, now: Instant) {
        let mut old = std::mem::take(&mut self.entries);
        // A connection kind this build does not know is never contacted.
        for profile in profiles
            .iter()
            .filter(|p| p.enabled && p.draft.connection.supported())
        {
            if let Some(index) = old.iter().position(|e| same_endpoint(&e.profile, profile)) {
                let mut entry = old.remove(index);
                entry.profile = profile.clone();
                self.entries.push(entry);
            } else if let Some(generation) = self.generation.checked_add(1) {
                self.generation = generation;
                self.entries.push(Entry {
                    profile: profile.clone(),
                    generation,
                    policy: Policy::new(now),
                    worker: None,
                    ready: None,
                    refusal: None,
                    retiring: false,
                });
            }
        }
        for mut entry in old {
            entry.ready = None;
            if let Some(worker) = entry.worker.take() {
                worker.cancel();
                self.retired.push(worker);
            }
        }
        // The first observable Machine starts the one holder, kept until the TUI exits.
        if !self.entries.is_empty() {
            self.hold();
        }
        if let Some(holder) = &self.holder {
            holder.want(revision);
        }
    }
    /// Starts the one holder unless it runs, or this discovery never holds a hub.
    fn hold(&mut self) {
        if self.holds && self.holder.is_none() {
            match Holder::start(self.wakeup.clone(), !self.quiet) {
                Ok(holder) => self.holder = Some(holder),
                Err(_) => self.hub.reach = Reach::Unavailable,
            }
        }
    }
    pub fn tick(&mut self, now: Instant) {
        if let Some((seen, view)) = self.holder.as_ref().and_then(|h| h.read(self.seen)) {
            self.seen = seen;
            self.adopt(view, now);
        }
        let notices = self.holder.as_ref().map(Holder::take_logins);
        for notice in notices.into_iter().flatten() {
            // The store and `ssh` are asked once, off this thread, when the first question that
            // may be remembered arrives; the box shows once they answered.
            if let LoginNotice::Question(question) = &notice
                && crate::machine_credentials::SecretKind::of(&question.kind).is_some()
            {
                self.remembering();
            }
            let (entries, adding) = (&self.entries, self.adding.as_ref());
            let effects = self
                .logins
                .notice(notice, |machine| ssh_target(entries, adding, machine));
            self.carry(effects);
        }
        // An offer that arrived before the catalog named its Machine shows once it does.
        let (entries, adding) = (&self.entries, self.adding.as_ref());
        self.logins
            .resolve(|machine| ssh_target(entries, adding, machine));
        // The probe answered after the question arrived: the box shows now.
        if self.credentials.probing() {
            self.remembering();
        }
        self.retired.retain(|w| !w.finished());
        for entry in &mut self.entries {
            if let Some(update) = entry.worker.as_ref().and_then(Worker::take) {
                entry.accept(update);
            }
            if entry.worker.as_ref().is_some_and(Worker::finished) {
                // A worker may publish between the first drain and the completion check.
                let worker = entry.worker.take().expect("finished observer");
                if let Some(update) = worker.take() {
                    entry.accept(update);
                }
                if matches!(
                    entry.policy.phase,
                    Phase::Connecting | Phase::Online | Phase::Reconnecting
                ) && !worker.cancelled()
                {
                    entry.ready = None;
                    entry.policy.fail(false, now);
                }
                entry.retiring = false;
            }
        }
        // Where remote nodes run, no machine's own Session is observed.
        if !orchbee_machine_hub_client::joins_remote_sessions() {
            return;
        }
        let link = self.holder.as_ref().map(|h| h.link(self.hub.epoch));
        self.start_due(now, |profile, generation| match &link {
            Some(link) => Worker::start(link.clone(), profile, generation),
            None => Err(io::ErrorKind::NotConnected.into()),
        });
    }
    /// Takes the holder's latest view: an observer ends when the hub stops reading its Machine
    /// `online`, and a Machine the hub reads `online` anew starts without its last refusal.
    fn adopt(&mut self, view: View, now: Instant) {
        let renewed = view.epoch != self.hub.epoch;
        for entry in &mut self.entries {
            let was = self.hub.state(&entry.profile.id) == Some(MachineStateName::Online);
            let is = view.state(&entry.profile.id) == Some(MachineStateName::Online);
            if was && (!is || renewed) {
                entry.withdraw(&mut self.retired, now);
            }
            if is && (!was || renewed) {
                entry.refusal = None;
                entry.policy = Policy::new(now);
            }
        }
        self.hub = view;
    }
    /// The manager acknowledges after both collectors have retired cached source/watch owners.
    /// Until then a failed worker keeps its last carrier guard on the background thread.
    pub fn finish_retirement(&mut self) {
        for entry in &self.entries {
            if entry.retiring
                && let Some(worker) = &entry.worker
            {
                worker.cancel();
            }
        }
    }
    /// Starts an observer for each Machine the hub reads `online` whose policy is due.
    fn start_due(
        &mut self,
        now: Instant,
        mut start: impl FnMut(Profile, u64) -> io::Result<Worker>,
    ) {
        for entry in &mut self.entries {
            if entry.worker.is_none()
                && self.hub.state(&entry.profile.id) == Some(MachineStateName::Online)
                && entry.policy.due(now)
            {
                entry.policy.begin();
                entry.refusal = None;
                match start(entry.profile.clone(), entry.generation) {
                    Ok(worker) => entry.worker = Some(worker),
                    Err(_) => entry.policy.fail(false, now),
                }
            }
        }
    }
    /// Why no state of the hub's holds now, while the holder has no live attachment.
    fn hub_status(&self) -> Option<HubStatus> {
        match &self.hub.reach {
            Reach::Attached => None,
            Reach::Attaching => Some(HubStatus::Unknown),
            // A closing hub was asked to stop, or expired: it reads stopped while it goes.
            Reach::Closing | Reach::Stopped => Some(HubStatus::Stopped),
            Reach::Unavailable => Some(HubStatus::Unavailable),
            Reach::Blocked(blocked) => Some(HubStatus::Blocked(blocked.clone())),
        }
    }
    fn observation(&self, entry: &Entry, now: Instant) -> Observation {
        if let Some(status) = self.hub_status() {
            return Observation::Hub(status);
        }
        // A Machine this TUI just saved reads its draft's state until the hub rereads the catalog.
        let Some(state) = self.hub.facts(&entry.profile.id).map(MachineState::name) else {
            return Observation::Hub(HubStatus::Unknown);
        };
        if state != MachineStateName::Online {
            let target = entry.profile.draft.ssh_target().unwrap_or_default();
            return self
                .hub
                .facts(&entry.profile.id)
                .map_or(Observation::State(state), |facts| {
                    Observation::reported(facts, &crate::machines::known_hosts_name(target))
                });
        }
        if let Some(refusal) = entry.refusal {
            return Observation::State(refused(refusal));
        }
        entry
            .ready
            .as_ref()
            .filter(|r| r.connection.is_current(now))
            .map_or(Observation::State(state), |r| {
                Observation::Online(r.overview.clone())
            })
    }
    /// One observation per Machine: the hub's current state, or why none holds now.
    pub fn observations(&self, now: Instant) -> Vec<(ProfileId, Observation)> {
        self.entries
            .iter()
            .map(|e| (e.profile.id.clone(), self.observation(e, now)))
            .collect()
    }
    /// The facts the hub last reported with `machine`'s state.
    fn facts(&self, machine: &ProfileId) -> Facts {
        let reported = self.hub.reported.get(machine.as_str());
        Facts {
            state: self.hub.facts(machine).cloned(),
            last_attempt: reported.and_then(|reported| reported.last_attempt),
            remote: reported.and_then(|reported| reported.remote.clone()),
            offer: reported.and_then(|reported| reported.offer.clone()),
            install: self
                .hub
                .installs
                .get(machine.as_str())
                .cloned()
                .unwrap_or_default(),
        }
    }
    /// One explanation per Machine: why it reads its word, and the action that helps.
    pub fn explanations(&self, now: Instant) -> Vec<(ProfileId, Explanation)> {
        self.entries
            .iter()
            .map(|entry| {
                let observation = self.observation(entry, now);
                let host = entry.profile.draft.ssh_target().unwrap_or_default();
                let facts = self.facts(&entry.profile.id);
                (
                    entry.profile.id.clone(),
                    Explanation::of(&observation, &facts, host),
                )
            })
            .collect()
    }
    /// Starts adding `proposal`: the hub connects it as this TUI's draft, starting a hub when none
    /// is held yet, and its login asks this TUI; with `install` the person consented to installing
    /// this computer's Orchbee there. An add in progress is given up first, except that a consent
    /// goes on with the draft of the same address, whose check found what to install, so the hub
    /// copies at once instead of logging in again to find that out.
    pub fn add(&mut self, mut proposal: Proposal, install: bool) {
        let continued = self.adding.take_if(|adding| {
            install
                && adding.draft.ssh_target() == proposal.draft.ssh_target()
                && adding.draft.session == proposal.draft.session
        });
        match continued {
            Some(adding) => {
                proposal.id = adding.id;
                self.hub.added = None;
            }
            None => self.discard_add(),
        }
        self.hold();
        if let (Some(holder), Some(draft)) = (&self.holder, proposal.hub_draft()) {
            holder.add(&proposal.id, draft, install);
        }
        self.adding = Some(proposal);
    }
    /// How the add in progress stands; `None` when nothing is being added.
    pub fn adding(&self) -> Option<Adding> {
        let proposal = self.adding.as_ref()?;
        // The draft's word and explanation as the hub last reported it.
        let read = || {
            let facts = self.facts(&proposal.id);
            let host = proposal.draft.ssh_target().unwrap_or_default();
            let observation = facts.state.as_ref().map(|state| {
                Observation::reported(state, &crate::machines::known_hosts_name(host))
            });
            let mut explanation = observation
                .as_ref()
                .map(|observation| Explanation::of(observation, &facts, host))
                .unwrap_or_default();
            // An add that finds this computer older ends; the person updates and adds again.
            for line in &mut explanation.lines {
                if *line == Line::UpdateLocal {
                    *line = Line::UpdateLocalFirst;
                }
            }
            (observation.as_ref().map(Observation::key), explanation)
        };
        let failed = |stage: Option<MachineStateName>, failure: Option<ConnectFailure>| {
            let (word, explanation) = read();
            let stage = failure.and_then(|failure| Stage::failed(failure, stage));
            Adding::Failed {
                stage,
                word,
                explanation,
            }
        };
        if self.holder.is_none() {
            return Some(failed(None, None));
        }
        let settled = self
            .hub
            .added
            .as_ref()
            .filter(|(machine, _, _)| machine == proposal.id.as_str())
            .map(|(_, _, settled)| *settled);
        Some(match settled {
            Some(Settled::Online) => Adding::Passed,
            Some(Settled::Failed(failure, state)) => failed(state, failure),
            Some(Settled::Pending) | None
                if matches!(
                    self.hub.facts(&proposal.id),
                    Some(MachineState::Installing { .. })
                ) =>
            {
                Adding::Installing(read().1)
            }
            // The holder has not copied the add's start yet, or no state was reported yet.
            Some(Settled::Pending) | None => Adding::Checking(
                self.hub
                    .facts(&proposal.id)
                    .map_or(Stage::Ssh, Stage::running),
            ),
        })
    }
    /// The machine being added, while it is.
    pub const fn proposal(&self) -> Option<&Proposal> {
        self.adding.as_ref()
    }
    /// Gives up the add in progress: its draft, link, login and remembered answers go.
    pub fn discard_add(&mut self) {
        if let Some(proposal) = self.adding.take() {
            let effects = self.logins.abandon(proposal.id.as_str());
            self.carry(effects);
            if let Some(holder) = &self.holder {
                holder.discard(&proposal.id);
            }
            self.hub.drafts.remove(proposal.id.as_str());
            self.hub.added = None;
        }
    }
    /// The add in progress was saved in the catalog of `revision`: the hub keeps its link once it
    /// rereads the catalog, which the next reconcile asks for.
    pub fn add_saved(&mut self, revision: u64) {
        if self.adding.take().is_some()
            && let Some(holder) = &self.holder
        {
            holder.settle_add(revision);
        }
    }
    /// What a thread working for the interface wakes as it ends; `None` for a discovery that never
    /// holds a hub.
    pub(crate) const fn wakeup(&self) -> Option<&UiWakeup> {
        self.wakeup.as_ref()
    }
    /// Ends `machine`'s link and login, without a confirmation; its record stays.
    pub fn disconnect(&mut self, machine: &ProfileId) {
        let effects = self.logins.abandon(machine.as_str());
        self.carry(effects);
        if let Some(holder) = &self.holder {
            holder.disconnect(machine);
        }
    }
    /// Settings › Machines shows: asks, at most once a second, what this computer and every
    /// `online` Machine have free, starting the hub when none is held.
    pub fn sample_capacity(&mut self, now: Instant) {
        if self
            .sampled
            .is_some_and(|sampled| now < sampled + Duration::from_secs(1))
        {
            return;
        }
        self.sampled = Some(now);
        self.hold();
        let Some(holder) = &self.holder else {
            return;
        };
        holder.capacity(None);
        for entry in &self.entries {
            if self.hub.state(&entry.profile.id) == Some(MachineStateName::Online) {
                holder.capacity(Some(&entry.profile.id));
            }
        }
    }
    /// What `machine`, this computer for `None`, had free when the hub last answered; a Machine's
    /// only while the hub reads it `online`.
    pub fn capacity(&self, machine: Option<&ProfileId>) -> Option<Capacity> {
        if self.hub_status().is_some() || machine.is_some_and(|machine| !self.online(machine)) {
            return None;
        }
        self.hub
            .capacities
            .get(&machine.map(|machine| machine.as_str().to_owned()))
            .cloned()
    }
    /// When `machine`'s last connection attempt ended, as the hub reported it, in milliseconds
    /// since the Unix epoch.
    pub fn last_attempt(&self, machine: &ProfileId) -> Option<u64> {
        self.hub
            .reported
            .get(machine.as_str())
            .and_then(|reported| reported.last_attempt)
    }
    /// Whether `machine` reads `online`, so its remote Session can be stopped.
    pub fn online(&self, machine: &ProfileId) -> bool {
        self.hub.state(machine) == Some(MachineStateName::Online)
    }
    /// Whether the hub reads `machine` installing this computer's Orchbee there.
    pub fn installing(&self, machine: &ProfileId) -> bool {
        self.hub.state(machine) == Some(MachineStateName::Installing)
    }
    /// Asks the hub to stop `machine`'s remote Session; [`Self::stopped`] says how it ended.
    pub fn stop_session(&mut self, machine: &ProfileId) {
        match &self.holder {
            Some(holder) => {
                holder.stop_session(machine);
                self.hub
                    .stops
                    .insert(machine.as_str().to_owned(), hub::Stop::Pending(0));
            }
            None => {
                self.hub.stops.insert(
                    machine.as_str().to_owned(),
                    hub::Stop::Done(Some(StopSessionOutcome::NotOnline)),
                );
            }
        }
    }
    /// How the stop of `machine`'s Session ended, once it has; read once.
    pub fn stopped(&mut self, machine: &ProfileId) -> Option<SessionStop> {
        let hub::Stop::Done(outcome) = *self.hub.stops.get(machine.as_str())? else {
            return None;
        };
        self.hub.stops.remove(machine.as_str());
        if let Some(holder) = &self.holder {
            holder.forget_stop(machine);
        }
        Some(match outcome {
            Some(StopSessionOutcome::Stopped | StopSessionOutcome::NotRunning) => {
                SessionStop::Stopped
            }
            Some(StopSessionOutcome::NotOnline) => SessionStop::NotOnline,
            _ => SessionStop::Failed,
        })
    }
    /// A removed Machine's remembered answers go with it, as `machine remove` deletes them, unless
    /// another Session still saves it. No one waits for the outcome: answers the store keeps under
    /// the removed id are never read again.
    pub fn forget_removed(&self, machine: &ProfileId) {
        self.credentials.forget_quietly(machine.as_str());
    }
    pub fn connection(&self, profile: &Profile, now: Instant) -> Option<Connection> {
        self.entries
            .iter()
            .find(|e| {
                same_endpoint(&e.profile, profile)
                    && matches!(self.observation(e, now), Observation::Online(_))
            })
            .and_then(|e| e.ready.as_ref().map(|r| r.connection.clone()))
    }
    /// Whether a selection of `profile` fails now: no holder can reach a hub, the selection's ask
    /// found no hub or ended without `online`, or the observer of an `online` Machine failed.
    pub fn failed(&self, profile: &Profile) -> bool {
        (self.holder.is_none() && self.hub.reach != Reach::Attached)
            || matches!(self.hub.asks.get(profile.id.as_str()), Some(Ask::Failed(_)))
            || self.entries.iter().any(|e| {
                same_endpoint(&e.profile, profile)
                    && self.hub.state(&e.profile.id) == Some(MachineStateName::Online)
                    && matches!(e.policy.phase, Phase::Attention | Phase::Reconnecting)
            })
    }
    /// Why the remote refused this Client in the endpoint's latest failed attempt, when it said
    /// so; selection names this instead of a generic failure.
    pub fn refusal(&self, profile: &Profile) -> Option<Refusal> {
        self.entries
            .iter()
            .find(|e| same_endpoint(&e.profile, profile))
            .and_then(|entry| entry.refusal)
    }
    /// The picker's message while machine connections are out of reach for longer than an
    /// attachment: stopped, unavailable, or blocked.
    pub fn hub_message(&self) -> Option<&'static str> {
        if self.entries.is_empty() {
            return None;
        }
        match self.hub_status()? {
            HubStatus::Unknown => None,
            HubStatus::Stopped => Some("hub-message-stopped"),
            HubStatus::Unavailable => Some("hub"),
            HubStatus::Blocked(_) => Some("hub-message-blocked"),
        }
    }
    /// Carries out what the login episode asks: deliveries and dismissals go to the holder's
    /// threads; without a holder an answer is wiped as it drops.
    fn carry(&mut self, effects: Vec<Effect>) {
        for effect in effects {
            match (effect, &self.holder) {
                (
                    Effect::Deliver {
                        token,
                        endpoint,
                        answer,
                    },
                    Some(holder),
                ) => holder.deliver(token, endpoint, answer),
                (Effect::Dismiss(login), Some(holder)) => holder.dismiss(login),
                (Effect::Claim(login), Some(holder)) => holder.claim(login),
                (Effect::Deliver { .. } | Effect::Dismiss(_) | Effect::Claim(_), None) => {}
                (
                    Effect::Remember {
                        machine,
                        kind,
                        answer,
                    },
                    _,
                ) => {
                    // The machine being added has no catalog entry yet: its draft names it.
                    let label = self
                        .entries
                        .iter()
                        .map(|entry| (&entry.profile.id, &entry.profile.draft))
                        .chain(self.adding.as_ref().map(|add| (&add.id, &add.draft)))
                        .find(|(id, _)| id.as_str() == machine)
                        .map_or(machine.as_str(), |(_, draft)| draft.label.as_str());
                    self.credentials
                        .remember(&machine, kind, answer, label, self.wakeup.clone());
                }
            }
        }
    }
    /// The person ticked or cleared the remember box of the question `token` names.
    pub(crate) fn login_remember(&mut self, token: Token, ticked: bool) {
        self.logins.remember(token, ticked);
    }
    /// Starts forgetting both remembered answers of `machine`; false when it cannot start now.
    pub(crate) fn forget_password(&mut self, machine: &ProfileId) -> bool {
        self.credentials
            .forget(machine.as_str(), self.wakeup.clone())
    }
    /// Whether answers can be remembered here, and for how long, once known; the first call asks
    /// the store and `ssh` on another thread, which wakes the interface when they answered.
    pub(crate) fn remembering(&mut self) -> Option<crate::machine_credentials::Remembering> {
        if let Some(remembering) = self.logins.remembering() {
            return Some(remembering);
        }
        let remembering = self.credentials.remembering(self.wakeup.as_ref())?;
        self.logins.set_remembering(remembering);
        Some(remembering)
    }
    /// Whether writing a remembered answer failed since the last call.
    pub fn unsaved(&self) -> bool {
        self.credentials.unsaved()
    }
    /// How the forget in flight ended, once it has.
    pub(crate) fn forgotten(&mut self) -> Option<Forgotten> {
        self.credentials.forgotten()
    }
    pub(crate) fn login_act(&mut self, token: Token, act: Act) {
        let effects = self.logins.act(token, act);
        self.carry(effects);
    }
    pub(crate) fn login_presented(&self) -> Option<Presented> {
        self.logins.presented()
    }
    /// The notice of a command login offered to this TUI, while no login question is shown.
    pub(crate) fn login_offered(&self) -> Option<Offered> {
        self.logins.offered()
    }
    /// Whether this client shows command logins: Desktop does only while it has a window. Offers
    /// not shown go once it stops; the hub ends or offers elsewhere what it asked of this client.
    pub(crate) fn set_asks(&mut self, asks: bool) {
        self.quiet = !asks;
        if !asks {
            self.logins.forget_offers();
        }
        if let Some(holder) = &self.holder {
            holder.set_asks(asks);
        }
    }
    /// The person accepts the notice of `login` (`true`) or declines it.
    pub(crate) fn login_offer_act(&mut self, login: Id, accept: bool) {
        let effects = if accept {
            self.logins.accept(login)
        } else {
            self.logins.decline(login)
        };
        self.carry(effects);
    }
    /// The episodes, for a test that plays the hub's login notices without a hub.
    #[cfg(test)]
    pub(crate) const fn logins_mut(&mut self) -> &mut Logins {
        &mut self.logins
    }
    /// Whether a login of `machine` waits for the person: its selection's clock stops meanwhile.
    pub fn login_active(&self, machine: &ProfileId) -> bool {
        self.logins.active(machine.as_str())
    }
    /// A selection of `machine` ended before its login did: the login is dismissed.
    pub fn abandon_login(&mut self, machine: &ProfileId) {
        let effects = self.logins.abandon(machine.as_str());
        self.carry(effects);
    }
    /// The Machine whose selection the person waits on now, if any. Only its login may ask; a
    /// Machine no longer waited on has its login abandoned.
    pub fn wait_for(&mut self, machine: Option<&ProfileId>) {
        // The add form holds the picker: its login asks before any selection's.
        let machine = self
            .adding
            .as_ref()
            .map(|proposal| &proposal.id)
            .or(machine);
        let effects = self.logins.wait_for(machine.map(ProfileId::as_str));
        self.carry(effects);
    }
    /// Whether the hub, through a live attachment, reads `profile` online. Only then is there a
    /// link behind a remote surface of it: its Client learns of a lost link only when a request
    /// runs out its deadline, so a selection reuses that surface only while this holds and
    /// otherwise asks the hub to connect.
    pub fn linked(&self, profile: &Profile) -> bool {
        self.hub_status().is_none() && self.online(&profile.id)
    }
    /// Whether the hub, through a live attachment, reads `profile` as a Disconnect leaves it:
    /// `offline` without a cause, or `needs-login` because the Disconnect ended a login. A lost
    /// link reads `reconnecting` instead, and only an ask brings a disconnected Machine back.
    pub fn disconnected(&self, profile: &Profile) -> bool {
        self.hub_status().is_none()
            && matches!(
                self.hub.facts(&profile.id),
                Some(
                    MachineState::Offline { cause: None, .. }
                        | MachineState::NeedsLogin {
                            cause: Some(NeedsLoginCause::Disconnected)
                        }
                )
            )
    }
    /// Whether the hub says `profile` waits for a login the person can give: a remote pane of it
    /// has no live link, and choosing it logs in.
    pub fn login_needed(&self, profile: &Profile) -> bool {
        matches!(
            self.hub.state(&profile.id),
            Some(MachineStateName::NeedsLogin | MachineStateName::LoginFailed)
        )
    }
    /// The picker message of a selection of `profile` that ended without `online` because of its
    /// login; `None` leaves the generic one.
    pub fn login_failure(&mut self, profile: &Profile) -> Option<&'static str> {
        if self.logins.take_ending(profile.id.as_str()) == Some(Ending::Undelivered) {
            return Some("login-undelivered");
        }
        match self.hub.asks.get(profile.id.as_str()) {
            Some(Ask::Failed(Some(ConnectFailure::AuthFailed))) => Some("login-failed-message"),
            Some(Ask::Failed(Some(ConnectFailure::HostKeyChanged))) => {
                Some("login-key-changed-message")
            }
            Some(Ask::Failed(Some(
                ConnectFailure::AuthRequired | ConnectFailure::HostUntrusted,
            ))) => Some("login-unanswered-message"),
            _ => None,
        }
    }
    /// The person consented to installing this computer's Orchbee on `id`, which lacks it or holds
    /// an older one: the hub installs it and then connects, and the login asks this TUI.
    pub fn install(&mut self, id: &ProfileId, now: Instant) {
        let _ = self.logins.take_ending(id.as_str());
        if let Some(entry) = self.entries.iter_mut().find(|e| &e.profile.id == id) {
            entry.refusal = None;
            entry.policy.retry(now);
        }
        if let Some(holder) = &self.holder {
            let ask = holder.install(id);
            self.hub.asks.insert(id.as_str().to_owned(), ask);
        }
    }
    /// A selection asks again: the observer's hold and refusal clear, and a Machine the hub does
    /// not read `online` is asked to `connect`, which starts a hub when none is reached.
    pub fn retry(&mut self, id: &ProfileId, now: Instant) {
        // A new selection reads only how its own login ends.
        let _ = self.logins.take_ending(id.as_str());
        if let Some(entry) = self.entries.iter_mut().find(|e| &e.profile.id == id) {
            entry.refusal = None;
            entry.policy.retry(now);
        }
        let Some(holder) = &self.holder else {
            return;
        };
        match self.hub.state(id) {
            Some(MachineStateName::Online) => {
                holder.forget(id);
                self.hub.asks.remove(id.as_str());
            }
            // The hub waits on a link that does not answer: end it and connect again.
            Some(MachineStateName::Unresponsive) => {
                let ask = holder.reconnect(id);
                self.hub.asks.insert(id.as_str().to_owned(), ask);
            }
            _ => {
                let ask = holder.connect(id);
                self.hub.asks.insert(id.as_str().to_owned(), ask);
            }
        }
    }
}
impl Discovery {
    /// Process exit: observes every observer thread against the shared deadline after all of them
    /// and the holder were cancelled. The holder is not waited for: after the stop request it
    /// starts nothing and writes nothing to the terminal, and exit leaves it detached.
    ///
    /// # Errors
    /// TimedOut when an observer is still running at the deadline; it is detached on drop.
    pub fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        self.entries
            .iter_mut()
            .filter_map(|entry| entry.worker.as_mut())
            .chain(&mut self.retired)
            .map(|worker| worker.stop_before(deadline))
            .fold(Ok(()), io::Result::and)
    }

    /// Wakes all I/O owners and cancels every observer and the holder without waiting.
    pub fn request_stop(&mut self) {
        for entry in &mut self.entries {
            entry.ready = None;
        }
        if let Some(holder) = &self.holder {
            holder.request_stop();
        }
        for worker in self
            .entries
            .iter()
            .filter_map(|e| e.worker.as_ref())
            .chain(&self.retired)
        {
            worker.cancel();
        }
    }
}
impl Drop for Discovery {
    fn drop(&mut self) {
        // Only stop_before waits; unfinished observers are detached here.
        self.request_stop();
    }
}

/// Crate-internal `Discovery` operations the application's tests drive.
#[cfg(any(test, feature = "test-support"))]
pub trait DiscoveryTestAccess {
    /// The holder is attached and the hub reports `machine` in `state`, without a hub.
    fn report(&mut self, machine: &ProfileId, state: MachineState);
}

#[cfg(any(test, feature = "test-support"))]
impl DiscoveryTestAccess for Discovery {
    fn report(&mut self, machine: &ProfileId, state: MachineState) {
        self.hub.reach = Reach::Attached;
        self.hub.states.insert(machine.as_str().to_owned(), state);
    }
}

/// Field-for-field `Overview` fixture the application's tests build values from.
#[cfg(any(test, feature = "test-support"))]
pub struct OverviewFixture {
    pub session: SessionId,
    pub revision: WorkbenchRevision,
    pub projects: usize,
    pub workspaces: usize,
    pub tabs: usize,
    pub terminals: usize,
    pub labels: Vec<String>,
    pub contexts: std::sync::Arc<[Context]>,
}

#[cfg(any(test, feature = "test-support"))]
impl From<OverviewFixture> for Overview {
    fn from(fixture: OverviewFixture) -> Self {
        let OverviewFixture {
            session,
            revision,
            projects,
            workspaces,
            tabs,
            terminals,
            labels,
            contexts,
        } = fixture;
        Self {
            session,
            revision,
            projects,
            workspaces,
            tabs,
            terminals,
            labels,
            contexts,
        }
    }
}
