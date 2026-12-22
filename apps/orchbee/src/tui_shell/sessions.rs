//! The TUI's Session switcher at work: reads this computer's Sessions and their Agents, at once
//! when the switcher opens and otherwise every second and a half, carries out the changes it asks
//! for, and moves this TUI to another Session, starting it when it is stopped. The Session it
//! leaves keeps running, and the old surface stays on screen until the new one can draw; a switch
//! that fails leaves it there. A switch abandoned on its way stops again a Session it started, once
//! nothing shows that Session or opens it; the stopped page's Start, whose point is starting its
//! Session, keeps the Session it started.

use super::{SurfaceSlot, TerminalSurface, machines, terminal_geometry};
use crate::{
    background_thread::BackgroundThread,
    client_view::{
        ClientView, Notice,
        sessions::{Agent, AgentOpening, Answer, Machine, Request, Row, RowState},
    },
    local_activation::StartedSession,
    session_control::{SessionAgent, StopWatch, Unwatched, switcher},
    terminal_device::WindowDimensions,
    workbench_client::{StartupDirectory, TerminalStatus, UiWakeup, WorkbenchClient},
};
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{CheckpointRestoreNotice, SessionLabel, SessionName};
use std::{
    io,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

/// How often the Sessions are read again, as the desktop window's sessions process reads them: the
/// switcher marks a Session in the background whose Agent asks for the person, and a notification
/// names this TUI's Session only while two or more exist.
const READ_EVERY: Duration = Duration::from_millis(1500);
/// How long a switch may take, from starting the Session to the first frame it can show.
const SWITCH: Duration = Duration::from_secs(30);

/// One background step and the value it ends with.
struct Job<T> {
    task: BackgroundThread,
    result: mpsc::Receiver<T>,
}

impl<T: Send + 'static> Job<T> {
    /// Delivers the value before waking the loop, which has no other reason to look soon.
    fn spawn(
        name: &str,
        wakeup: UiWakeup,
        body: impl FnOnce() -> T + Send + 'static,
    ) -> io::Result<Self> {
        let (sender, result) = mpsc::sync_channel(1);
        let task = BackgroundThread::spawn(name, move || {
            // An abandoned step's owner may already have dropped the receiver.
            let _delivered = sender.send(body());
            wakeup.signal();
        })?;
        Ok(Self { task, result })
    }
}

impl<T> Job<T> {
    /// The value once the step ended, or `Some(None)` when it ended without one.
    fn settled(&self) -> Option<Option<T>> {
        match self.result.try_recv() {
            Ok(value) => Some(Some(value)),
            Err(mpsc::TryRecvError::Empty) => None,
            Err(mpsc::TryRecvError::Disconnected) => Some(None),
        }
    }
}

/// Ends a stop's wait once this TUI leaves, which then waits for nothing longer than its exit
/// allows.
#[derive(Clone, Default)]
struct Leaving(Arc<AtomicBool>);

impl StopWatch for Leaving {
    fn interrupted(&mut self) -> bool {
        self.0.load(Ordering::Acquire)
    }
    fn wake(&self) -> Option<LocalIo<'_>> {
        None
    }
}

/// A switch on its way.
struct Switch {
    /// The switcher's request, which it answers or abandons.
    request: Request,
    name: SessionName,
    deadline: Instant,
    stage: Stage,
}

enum Stage {
    /// The Session starts, or this TUI joins the Server it runs.
    Starting(Job<Option<StartedSession>>),
    /// Its Client prepares the first frame.
    Opening(Opened),
}

struct Opened {
    client: Box<WorkbenchClient>,
    /// What the Session's restore reported, for the new view to say.
    notice: Option<Notice>,
    /// Whether this switch started the Session's Server.
    spawned: bool,
}

/// What one pass changed.
#[derive(Default)]
pub(super) struct Change {
    pub(super) redraw: bool,
    /// Another Session's surface and view replaced the ones on screen.
    pub(super) switched: bool,
}

