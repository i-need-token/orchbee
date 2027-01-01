//! UI-owned selection over this computer's Session. A saved machine runs terminals of this
//! Session and has no Session of its own to show, so choosing one changes nothing on screen.
mod moving;
mod settings;

use super::{SurfaceSlot, TerminalSurface, terminal_geometry};
use crate::background_thread::BackgroundThread;
use crate::{
    client_view::ClientView,
    local_client::{LocalClient, OwnedCancellation},
    machine_discovery::{Connection, Context, Discovery},
    machine_picker::{Choice, SelectionOrigin, SelectionScope},
    machines::{Profile, Store},
    terminal_device::WindowDimensions,
    workbench_client::{
        ClientContextTarget, ClientStartupTarget, ContextNavigationAdmission, TerminalStatus,
        WorkbenchClient,
    },
};
use std::{
    io,
    path::{Path, PathBuf},
    sync::{Arc, mpsc},
    time::{Duration, Instant},
};

/// The picker messages that say why no hub is reached; the hub's own state replaces them.
const HUB_MESSAGES: [&str; 5] = [
    "hub",
    "hub-message-stopped",
    "hub-message-blocked",
    "hub-message-carrying",
    "hub-message-elevated",
];
/// How long the local surface waits for a Server to serve its Session again.
const REJOIN: Duration = Duration::from_secs(150);
/// How long starting the local Session again may take, as a TUI start may.
const REJOIN_START: Duration = Duration::from_secs(20);
/// How many times in [`REVIVAL_WINDOW`] the TUI starts a Session whose Server ended without a stop
/// by itself; a Server that keeps ending is the person's to start.
const REVIVALS: usize = 3;
const REVIVAL_WINDOW: Duration = Duration::from_secs(10 * 60);

struct Attempt {
    context: Option<ClientStartupTarget>,
    /// The member a rejoin comes back on in `context`, while it remains there.
    member: Option<crate::workbench_client::ClientMemberTarget>,
    cancel: Arc<OwnedCancellation>,
    task: BackgroundThread,
    result: mpsc::Receiver<io::Result<PreparedSelection>>,
}
impl Attempt {
    /// The result, once the worker delivered it; a worker that ended without one failed.
    fn settled(&self) -> Option<io::Result<PreparedSelection>> {
        match self.result.try_recv() {
            Ok(result) => Some(result),
            Err(mpsc::TryRecvError::Empty) => None,
            Err(mpsc::TryRecvError::Disconnected) => {
                Some(Err(io::Error::other("machine connection worker failed")))
            }
        }
    }
}

/// Delivers the result before waking the tick, which has no other reason to look at it soon.
fn spawn_attempt(
    wakeup: crate::workbench_client::UiWakeup,
    body: impl FnOnce() -> io::Result<PreparedSelection> + Send + 'static,
) -> io::Result<(
    BackgroundThread,
    mpsc::Receiver<io::Result<PreparedSelection>>,
)> {
    let (sender, result) = mpsc::sync_channel(1);
    let task = BackgroundThread::spawn("orchbee-machine-connect", move || {
        // A cancelled attempt's owner may already have dropped the receiver.
        let _delivered = sender.send(body());
        wakeup.signal();
    })?;
    Ok((task, result))
}
enum PreparedSelection {
    Connection(LocalClient),
    Agent {
        target: Box<crate::machine_agents::Target>,
        deadline: Instant,
    },
    /// The idle move ended the local Session to run the store's active version.
    Moved,
    /// The local Session's Server ended without a stop, and its programs run on.
    Interrupted,
}

