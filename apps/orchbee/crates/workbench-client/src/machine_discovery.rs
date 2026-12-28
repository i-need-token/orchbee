//! The TUI's hold on the machine hub and the hub's state of each saved machine. The UI alone owns
//! selection.

// module-layer: workflow

mod credentials;
mod hub;
#[cfg(test)]
mod tests;
use crate::local_client::cancellation::Cancellation;
use crate::local_client::{
    LocalClient, LocalClientConnectError, LocalClientOrigin, LocalOperationClock,
};
use crate::machine_add::{Adding, Proposal, Stage};
use crate::machine_login::Notice as LoginNotice;
use crate::machine_login::{Act, Effect, Logins, Offered, Presented, Token};
use crate::machine_overview::{Blocked, HubStatus, Observation};
use crate::machine_status::{Explanation, Facts, Here, Line};
use crate::machines::{Connection as MachineConnection, Profile, ProfileId};
use crate::remembered_answers::Forgotten;
use crate::ui_wakeup::UiWakeup;
use credentials::Credentials;
use hub::{Holder, Reach, Settled, View};
use orchbee_machine_protocol::{
    Id,
    capacity::Capacity,
    hub::{ConnectFailure, MachineState, MachineStateName},
};
use std::{
    io,
    time::{Duration, Instant},
};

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
    /// A new lane to the Session, under the carrier's shared application-progress deadline.
    pub fn reconnect(
        &self,
        deadline: Instant,
        cancel: Cancellation<'_>,
    ) -> Result<LocalClient, LocalClientConnectError> {
        self.origin
            .lane_before_cancellable(deadline, self.clock.clone(), cancel.wake())
    }
}
/// The target whose host `draft`'s Machine goes by in `known_hosts` and in its words.
fn known_as(draft: &crate::machines::Draft) -> String {
    let target = draft.ssh_target().unwrap_or_default();
    crate::machine_address::reached(target, draft.connection.ssh_options(), true)
}

/// The `ssh` target whose host the questions of the Machine the catalog names `machine` name, or
/// those of the add in progress.
fn ssh_target(profiles: &[Profile], adding: Option<&Proposal>, machine: &str) -> Option<String> {
    profiles
        .iter()
        .map(|profile| (&profile.id, &profile.draft))
        .chain(adding.map(|proposal| (&proposal.id, &proposal.draft)))
        .find(|(id, _)| id.as_str() == machine)
        .and_then(|(_, draft)| match &draft.connection {
            MachineConnection::Ssh { target, options } => {
                let reached = crate::machine_address::reached(target, options, false);
                Some(crate::machine_address::shown(&reached).to_owned())
            }
            MachineConnection::Unsupported(_) => None,
        })
}

/// What a Machine's words read from this computer: whether this build is a release, and its local
/// clock.
pub(crate) const fn here() -> Here {
    Here {
        release: orchbee_local_runtime::is_release(),
        clock: orchbee_local_runtime::local_clock,
    }
}