pub(super) struct Sessions {
    /// The view this TUI started with, which a switched Session's view starts from.
    template: ClientView,
    wakeup: UiWakeup,
    read: Option<Job<Vec<switcher::Row>>>,
    next_read: Instant,
    /// Whether the switcher wanted the Sessions at the last pass, so a menu that opens reads them
    /// at once.
    wanted: bool,
    changes: Vec<(Request, Job<switcher::Answer>)>,
    switch: Option<Switch>,
    /// Steps nobody waits for any more, kept until they end.
    abandoned: Vec<BackgroundThread>,
    /// The starts of abandoned switches, kept until they end to learn whether they started their
    /// Session.
    starts: Vec<(SessionName, Job<Option<StartedSession>>)>,
    /// The Sessions abandoned switches started, which stop once nothing shows or opens them.
    unwanted: Vec<SessionName>,
    /// The surfaces and machine managers of the Sessions this TUI left, until they have stopped.
    retired_surfaces: Vec<Box<dyn TerminalSurface>>,
    retired_machines: Vec<machines::Manager>,
    leaving: Leaving,
}

impl Sessions {
    /// The switcher of this TUI's Session, offered where the Session is known.
    pub(super) fn new(view: &mut ClientView, wakeup: UiWakeup) -> Self {
        let current = crate::local_activation::target_session_name();
        view.sessions = crate::client_view::sessions::Switcher::new(
            current.is_some(),
            current.map_or_else(String::new, |name| name.as_str().to_owned()),
        );
        Self {
            template: view.clone(),
            wakeup,
            read: None,
            next_read: Instant::now(),
            wanted: false,
            changes: Vec::new(),
            switch: None,
            abandoned: Vec::new(),
            starts: Vec::new(),
            unwanted: Vec::new(),
            retired_surfaces: Vec::new(),
            retired_machines: Vec::new(),
            leaving: Leaving::default(),
        }
    }