/// The local Session's way back: waits, connecting only, for a Server to serve it again, or starts
/// it when `start`, once the idle move ended it or its Server ended without a stop.
fn rejoin(
    runtime: &Path,
    deadline: Instant,
    start: bool,
    cancel: &OwnedCancellation,
) -> io::Result<PreparedSelection> {
    let lost = |_| io::Error::other("the local Session did not come back");
    if start {
        return crate::local_activation::activate_local_session(deadline)
            .map(|started| PreparedSelection::Connection(started.client))
            .map_err(lost);
    }
    match crate::local_activation::rejoin_local_session(runtime, deadline, &|| {
        cancel.is_cancelled()
    }) {
        Ok(crate::local_activation::Rejoined::Joined(client)) => {
            Ok(PreparedSelection::Connection(*client))
        }
        Ok(crate::local_activation::Rejoined::Moved) => Ok(PreparedSelection::Moved),
        Ok(crate::local_activation::Rejoined::Interrupted) => Ok(PreparedSelection::Interrupted),
        Err(failure) => Err(lost(failure)),
    }
}
impl Drop for Attempt {
    fn drop(&mut self) {
        // Only Manager::stop_before waits; an unfinished connection attempt is detached here.
        self.cancel.cancel();
    }
}
struct Candidate {
    session: WorkbenchClient,
    targeted: bool,
    deadline: Instant,
}
struct Queued {
    destination: Destination,
    deadline: Instant,
}
enum Destination {
    Startup(Option<ClientStartupTarget>),
    VerifiedAgent(Box<crate::machine_agents::Target>),
    /// The local surface on screen lost its Server: it comes back on `context`, at `member` there
    /// while it remains, starting the Session when `start`.
    Rejoin {
        context: Option<ClientStartupTarget>,
        member: Option<crate::workbench_client::ClientMemberTarget>,
        start: bool,
    },
}
#[derive(Default)]
pub(super) struct Change {
    pub(super) redraw: bool,
    pub(super) switched: bool,
    /// The TUI leaves for the version the idle move ended its local Session to run.
    pub(super) leave: bool,
}
pub(super) struct Manager {
    profiles: Vec<Profile>,
    refresh: Instant,
    template: ClientView,
    attempt: Option<Attempt>,
    candidate: Option<Candidate>,
    queued: Option<Queued>,
    selection_scope: Option<SelectionScope>,
    /// The queued wait, attempt or candidate brings back the local surface on screen, which lost
    /// its Server; it is not a selection, so it shows nothing and never asks the person.
    reattach: bool,
    /// The local surface on screen started its one wait for its Server; renewed once a
    /// connection serves it again.
    reattach_spent: bool,
    /// When this TUI started a Session whose Server ended without a stop, within
    /// [`REVIVAL_WINDOW`].
    revivals: Vec<Instant>,
    /// The local Session's runtime folder, read from the surface that started it.
    local_runtime: Option<PathBuf>,
    discovery: Discovery,
    /// Settings › Machines' requests and what is still under way of them.
    settings: crate::machine_settings_exchange::Exchange,
    /// Change machine's question before a terminal restarts on another machine.
    moves: moving::Mover,
    agents: crate::machine_agents::Collector,
    spaces: crate::machine_spaces::Collector,
    space_git: Option<bool>,
    wakeup: crate::workbench_client::UiWakeup,
    /// Clients no longer presented, kept until their threads end: dropping one only requests stop
    /// and detaches what still runs, out of process exit's sight.
    retired: Vec<Box<dyn TerminalSurface>>,
}
impl Manager {
    /// Process exit: asks the candidate and every retired Client, the connection attempt, and
    /// every machine observer to stop without waiting.
    pub(super) fn request_stop(&mut self) {
        if let Some(candidate) = &mut self.candidate {
            candidate.session.request_stop();
        }
        for retired in &mut self.retired {
            retired.request_stop();
        }
        if let Some(attempt) = &self.attempt {
            attempt.cancel.cancel();
        }
        self.agents.request_stop();
        self.spaces.request_stop();
        self.discovery.request_stop();
    }