pub fn same_endpoint(a: &Profile, b: &Profile) -> bool {
    a.id == b.id && a.draft.connection == b.draft.connection && a.draft.session == b.draft.session
}
/// A discovery made with `Default` never holds a hub: tests drive its view directly.
#[derive(Default)]
pub struct Discovery {
    /// The enabled saved Machines of a connection kind this build knows.
    profiles: Vec<Profile>,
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
    /// A discovery that holds the hub once the catalog holds a Machine it can connect, and wakes
    /// `wakeup` when the hub reports a change.
    pub fn new(wakeup: UiWakeup) -> Self {
        Self {
            profiles: Vec::new(),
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
    /// catalog.
    pub fn reconcile(&mut self, profiles: &[Profile], revision: Option<u64>, _now: Instant) {
        // A connection kind this build does not know is never contacted.
        self.profiles = profiles
            .iter()
            .filter(|p| p.enabled && p.draft.connection.supported())
            .cloned()
            .collect();
        // The first Machine it can connect starts the one holder, kept until the TUI exits.
        if !self.profiles.is_empty() {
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
    pub fn tick(&mut self, _now: Instant) {
        if let Some((seen, view)) = self.holder.as_ref().and_then(|h| h.read(self.seen)) {
            self.seen = seen;
            self.hub = view;
        }
        let notices = self.holder.as_ref().map(Holder::take_logins);
        for notice in notices.into_iter().flatten() {
            // The store and `ssh` are asked once, off this thread, when the first question that
            // may be remembered arrives; the box shows once they answered.
            if let LoginNotice::Question(question) = &notice
                && crate::remembered_answers::SecretKind::of(&question.kind).is_some()
            {
                self.remembering();
            }
            let (profiles, adding) = (&self.profiles, self.adding.as_ref());
            let effects = self
                .logins
                .notice(notice, |machine| ssh_target(profiles, adding, machine));
            self.carry(effects);
        }
        // An offer that arrived before the catalog named its Machine shows once it does.
        let (profiles, adding) = (&self.profiles, self.adding.as_ref());
        self.logins
            .resolve(|machine| ssh_target(profiles, adding, machine));
        // The probe answered after the question arrived: the box shows now.
        if self.credentials.probing() {
            self.remembering();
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
    fn observation(&self, profile: &Profile) -> Observation {
        if let Some(status) = self.hub_status() {
            return Observation::Hub(status);
        }
        // A Machine this TUI just saved reads its draft's state until the hub rereads the catalog.
        let Some(facts) = self.hub.facts(&profile.id) else {
            return Observation::Hub(HubStatus::Unknown);
        };
        Observation::reported(
            facts,
            &crate::machines::known_hosts_name(&known_as(&profile.draft)),
        )
    }
    /// One observation per Machine: the hub's current state, or why none holds now.
    pub fn observations(&self, _now: Instant) -> Vec<(ProfileId, Observation)> {
        self.profiles
            .iter()
            .map(|profile| (profile.id.clone(), self.observation(profile)))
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
    pub fn explanations(&self, _now: Instant) -> Vec<(ProfileId, Explanation)> {
        self.profiles
            .iter()
            .map(|profile| {
                let observation = self.observation(profile);
                let host = known_as(&profile.draft);
                let facts = self.facts(&profile.id);
                (
                    profile.id.clone(),
                    Explanation::of(&observation, &facts, &host),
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
                && adding.draft.connection == proposal.draft.connection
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
            let host = known_as(&proposal.draft);
            let observation = facts.state.as_ref().map(|state| {
                Observation::reported(state, &crate::machines::known_hosts_name(&host))
            });
            let mut explanation = observation
                .as_ref()
                .map(|observation| Explanation::of(observation, &facts, &host))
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
        for profile in &self.profiles {
            if self.hub.state(&profile.id) == Some(MachineStateName::Online) {
                holder.capacity(Some(&profile.id));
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
    /// Whether `machine` reads `online`.
    pub fn online(&self, machine: &ProfileId) -> bool {
        self.hub.state(machine) == Some(MachineStateName::Online)
    }
    /// Whether the hub reads `machine` installing this computer's Orchbee there.
    pub fn installing(&self, machine: &ProfileId) -> bool {
        self.hub.state(machine) == Some(MachineStateName::Installing)
    }
    /// A removed Machine's remembered answers go with it, as `machine remove` deletes them, unless
    /// another Session still saves it. No one waits for the outcome: answers the store keeps under
    /// the removed id are never read again.
    pub fn forget_removed(&self, machine: &ProfileId) {
        self.credentials.forget_quietly(machine.as_str());
    }
    /// The picker's message while machine connections are out of reach for longer than an
    /// attachment: stopped, unavailable, kept by an older Session or by an Orchbee running as
    /// administrator, or otherwise blocked.
    pub fn hub_message(&self) -> Option<&'static str> {
        if self.profiles.is_empty() {
            return None;
        }
        match self.hub_status()? {
            HubStatus::Unknown => None,
            HubStatus::Stopped => Some("hub-message-stopped"),
            HubStatus::Unavailable => Some("hub"),
            HubStatus::Blocked(Blocked::Carrying { .. }) => Some("hub-message-carrying"),
            HubStatus::Blocked(Blocked::Elevated) => Some("hub-message-elevated"),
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
                        .profiles
                        .iter()
                        .map(|profile| (&profile.id, &profile.draft))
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
    pub(crate) fn remembering(&mut self) -> Option<crate::remembered_answers::Remembering> {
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
    /// Whether a login of `machine` waits for the person: its selection's clock stops meanwhile.
    pub fn login_active(&self, machine: &ProfileId) -> bool {
        self.logins.active(machine.as_str())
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
    /// The person consented to installing this computer's Orchbee on `id`, which lacks it or holds
    /// an older one: the hub installs it and then connects, and the login asks this TUI.
    pub fn install(&mut self, id: &ProfileId, _now: Instant) {
        let _ = self.logins.take_ending(id.as_str());
        if let Some(holder) = &self.holder {
            let ask = holder.install(id);
            self.hub.asks.insert(id.as_str().to_owned(), ask);
        }
    }
    /// A selection asks again: a Machine the hub does not read `online` is asked to `connect`,
    /// which starts a hub when none is reached.
    pub fn retry(&mut self, id: &ProfileId, _now: Instant) {
        // A new selection reads only how its own login ends.
        let _ = self.logins.take_ending(id.as_str());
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
    /// Process exit: the holder is asked to stop and not waited for: after the stop request it
    /// starts nothing and writes nothing to the terminal, and exit leaves it detached.
    ///
    /// # Errors
    /// None now; the signature keeps the exit path's shared deadline.
    pub fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        self.request_stop();
        Ok(())
    }

    /// Wakes the holder's I/O and cancels it without waiting.
    pub fn request_stop(&mut self) {
        if let Some(holder) = &self.holder {
            holder.request_stop();
        }
    }
}
impl Drop for Discovery {
    fn drop(&mut self) {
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

impl crate::machine_port::MachineLayer for Discovery {
    fn explanations(&self, now: Instant) -> Vec<(ProfileId, Explanation)> {
        Self::explanations(self, now)
    }
    fn add(&mut self, proposal: Proposal, install: bool) {
        Self::add(self, proposal, install);
    }
    fn adding(&self) -> Option<Adding> {
        Self::adding(self)
    }
    fn proposal(&self) -> Option<&Proposal> {
        Self::proposal(self)
    }
    fn discard_add(&mut self) {
        Self::discard_add(self);
    }
    fn add_saved(&mut self, revision: u64) {
        Self::add_saved(self, revision);
    }
    fn disconnect(&mut self, machine: &ProfileId) {
        Self::disconnect(self, machine);
    }
    fn forget_removed(&self, machine: &ProfileId) {
        Self::forget_removed(self, machine);
    }
    fn remembering(&mut self) -> Option<crate::remembered_answers::Remembering> {
        Self::remembering(self)
    }
    fn forget_password(&mut self, machine: &ProfileId) -> bool {
        Self::forget_password(self, machine)
    }
    fn forgotten(&mut self) -> Option<Forgotten> {
        Self::forgotten(self)
    }
    fn login_remember(&mut self, token: Token, ticked: bool) {
        Self::login_remember(self, token, ticked);
    }
    fn login_act(&mut self, token: Token, act: Act) {
        Self::login_act(self, token, act);
    }
    fn login_presented(&self) -> Option<Presented> {
        Self::login_presented(self)
    }
    fn login_offer_act(&mut self, login: Id, accept: bool) {
        Self::login_offer_act(self, login, accept);
    }
    fn login_offered(&self) -> Option<Offered> {
        Self::login_offered(self)
    }
    fn here(&self) -> Here {
        here()
    }
    /// The bounded read of aliases only, which wakes this discovery's interface as it ends. A unit
    /// test never reads the person's configuration; no application test opens the form.
    fn read_hosts(&self, now: Instant) -> crate::machine_host_read::HostRead {
        #[cfg(not(test))]
        let home = crate::machine_ssh_config::ssh_home();
        #[cfg(test)]
        let home = None;
        crate::machine_ssh_config::read_hosts(home, now, self.wakeup().cloned())
    }
}