    /// One loop pass: takes the switcher's request, settles the steps that ended, and shows the
    /// Session a switch reached once its first frame is ready.
    pub(super) fn tick(
        &mut self,
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        machines: &mut Option<machines::Manager>,
        dimensions: WindowDimensions,
        now: Instant,
        before_switch: &mut dyn FnMut(&mut dyn crate::terminal_input::TerminalInputPort),
    ) -> Change {
        let mut change = Change::default();
        // Observing an elapsed deadline never waits: release what has ended.
        self.retired_surfaces
            .retain_mut(|retired| retired.stop_before(now).is_err());
        self.retired_machines
            .retain_mut(|retired| retired.stop_before(now).is_err());
        self.abandoned.retain(|task| !task.is_finished());
        if let Some(request) = view.sessions.take_request() {
            change.redraw = true;
            match &request {
                Request::Switch(name) => {
                    let name = name.clone();
                    self.begin_switch(request, &name, view, now);
                }
                Request::Open(opening) => {
                    let name = opening.session.clone();
                    self.begin_switch(request, &name, view, now);
                }
                Request::Start => {
                    let current = view.sessions.current().to_owned();
                    self.begin_switch(request, &current, view, now);
                }
                _ => self.begin_change(request, view),
            }
        }
        if let Some(switch) = self.switch.take() {
            let opened = self.advance(switch, view, dimensions, now);
            // A switch that ended changed what the switcher shows.
            change.redraw |= self.switch.is_none();
            if let Some((name, opened, opening)) = opened {
                self.install(
                    (name, opened),
                    surface,
                    view,
                    machines,
                    dimensions,
                    before_switch,
                );
                // The Agent a notification card announced opens in its Session once it shows.
                if let Some(opening) = opening {
                    surface
                        .active()
                        .open_session_agent(&opening.physical, &opening.agent);
                }
                self.next_read = now;
                change.switched = true;
            }
        }
        self.stop_unwanted(view);
        let mut index = 0;
        while let Some((_, job)) = self.changes.get(index) {
            let Some(answer) = job.settled() else {
                index += 1;
                continue;
            };
            let (request, _) = self.changes.remove(index);
            view.sessions.answer(
                &request,
                answer.map_or(Answer::Failed, |answer| answer_for(&request, answer)),
            );
            // A change shows in the list at once, not at the next reading.
            self.next_read = now;
            change.redraw = true;
        }
        // The Session this TUI shows lost its Server. Once a reading finds it stopped, its page
        // stands in for its terminals until a Server serves it again or its Start opens it.
        let lost = view.sessions.offered()
            && surface.active().local_runtime().is_some()
            && !surface.active().reusable_machine();
        if !lost {
            change.redraw |= view.sessions.set_stopped(false);
        }
        let wanted = view.sessions.wants_rows() || (lost && !view.sessions.stopped());
        if wanted && !self.wanted {
            self.next_read = now;
        }
        self.wanted = wanted;
        if let Some(rows) = self.read.as_ref().and_then(Job::settled) {
            self.read = None;
            let mut interrupted = false;
            if let Some(rows) = rows {
                interrupted = rows.iter().any(|row| {
                    row.interrupted && row.name.eq_ignore_ascii_case(view.sessions.current())
                });
                change.redraw |= view
                    .sessions
                    .replace_rows(rows.into_iter().map(row_for).collect());
            }
            // One whose Server ended without a stop is started again by this TUI itself, so its page
            // shows only once that failed.
            let returning = interrupted
                && surface
                    .active()
                    .view()
                    .is_some_and(|native| native.rejoining());
            if lost && !returning && view.sessions.current_state() == Some(RowState::Stopped) {
                change.redraw |= view.sessions.set_stopped(true);
            }
        }
        change.redraw |= view
            .sessions
            .observe_notifications(view.notifications.policy(), now);
        if view.sessions.offered() && self.read.is_none() && now >= self.next_read {
            self.next_read = now + READ_EVERY;
            self.read =
                Job::spawn("orchbee-session-read", self.wakeup.clone(), switcher::rows).ok();
        }
        change
    }

    fn begin_switch(&mut self, request: Request, name: &str, view: &mut ClientView, now: Instant) {
        if let Some(switch) = self.switch.take() {
            // A stopped page's Start that another switch replaced no longer runs.
            if switch.request != request {
                view.sessions.answer(&switch.request, Answer::Unknown);
            }
            self.abandon(switch);
        }
        let Ok(name) = SessionName::parse(name) else {
            refuse(view, &request, Answer::Failed);
            return;
        };
        // A TUI in a terminal of that Session could select its own terminal there.
        match crate::local_activation::inside_session_named(&name) {
            Ok(false) => {}
            Ok(true) => {
                refuse(view, &request, Answer::HostsThisTui);
                return;
            }
            Err(_) => {
                refuse(view, &request, Answer::Failed);
                return;
            }
        }
        let deadline = now + SWITCH;
        let target = name.clone();
        match Job::spawn("orchbee-session-switch", self.wakeup.clone(), move || {
            crate::local_activation::activate_switched_session(&target, deadline).ok()
        }) {
            Ok(job) => {
                self.switch = Some(Switch {
                    request,
                    name,
                    deadline,
                    stage: Stage::Starting(job),
                });
            }
            Err(_) => refuse(view, &request, Answer::Failed),
        }
    }

    fn begin_change(&mut self, request: Request, view: &mut ClientView) {
        let Some(intent) = intent_for(&request) else {
            view.sessions.answer(&request, Answer::Failed);
            return;
        };
        let mut leaving = self.leaving.clone();
        match Job::spawn("orchbee-session-change", self.wakeup.clone(), move || {
            switcher::carry(intent, &mut leaving)
        }) {
            Ok(job) => self.changes.push((request, job)),
            Err(_) => view.sessions.answer(&request, Answer::Failed),
        }
    }