    /// Process exit: after every owner was asked to stop, observes each against one deadline.
    pub(super) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        let candidate = self
            .candidate
            .as_mut()
            .map_or(Ok(()), |candidate| candidate.session.stop_before(deadline));
        let retired = self
            .retired
            .iter_mut()
            .map(|retired| retired.stop_before(deadline))
            .fold(Ok(()), io::Result::and);
        let attempt = self
            .attempt
            .as_mut()
            .map_or(Ok(()), |attempt| attempt.task.join_before(deadline));
        let agents = self.agents.stop_before(deadline);
        let spaces = self.spaces.stop_before(deadline);
        candidate.and(retired).and(attempt).and(agents).and(spaces)
    }

    /// Stops presenting a Client: it is asked to stop now and stays owned until its threads end.
    fn retire(&mut self, mut surface: Box<dyn TerminalSurface>) {
        surface.request_stop();
        self.retired.push(surface);
    }
}
impl Drop for Manager {
    fn drop(&mut self) {
        // Drop UI-held source/watch clones before Discovery cancels its background guards.
        // Cancelled reader jobs keep and release any remaining carrier clones on their threads.
        self.agents.clear();
        self.spaces.clear();
    }
}
impl Manager {
    pub(super) fn new(view: &mut ClientView, wakeup: crate::workbench_client::UiWakeup) -> Self {
        view.machines.available = true;
        if !view
            .capabilities()
            .supports(crate::tui_capabilities::Capability::SavedMachines)
        {
            view.machines.replace(&[]);
        }
        Self {
            profiles: Vec::new(),
            refresh: Instant::now(),
            template: view.clone(),
            attempt: None,
            candidate: None,
            queued: None,
            selection_scope: None,
            reattach: false,
            reattach_spent: false,
            revivals: Vec::new(),
            local_runtime: None,
            discovery: Discovery::new(wakeup.clone()),
            settings: crate::machine_settings_exchange::Exchange::default(),
            moves: moving::Mover::default(),
            // Host process titles have no publication source; canonical Agent facts also push.
            agents: crate::machine_agents::Collector::new(wakeup.clone(), true),
            spaces: crate::machine_spaces::Collector::new(wakeup.clone(), false),
            space_git: None,
            wakeup,
            retired: Vec::new(),
        }
    }
    fn cancel(&mut self) {
        if let Some(attempt) = &self.attempt {
            attempt.cancel.cancel();
        }
        if let Some(candidate) = self.candidate.take() {
            self.retire(Box::new(candidate.session));
        }
        self.queued = None;
        self.selection_scope = None;
        self.reattach = false;
    }
    fn selection_current(&self, view: &ClientView) -> bool {
        self.selection_scope
            .is_some_and(|scope| view.machines.selection_current(scope))
    }
    fn reattaching(&self) -> bool {
        self.reattach
            && (self.queued.is_some() || self.attempt.is_some() || self.candidate.is_some())
    }
    /// The local surface on screen lost its Server, so its Client retired. It waits [`REJOIN`],
    /// connecting only, for a Server to serve the Session again: the one a restart handed it to,
    /// or one someone started. A Session the idle move ended to run the store's active version, and
    /// one whose Server ended without a stop while its programs run on, is started again instead.
    /// Once per loss: a wait that ends without a Server stays Disconnected.
    fn rejoin_local(&mut self, surface: &dyn TerminalSurface, now: Instant) {
        if self.local_runtime.is_none() {
            self.local_runtime = surface.local_runtime();
        }
        if surface.reusable_machine() {
            self.reattach_spent = false;
            return;
        }
        if self.local_runtime.is_none()
            || self.reattach_spent
            || self.selection_scope.is_some()
            || self.queued.is_some()
            || self.attempt.is_some()
            || self.candidate.is_some()
        {
            return;
        }
        self.reattach = true;
        self.reattach_spent = true;
        let (context, member) = surface
            .view()
            .and_then(|native| native.rejoin_position())
            .map_or((None, None), |(target, member)| {
                (Some(ClientStartupTarget::Context(target)), member)
            });
        self.queued = Some(Queued {
            destination: Destination::Rejoin {
                context,
                member,
                start: false,
            },
            deadline: now + REJOIN,
        });
    }
    /// Whether this TUI may start a Session whose Server ended without a stop by itself now, which
    /// then counts.
    fn revives(&mut self, now: Instant) -> bool {
        self.revivals
            .retain(|started| now.duration_since(*started) < REVIVAL_WINDOW);
        if self.revivals.len() >= REVIVALS {
            return false;
        }
        self.revivals.push(now);
        true
    }
    fn finish_selection(&mut self, view: &mut ClientView) {
        if self
            .selection_scope
            .take()
            .is_some_and(|scope| view.machines.selection_scope() == Some(scope))
        {
            view.machines.cancel_selection();
        }
    }
    fn fail_selection(&mut self, view: &mut ClientView, error: &'static str) {
        if self.selection_current(view) {
            report_selection_failure(view, error);
        }
        self.selection_scope = None;
    }
    pub(super) fn tick(
        &mut self,
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        dimensions: WindowDimensions,
        now: Instant,
        before_switch: &mut dyn FnMut(&mut dyn crate::terminal_input::TerminalInputPort),
    ) -> Change {
        let mut change = Change::default();
        // Observing an elapsed deadline never waits: release the retired Clients that ended.
        self.retired
            .retain_mut(|retired| retired.stop_before(now).is_err());
        self.template
            .notifications
            .configure(view.notifications.policy().clone());
        if now >= self.refresh
            && view
                .capabilities()
                .supports(crate::tui_capabilities::Capability::SavedMachines)
        {
            self.refresh = now + Duration::from_secs(1);
            change.redraw |=
                self.refresh_catalog(Store::configured().and_then(|store| store.read()), view);
            change.redraw |= view.machines.observe_local(navigation(surface.active()));
        }
        let active_context = active_context(surface.active());
        change.redraw |= view.machines.observe_focus(
            Choice::Local,
            active_context,
            focused_member(surface.active()),
        );
        // Command admission and validated snapshots already wake this loop. Do not wait for
        // metadata's push-driven reads or external Git/Host sampling to paint navigation changes.
        let navigation = match surface.active().view() {
            Some(native) => native.sidebar_navigation(),
            _ => None,
        };
        change.redraw |= view
            .machines
            .observe_native_navigation(Choice::Local, navigation);
        // The person chose on the notice the last frame showed: that choice lands before the
        // hub's news since, so an Enter that met another interface's claim reads as taken.
        view.machines.carry_waiting(&mut self.discovery);
        self.discovery.tick(now);
        change.redraw |= view.machines.observe(&self.discovery.observations(now));
        // Settings › Machines settles first: a forget it asked for ends there.
        let settings = surface.active().machine_settings_shown();
        change.redraw |= self.exchange_settings(settings, surface, view, now);
        // Change machine: its list's facts, and the question before a terminal restarts.
        change.redraw |= self.exchange_moves(surface, view, now);
        // The login question the hub put to this TUI, and the person's act on the last one.
        change.redraw |= view.machines.exchange_login(&mut self.discovery);
        // "Forget password" on a selected remote Machine, and how the last one ended.
        change.redraw |= view.machines.exchange_forget(&mut self.discovery);
        // The person's add, rename, enable, disable, disconnect and remove of saved Machines; a
        // commit's catalog refreshes the picker at once instead of at the next second.
        let store = view
            .machines
            .manage_wants_store()
            .then(|| Store::configured().ok())
            .flatten();
        let managed = view.machines.exchange_manage(
            &mut self.discovery,
            store.as_ref().map(|store| store as _),
            now,
        );
        change.redraw |= managed.redraw;
        if let Some(catalog) = managed.catalog {
            change.redraw |= self.refresh_catalog(Ok(catalog), view);
        }
        // A ticked answer of a login that succeeded, which the store did not keep.
        if self.discovery.unsaved() {
            view.password_not_saved();
            change.redraw = true;
        }
        // A command's login offered to every interface that asks: its notice opens once nothing
        // else holds the keyboard.
        let held = view.login_notice_held(surface.active());
        change.redraw |= view
            .machines
            .exchange_waiting(&mut self.discovery, held, now);
        // Settings › Machines shows every machine that needs a login, so the status line's login
        // notice goes once it shows.
        change.redraw |= view.machines.observe_login_notice(settings == Some(true));
        // The status line says why no hub is reached, without hiding another message or a
        // selection in progress.
        let hub_message = self.discovery.hub_message();
        let shown = view
            .machines
            .error
            .filter(|error| HUB_MESSAGES.contains(error));
        if hub_message != shown
            && (shown.is_some() || view.machines.error.is_none())
            && (hub_message.is_none() || (self.queued.is_none() && self.attempt.is_none()))
        {
            view.machines.error = hub_message;
            change.redraw = true;
        }
        // This computer's Session is the one source of Agents and Workspaces: the sidebar, the
        // picker, notifications and the Windows Tab strip read it.
        let sources: Vec<_> = self
            .local_source(surface)
            .map(|connection| crate::machine_observation::Source {
                choice: Choice::Local,
                connection,
            })
            .into_iter()
            .collect();
        change.redraw |= view.machines.observe_agents(self.agents.tick(
            sources.clone(),
            now,
            crate::machine_agents::read,
        ));
        if self.agents.hinted(&Choice::Local) {
            surface.active().expedite_agent_reads();
        }
        let space_git = view.machines.space_settings().needs_git();
        if self.space_git != Some(space_git) {
            self.spaces.clear();
            // External Git changes have no Server event source. Metadata-only views do not poll.
            self.spaces.sample_external_sources(space_git);
            self.space_git = Some(space_git);
        }
        let space_sources = if view.machines.wants_spaces() {
            sources
        } else {
            Vec::new()
        };
        // Commits refresh canonical metadata at once; Git keeps its own sampling cooldown, so they
        // cannot queue one Git request per Workspace on the carrier the terminals share. Only a
        // Workspace that moved to a directory without a known answer asks once ahead of it.
        let spaces = if space_git {
            for (machine, workspaces) in view.machines.take_space_git_demand() {
                self.spaces
                    .expedite(&machine, crate::machine_spaces::read_git_of(workspaces));
            }
            self.spaces.tick_split(
                space_sources,
                now,
                crate::machine_spaces::read_metadata,
                crate::machine_spaces::read_with_git,
            )
        } else {
            self.spaces
                .tick(space_sources, now, crate::machine_spaces::read_metadata)
        };
        change.redraw |= view.machines.observe_spaces(spaces);
        // The UI loop runs at least this often, so a hold's bound needs no wake of its own.
        change.redraw |= view.machines.advance_space_holds(now);
        if let Some(native) = surface.active().view()
            && view
                .machines
                .needs_agent_attention(native.machine_attention_version())
        {
            let bindings = view.machines.agent_attention_bindings();
            let snapshots: Vec<_> = bindings
                .chunks(orchbee_workbench_protocol::MAXIMUM_CLIENT_ATTENTION_SESSIONS)
                .filter_map(|chunk| native.machine_agent_attention(chunk))
                .collect();
            change.redraw |= view.machines.observe_agent_attention(&snapshots);
        }
        change.redraw |= view.machines.drive_agent_navigation(now);
        if !self.selection_current(view) && !self.reattaching() {
            self.cancel();
        }
        if let Some(request) = view.machines.request.take()
            && let Some(scope) = view.machines.selection_scope()
        {
            self.cancel();
            self.selection_scope = Some(scope);
            view.clear_workspace_navigation_notice();
            match request.machine {
                // A saved machine has no Session of its own to show, and this computer without a
                // destination is already on screen: the picker closes.
                Choice::Remote(_) => {
                    view.machines.open = false;
                    self.finish_selection(view);
                }
                Choice::Local if request.context.is_none() => {
                    view.machines.open = false;
                    self.finish_selection(view);
                }
                Choice::Local => {
                    self.queued = Some(Queued {
                        destination: Destination::Startup(request.context),
                        deadline: now + Duration::from_secs(60),
                    });
                    view.machines.error = None;
                }
            }
            change.redraw = true;
        }
        self.rejoin_local(surface.active(), now);
        if let Some(result) = self.attempt.as_ref().and_then(Attempt::settled) {
            let attempt = self.attempt.take().expect("settled attempt");
            if !attempt.cancel.is_cancelled() && (self.reattach || self.selection_current(view)) {
                match result {
                    Ok(PreparedSelection::Agent { target, deadline }) => {
                        self.queued = Some(Queued {
                            destination: Destination::VerifiedAgent(target),
                            deadline,
                        });
                    }
                    Ok(PreparedSelection::Interrupted) if !self.revives(now) => {
                        self.fail_selection(view, "failed");
                    }
                    Ok(PreparedSelection::Moved | PreparedSelection::Interrupted) => {
                        // An older TUI leaves for the store's active version, which the Session
                        // moved to or moves to, as a click on Update does; any other starts the
                        // Session, which runs that version.
                        if surface.active().leave_for_moved_session() {
                            change.leave = true;
                        } else {
                            self.queued = Some(Queued {
                                destination: Destination::Rejoin {
                                    context: attempt.context.clone(),
                                    member: attempt.member.clone(),
                                    start: true,
                                },
                                deadline: now + REJOIN_START,
                            });
                        }
                    }
                    Ok(PreparedSelection::Connection(mut client)) => {
                        let startup_deadline = now + Duration::from_secs(30);
                        let rejoin = self.local_runtime.as_deref().filter(|_| self.reattach);
                        let candidate = (|| {
                            let geometry = terminal_geometry(dimensions, &self.template)?
                                .ok_or_else(|| io::Error::other("viewport too small"))?;
                            client.set_submission_deadline(Some(startup_deadline));
                            match (rejoin, attempt.context.clone()) {
                                (Some(runtime), context) => crate::workbench_client::rejoin_local(
                                    client,
                                    geometry,
                                    runtime,
                                    context,
                                    attempt.member.clone(),
                                ),
                                (None, Some(context)) => {
                                    crate::workbench_client::start_target(client, context, geometry)
                                }
                                (None, None) => crate::workbench_client::start(client, geometry),
                            }
                        })();
                        match candidate {
                            Ok(session) => {
                                self.candidate = Some(Candidate {
                                    session,
                                    targeted: attempt.context.is_some(),
                                    deadline: startup_deadline,
                                })
                            }
                            Err(_) => self.fail_selection(view, "failed"),
                        }
                    }
                    Err(_) => self.fail_selection(view, "failed"),
                }
            }
            change.redraw = true;
        }
        if self.attempt.is_none()
            && let Some(queued) = self.queued.take()
        {
            if now >= queued.deadline {
                self.fail_selection(view, "failed");
            } else if self
                .selection_scope
                .is_some_and(|scope| scope.origin == SelectionOrigin::Direct)
                && let Destination::Startup(Some(target)) = &queued.destination
                // Reuse this Session's per-location tab/panel memory. One accepted
                // transition settles before the latest queued intent is admitted.
                && let Some(admission) = navigate_within_session(surface.active(), target)
            {
                match admission {
                    ContextNavigationAdmission::Current => self.finish_selection(view),
                    ContextNavigationAdmission::Admitted => {
                        before_switch(surface.active());
                        self.finish_selection(view);
                    }
                    ContextNavigationAdmission::Busy => self.queued = Some(queued),
                    ContextNavigationAdmission::Unavailable => self.fail_selection(view, "failed"),
                }
            } else if let Destination::VerifiedAgent(target) = &queued.destination {
                match surface.active().navigate_agent(target) {
                    ContextNavigationAdmission::Current => self.finish_selection(view),
                    ContextNavigationAdmission::Admitted => {
                        before_switch(surface.active());
                        self.finish_selection(view);
                    }
                    ContextNavigationAdmission::Busy => self.queued = Some(queued),
                    ContextNavigationAdmission::Unavailable => self.fail_selection(view, "failed"),
                }
            } else if let Destination::Rejoin {
                context,
                member,
                start,
            } = &queued.destination
            {
                let (context, member, start, deadline) =
                    (context.clone(), member.clone(), *start, queued.deadline);
                match self
                    .local_runtime
                    .clone()
                    .ok_or_else(|| io::Error::other("no local Session"))
                    .and_then(|runtime| {
                        let cancel = Arc::new(OwnedCancellation::new()?);
                        let worker_cancel = cancel.clone();
                        let (task, result) = spawn_attempt(self.wakeup.clone(), move || {
                            rejoin(&runtime, deadline, start, &worker_cancel)
                        })?;
                        Ok((cancel, task, result))
                    }) {
                    Ok((cancel, task, result)) => {
                        self.attempt = Some(Attempt {
                            context,
                            member,
                            cancel,
                            task,
                            result,
                        })
                    }
                    Err(_) => self.fail_selection(view, "failed"),
                }
            } else if let Some(connection) = self.local_source(surface) {
                let Destination::Startup(context) = queued.destination else {
                    unreachable!("verified Agent and rejoin destinations start no selection here");
                };
                let direct_agent = self
                    .selection_scope
                    .filter(|scope| scope.origin == SelectionOrigin::Direct)
                    .and_then(|_| match &context {
                        Some(ClientStartupTarget::Agent(target)) => Some(target.clone()),
                        _ => None,
                    });
                match OwnedCancellation::new().and_then(|cancel| {
                    let cancel = Arc::new(cancel);
                    let worker_cancel = cancel.clone();
                    let (task, result) = spawn_attempt(self.wakeup.clone(), move || {
                        let mut client = connection
                            .reconnect(queued.deadline, worker_cancel.borrow())
                            .map_err(io::Error::other)?;
                        if let Some(target) = direct_agent {
                            let snapshot = crate::machine_observation::snapshot(
                                &mut client,
                                queued.deadline,
                                worker_cancel.borrow(),
                            )
                            .map_err(|()| {
                                io::Error::other("Agent selection snapshot unavailable")
                            })?;
                            crate::machine_agents::verify(
                                &mut client,
                                &snapshot,
                                &target,
                                queued.deadline,
                                worker_cancel.borrow(),
                            )
                            .map_err(|()| io::Error::other("Agent selection is stale"))?;
                            Ok(PreparedSelection::Agent {
                                target,
                                deadline: queued.deadline,
                            })
                        } else {
                            Ok(PreparedSelection::Connection(client))
                        }
                    })?;
                    Ok((cancel, task, result))
                }) {
                    Ok((cancel, task, result)) => {
                        self.attempt = Some(Attempt {
                            context,
                            member: None,
                            cancel,
                            task,
                            result,
                        })
                    }
                    Err(_) => self.fail_selection(view, "failed"),
                }
            } else {
                self.fail_selection(view, "failed");
            }
            change.redraw |= self.queued.is_none();
        }
        // A login asked for on Settings › Machines may ask while no selection waits.
        let waiting = self.settings.login().cloned();
        self.discovery.wait_for(waiting.as_ref());
        if let Some(mut candidate) = self.candidate.take() {
            candidate.session.tick();
            let drawable = candidate.session.startup_draw_ready();
            // A reconnect nobody asked for replaces the surface only once nothing else holds the
            // keyboard, so a picker, overlay or menu the person has open stays.
            let waits = self.reattach && view.login_notice_held(surface.active());
            let failed = (now >= candidate.deadline && !(drawable && waits))
                || (!drawable
                    && matches!(
                        candidate.session.status(),
                        TerminalStatus::Unavailable | TerminalStatus::OutcomeUnknown
                    ));
            if !(self.reattach || self.selection_current(view)) {
                self.selection_scope = None;
                change.redraw = true;
                self.retire(Box::new(candidate.session));
            } else if failed {
                self.fail_selection(view, "failed");
                change.redraw = true;
                self.retire(Box::new(candidate.session));
            } else if drawable && !waits {
                // A targeted connection keeps the frames the surface on screen retained.
                if candidate.targeted
                    && let Some(bank) = surface.active().retained_frame_bank()
                {
                    candidate.session.inherit_retained_frame_bank(bank);
                }
                candidate
                    .session
                    .configure_agent_notifications(0, self.template.notifications.policy());
                // The local surface that comes back keeps offering updates.
                if self.reattach
                    && let Some(updater) = surface.active().take_updater()
                {
                    candidate.session.host_mut().offer_updates(updater);
                }
                self.install(candidate.session, surface, view, dimensions, before_switch);
                change.switched = true;
            } else {
                self.candidate = Some(candidate);
            }
        }
        change.redraw |= surface.active().set_rejoining(self.reattaching());
        let busy = self.selection_current(view)
            && (self.attempt.is_some() || self.candidate.is_some() || self.queued.is_some());
        change.redraw |= busy != view.machines.busy || change.switched;
        view.machines.busy = busy;
        // The Client's own tick replays held keys before this tick retries the navigation, so it
        // learns here that a newer destination still waits.
        surface
            .active()
            .observe_direct_navigation(self.direct_navigation(view));
        change
    }