    /// Moves a switch one step on; the Client it opened once its first frame is ready, with the
    /// Agent to open there. A switch the switcher no longer waits for is abandoned, and one that
    /// fails says so.
    fn advance(
        &mut self,
        mut switch: Switch,
        view: &mut ClientView,
        dimensions: WindowDimensions,
        now: Instant,
    ) -> Option<(SessionName, Opened, Option<Box<AgentOpening>>)> {
        if !view.sessions.awaits(&switch.request) {
            self.abandon(switch);
            return None;
        }
        match switch.stage {
            Stage::Starting(job) => match job.settled() {
                None => {
                    switch.stage = Stage::Starting(job);
                    self.switch = Some(switch);
                }
                Some(Some(Some(started))) => {
                    match open(started, dimensions, view, switch.deadline) {
                        Ok(opened) => {
                            switch.stage = Stage::Opening(opened);
                            self.switch = Some(switch);
                        }
                        Err(_) => refuse(view, &switch.request, Answer::Failed),
                    }
                }
                // The start failed, or its step ended without saying how.
                Some(Some(None) | None) => refuse(view, &switch.request, Answer::Failed),
            },
            Stage::Opening(mut opened) => {
                if opened.client.startup_draw_ready() {
                    opened.client.finish_startup();
                    view.sessions.answer(&switch.request, Answer::Done);
                    let opening = match switch.request {
                        Request::Open(opening) => Some(opening),
                        _ => None,
                    };
                    return Some((switch.name, opened, opening));
                }
                if now >= switch.deadline
                    || matches!(
                        opened.client.status(),
                        TerminalStatus::Unavailable | TerminalStatus::OutcomeUnknown
                    )
                {
                    self.retire(opened.client);
                    refuse(view, &switch.request, Answer::Failed);
                } else {
                    switch.stage = Stage::Opening(opened);
                    self.switch = Some(switch);
                }
            }
        }
        None
    }

    /// Shows the Session `name` in place of everything on screen: its surface, a view from the
    /// one this TUI started with, and machines of its own. Every later start, route and command of
    /// this process selects that Session.
    fn install(
        &mut self,
        (name, opened): (SessionName, Opened),
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        machines: &mut Option<machines::Manager>,
        dimensions: WindowDimensions,
        before_switch: &mut dyn FnMut(&mut dyn crate::terminal_input::TerminalInputPort),
    ) {
        let Opened {
            mut client, notice, ..
        } = opened;
        before_switch(surface.active());
        let focus = surface.active().suspend_machine();
        client.resume_machine(focus);
        if let Some(updater) = surface.active().take_updater() {
            client.host_mut().offer_updates(updater);
        }
        crate::local_activation::reselect_session(name.clone());
        let mut next = view.for_switched_session(&self.template, name.as_str().to_owned());
        next.resize(dimensions.columns);
        *view = next;
        let old = surface.replace(client);
        self.retire(old);
        if let Some(mut old) = machines.take() {
            old.request_stop();
            self.retired_machines.push(old);
            *machines = Some(machines::Manager::new(view, self.wakeup.clone()));
        }
        if let Some(notice) = notice {
            view.startup_notice(notice);
        }
    }

    /// Drops a switch nobody waits for. A Session it started stops again, unless the stopped
    /// page's Start began it to start that Session.
    fn abandon(&mut self, switch: Switch) {
        let restores = !matches!(switch.request, Request::Start);
        match switch.stage {
            Stage::Starting(job) if restores => self.starts.push((switch.name, job)),
            Stage::Starting(job) => self.abandoned.push(job.task),
            Stage::Opening(opened) => {
                if restores && opened.spawned {
                    self.unwanted.push(switch.name);
                }
                self.retire(opened.client);
            }
        }
    }