    /// The Context the user's current sidebar selection still has to reach through this
    /// Session's Client: queued behind that Client's switch or read, or an Agent row in
    /// verification.
    fn direct_navigation(&self, view: &ClientView) -> Option<&ClientContextTarget> {
        if !self
            .selection_scope
            .is_some_and(|scope| scope.origin == SelectionOrigin::Direct)
            || !self.selection_current(view)
        {
            return None;
        }
        match (&self.queued, &self.attempt) {
            (Some(queued), _) => match &queued.destination {
                Destination::Startup(target) => target.as_ref()?.context(),
                Destination::VerifiedAgent(target) => Some(target.destination()),
                Destination::Rejoin { .. } => None,
            },
            (None, Some(attempt)) => attempt.context.as_ref()?.context(),
            (None, None) => None,
        }
    }
    /// Takes the catalog `catalog`; true when the picker changed.
    fn refresh_catalog(
        &mut self,
        catalog: Result<crate::machines::Catalog, crate::machines::Error>,
        view: &mut ClientView,
    ) -> bool {
        let before = view.machines.clone();
        match catalog {
            Ok(catalog) => {
                self.profiles = catalog.profiles;
                self.discovery
                    .reconcile(&self.profiles, Some(catalog.revision), Instant::now());
                view.machines.replace(&self.profiles);
                if view.machines.error == Some("catalog") {
                    view.machines.error = None;
                }
            }
            Err(_) => {
                self.discovery.reconcile(&[], None, Instant::now());
                view.machines.replace(&[]);
                view.machines.error = Some("catalog");
            }
        }
        view.machines != before
    }
    fn local_source(&self, surface: &mut SurfaceSlot<'_>) -> Option<Connection> {
        let (origin, clock) = surface.active().machine_source()?;
        Some(Connection::from_origin(origin, clock))
    }
    /// Presents `next`, a new Client of this computer's Session, in place of the one on screen,
    /// which retires.
    fn install(
        &mut self,
        next: WorkbenchClient,
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        dimensions: WindowDimensions,
        before_switch: &mut dyn FnMut(&mut dyn crate::terminal_input::TerminalInputPort),
    ) {
        // Retain the picker catalog, host capture truth and what the host terminal settled; all
        // per-Session navigation stays with its surface.
        before_switch(surface.active());
        let focus = surface.active().suspend_machine();
        let mut next: Box<dyn TerminalSurface> = Box::new(next);
        next.resume_machine(focus);
        let mut picker = view.machines.clone();
        picker.reset_agent_attention_read();
        picker.observe_focus(
            Choice::Local,
            active_context(next.as_ref()),
            focused_member(next.as_ref()),
        );
        picker.open = false;
        picker.busy = false;
        picker.error = None;
        picker.cancel_selection();
        self.selection_scope = None;
        let mut next_view = self.template.clone();
        next_view.resize(dimensions.columns);
        let mut old_view = std::mem::replace(view, next_view);
        view.inherit_host_terminal(&old_view);
        view.settle_pointer_released(old_view.pointer_released());
        view.machines = picker;
        // The Session switcher belongs to this TUI's Session, and a one-time hint and what the
        // sidebar's rows show to this TUI, not to one surface.
        view.sessions = std::mem::take(&mut old_view.sessions);
        view.one_time_hints = old_view.one_time_hints;
        view.sidebar_rows = old_view.sidebar_rows;
        let old = surface.replace(next);
        self.retire(old);
    }
}