    /// Stops each Session an abandoned switch started once this TUI does not show it and no switch
    /// on its way opens it. One this TUI shows again is wanted.
    fn stop_unwanted(&mut self, view: &ClientView) {
        let mut index = 0;
        while let Some((_, job)) = self.starts.get(index) {
            let Some(started) = job.settled() else {
                index += 1;
                continue;
            };
            let (name, _) = self.starts.remove(index);
            if started.flatten().is_some_and(|started| started.spawned) {
                self.unwanted.push(name);
            }
        }
        let shown = SessionName::parse(view.sessions.current()).ok();
        let opening = self.switch.as_ref().map(|switch| switch.name.clone());
        for name in std::mem::take(&mut self.unwanted) {
            if shown.as_ref() == Some(&name) {
                continue;
            }
            if opening.as_ref() == Some(&name) {
                self.unwanted.push(name);
            } else {
                self.stop(name);
            }
        }
    }

    /// Stops `name` on a thread of its own that nothing interrupts but the stop's deadline, so the
    /// request still goes out while this TUI exits.
    fn stop(&mut self, name: SessionName) {
        if let Ok(task) = BackgroundThread::spawn("orchbee-session-unwanted", move || {
            switcher::carry(switcher::Intent::Stop(name), &mut Unwatched);
        }) {
            self.abandoned.push(task);
        }
    }

    fn retire(&mut self, mut surface: Box<dyn TerminalSurface>) {
        surface.request_stop();
        self.retired_surfaces.push(surface);
    }

    /// Exit: asks every step and retired owner to stop, waiting for none.
    pub(super) fn request_stop(&mut self) {
        self.leaving.0.store(true, Ordering::Release);
        if let Some(switch) = self.switch.take() {
            self.abandon(switch);
        }
        // Nothing opens another Session from here on, so a Session an abandoned switch started
        // stops as soon as its start ends.
        for (name, Job { task, result }) in std::mem::take(&mut self.starts) {
            self.abandoned.push(task);
            if let Ok(waiter) = BackgroundThread::spawn("orchbee-session-unwanted", move || {
                if result
                    .recv()
                    .ok()
                    .flatten()
                    .is_some_and(|started| started.spawned)
                {
                    switcher::carry(switcher::Intent::Stop(name), &mut Unwatched);
                }
            }) {
                self.abandoned.push(waiter);
            }
        }
        for name in std::mem::take(&mut self.unwanted) {
            self.stop(name);
        }
        for surface in &mut self.retired_surfaces {
            surface.request_stop();
        }
        for machines in &mut self.retired_machines {
            machines.request_stop();
        }
    }

    /// Process exit: observes every step and retired owner against one deadline.
    pub(super) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        let read = self
            .read
            .as_mut()
            .map_or(Ok(()), |job| job.task.join_before(deadline));
        let changes = self
            .changes
            .iter_mut()
            .map(|(_, job)| job.task.join_before(deadline))
            .fold(Ok(()), io::Result::and);
        let abandoned = self
            .abandoned
            .iter_mut()
            .map(|task| task.join_before(deadline))
            .fold(Ok(()), io::Result::and);
        let surfaces = self
            .retired_surfaces
            .iter_mut()
            .map(|surface| surface.stop_before(deadline))
            .fold(Ok(()), io::Result::and);
        let machines = self
            .retired_machines
            .iter_mut()
            .map(|machines| machines.stop_before(deadline))
            .fold(Ok(()), io::Result::and);
        read.and(changes).and(abandoned).and(surfaces).and(machines)
    }
}