fn report_selection_failure(view: &mut ClientView, error: &'static str) {
    if view.machines.direct_selection_pending() {
        view.workspace_navigation_unavailable();
    }
    view.machines.selection_failed(error);
}

/// Navigates this Session to a Workspace or to a main Agent row's terminal; any other startup
/// target needs more than this Session's own navigation and is left alone.
fn navigate_within_session(
    surface: &mut dyn TerminalSurface,
    target: &ClientStartupTarget,
) -> Option<ContextNavigationAdmission> {
    match target {
        ClientStartupTarget::Context(context) => Some(surface.navigate_context(context)),
        ClientStartupTarget::MainTerminal(context, member) => {
            Some(surface.navigate_main_terminal(context, member))
        }
        _ => None,
    }
}

fn navigation(surface: &dyn TerminalSurface) -> Vec<Context> {
    surface
        .view()
        .map_or_else(Vec::new, |native| native.machine_contexts())
}
fn active_context(surface: &dyn TerminalSurface) -> Option<ClientContextTarget> {
    surface.view()?.active_context_target()
}

fn focused_member(
    surface: &dyn TerminalSurface,
) -> Option<crate::workbench_client::ClientMemberTarget> {
    let native = surface.view()?;
    native.focused_member()
}

#[cfg(test)]
mod tests;