/// The Client of the Session a switch started, opening what the Session holds as a later
/// desktop document does: a Session holding no Workspace shows the no-Workspace entry.
fn open(
    started: StartedSession,
    dimensions: WindowDimensions,
    view: &ClientView,
    deadline: Instant,
) -> io::Result<Opened> {
    let geometry = terminal_geometry(dimensions, view)?
        .ok_or_else(|| io::Error::other("viewport too small to present a terminal panel"))?;
    let mut client = started.client;
    client.set_submission_deadline(Some(deadline));
    let client = crate::workbench_client::start_local(
        client,
        geometry,
        &started.runtime_directory,
        StartupDirectory::without_workspace(),
    )?;
    Ok(Opened {
        client: Box::new(client),
        notice: started.restore_notice.map(|notice| match notice {
            CheckpointRestoreNotice::Recovered => Notice::CheckpointRecovered,
            CheckpointRestoreNotice::Empty => Notice::CheckpointEmpty,
        }),
        spawned: started.spawned,
    })
}

/// A switch that did not happen leaves this Session on screen and says why.
fn refuse(view: &mut ClientView, request: &Request, answer: Answer) {
    view.sessions.answer(request, answer);
    view.session_switch_refused(answer == Answer::HostsThisTui);
}

fn intent_for(request: &Request) -> Option<switcher::Intent> {
    let name = |name: &str| SessionName::parse(name).ok();
    let label = |label: &Option<String>| match label {
        None => Some(None),
        Some(label) => SessionLabel::parse(label).map(Some),
    };
    Some(match request {
        Request::Create {
            name: new,
            label: typed,
            copy,
        } => switcher::Intent::Create {
            name: name(new)?,
            label: label(typed)?,
            copy: match copy {
                None => None,
                Some(copy) => Some(name(copy)?),
            },
        },
        Request::Rename {
            name: renamed,
            label: typed,
        } => switcher::Intent::Rename {
            name: name(renamed)?,
            label: label(typed)?,
        },
        Request::Stop(stopped) => switcher::Intent::Stop(name(stopped)?),
        Request::Delete(deleted) => switcher::Intent::Delete(name(deleted)?),
        Request::Switch(_) | Request::Open(_) | Request::Start => return None,
    })
}

/// The switcher's answer for how a change ended: a taken name, a running Session a deletion
/// refused, and a wait that ended before the change did have their own.
fn answer_for(request: &Request, answer: switcher::Answer) -> Answer {
    match (answer.outcome, answer.reason) {
        (switcher::Outcome::Done, _) => Answer::Done,
        (switcher::Outcome::Refused, Some("exists")) => Answer::Taken,
        (switcher::Outcome::Refused, Some("in-use")) if matches!(request, Request::Delete(_)) => {
            Answer::Running
        }
        (_, Some("timed-out" | "interrupted" | "cancelled")) => Answer::Unknown,
        _ => Answer::Failed,
    }
}

fn row_for(row: switcher::Row) -> Row {
    Row {
        name: row.name,
        label: row.label,
        state: match row.state {
            switcher::RowState::Running => RowState::Running,
            switcher::RowState::Starting => RowState::Starting,
            switcher::RowState::Stopping => RowState::Stopping,
            switcher::RowState::Stopped => RowState::Stopped,
        },
        terminals: row.terminals,
        agents: row
            .agents
            .unwrap_or_default()
            .into_iter()
            .filter_map(agent_for)
            .collect(),
        machines: row
            .machines
            .unwrap_or_default()
            .into_iter()
            .map(|machine| Machine {
                machine: machine.machine,
                terminals: machine.terminals,
                reachable: machine.reachable,
            })
            .collect(),
    }
}

fn agent_for(agent: SessionAgent) -> Option<Agent> {
    Some(Agent {
        presentation_id: agent.presentation_id,
        generation: agent.generation,
        host_epoch: agent.host_epoch,
        host_terminal_id: agent.host_terminal_id,
        sequence: agent.sequence.parse().ok()?,
        agent: agent.agent,
        state: agent.state,
        completion: agent.completion,
        workspace: agent.workspace,
        tab: agent.tab,
        panel: agent.panel,
        child: agent.child,
    })
}
