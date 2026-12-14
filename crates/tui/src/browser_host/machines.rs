//! The machine sidebar's feed over the page: what the native Client reads of this computer's
//! Session to list its Workspaces, their Agents and the Agents' sub-agents, read here from the
//! Session the page plays, and the sidebar's selections, which navigate within that Session. The
//! page answers each read before it returns, so the feed reads on the interface's own turn, where
//! the native Client's observation jobs read on threads of their own; the reads, their schedule and
//! what the sidebar takes from them are the native Client's.

mod feed;

use super::observation::PageObservation;
use super::page::{Page, PageStream};
use crate::client_context::ClientContextTarget;
use crate::client_view::ClientView;
use crate::machine_agents::checkpoint::{Checkpoint as Agents, Target};
use crate::machine_observation::port::snapshot;
use crate::machine_observation::schedule::{READ_TIMEOUT, retry_after};
use crate::machine_picker::{Choice, SelectionOrigin, SelectionScope};
use crate::machine_spaces::checkpoint::Checkpoint as Spaces;
use crate::machine_spaces::read::GitDemand;
use crate::startup_directory::ClientStartupTarget;
use crate::terminal_input::TerminalInputPort;
use crate::time::Clock;
use crate::tui_capabilities::Capability;
use crate::workbench_client::composition::WorkbenchClient;
use crate::workbench_client::ui::ContextNavigationAdmission;
use feed::{Feed, Read};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    MAXIMUM_CLIENT_ATTENTION_SESSIONS, StreamMode, WorkbenchWorkspaceId,
};
use std::{cell::Cell, collections::BTreeSet, convert::Infallible, rc::Rc, time::Duration};

/// How long a sidebar selection may wait for the Client to take it, as on the native Client.
const SELECTION_TIMEOUT: Duration = Duration::from_secs(60);
/// How often the picker's list of the Session's Workspaces refreshes, as on the native Client.
const LOCAL_REFRESH: Duration = Duration::from_secs(1);

/// The sidebar's machine feed over the page's Session, and the selection the Client still has to
/// take.
pub(super) struct Machines {
    page: Rc<dyn Page>,
    clock: Clock,
    /// The lanes' count, which numbers the feed's requests.
    minted: Rc<Cell<u128>>,
    /// The Session's changes, which ask for fresh checkpoints; `None` until the page serves them.
    changes: Option<Box<dyn PageStream>>,
    /// When to ask the page for its changes again, after it served none.
    changes_retry: Option<Instant>,
    changes_failures: u8,
    /// The Session's Agents; their terminals' titles change without a change of the Session, so
    /// the feed samples them.
    agents: Feed<Agents, Infallible>,
    /// The Session's Workspaces while the sidebar shows them, sampling Git while it shows Git.
    spaces: Option<Feed<Spaces, BTreeSet<WorkbenchWorkspaceId>>>,
    space_git: Option<bool>,
    /// When the picker's list of the Session's Workspaces refreshes next.
    refresh: Instant,
    selection_scope: Option<SelectionScope>,
    queued: Option<Queued>,
}

/// A selection waiting for the Client to take it.
struct Queued {
    destination: Destination,
    deadline: Instant,
}

enum Destination {
    /// Where the person chose to go.
    Startup(ClientStartupTarget),
    /// An Agent row's terminal, which still ran its Agent when the feed checked.
    VerifiedAgent(Box<Target>),
}

impl Machines {
    /// The feed over the Session `page` plays, whose requests the lanes' count `minted` numbers.
    /// The page supplies its saved machines for display. Its Session handles all requests.
    pub(super) fn new(
        page: Rc<dyn Page>,
        minted: Rc<Cell<u128>>,
        clock: Clock,
        view: &mut ClientView,
        profiles: &[crate::machines::Profile],
    ) -> Self {
        view.machines.available = true;
        view.machines.replace(profiles);
        let now = clock.now();
        Self {
            page,
            clock,
            minted,
            changes: None,
            changes_retry: None,
            changes_failures: 0,
            agents: Feed::new(true, now),
            spaces: None,
            space_git: None,
            refresh: now,
            selection_scope: None,
            queued: None,
        }
    }

    /// One turn's machine work between the step's advance and its present, as the native shell
    /// does it: the sidebar's facts from the Client's view and from the Session's checkpoints, then
    /// the selection the person made. `release` drops what the step held for the Client before a
    /// navigation the Client admitted. True when the next frame changed.
    pub(super) fn tick(
        &mut self,
        client: &mut WorkbenchClient<()>,
        view: &mut ClientView,
        now: Instant,
        release: &mut dyn FnMut(&mut dyn TerminalInputPort),
    ) -> bool {
        let mut redraw = self.observe_client(client, view, now);
        redraw |= self.observe_session(client, view, now);
        redraw |= self.select(client, view, now, release);
        redraw
    }

    /// The sidebar's facts that the Client's own view holds.
    fn observe_client(
        &mut self,
        client: &WorkbenchClient<()>,
        view: &mut ClientView,
        now: Instant,
    ) -> bool {
        let native = client.view();
        let mut redraw = false;
        if now >= self.refresh && view.capabilities().supports(Capability::SavedMachines) {
            self.refresh = now + LOCAL_REFRESH;
            redraw |= view.machines.observe_local(native.machine_contexts());
        }
        redraw |= view.machines.observe_focus(
            Choice::Local,
            native.active_context_target(),
            native.focused_member(),
        );
        // Command admission and validated snapshots already turn the interface. Navigation changes
        // paint without waiting for the metadata reads.
        redraw |= view
            .machines
            .observe_native_navigation(Choice::Local, native.sidebar_navigation());
        redraw
    }

    /// The sidebar's facts that the Session's checkpoints hold.
    fn observe_session(
        &mut self,
        client: &mut WorkbenchClient<()>,
        view: &mut ClientView,
        now: Instant,
    ) -> bool {
        let changed = self.follow_changes(now);
        let following = self.changes.is_some();
        let Self {
            page,
            clock,
            minted,
            agents,
            spaces,
            space_git,
            ..
        } = self;
        let mut port = PageObservation {
            page: &**page,
            clock: &*clock,
            minted,
        };
        let ended = || clock.now();
        if changed {
            agents.changed();
        }
        if following {
            agents.tick(now, false, ended, |_| {
                crate::machine_agents::read::read(&mut port, now + READ_TIMEOUT)
            });
        }
        let mut redraw = view
            .machines
            .observe_agents(vec![(Choice::Local, agents.presented(now))]);
        if changed {
            client.expedite_agent_reads();
        }
        let git = view.machines.space_settings().needs_git();
        if *space_git != Some(git) {
            // External Git changes have no change of the Session; a view without Git samples
            // nothing.
            *spaces = None;
            *space_git = Some(git);
        }
        let demand = if git {
            view.machines.take_space_git_demand()
        } else {
            Vec::new()
        };
        let observed = if view.machines.wants_spaces() {
            let feed = spaces.get_or_insert_with(|| Feed::new(git, now));
            if changed {
                feed.changed();
            }
            // A Workspace that moved to a directory without a known answer asks Git once ahead of
            // the cooldown.
            for (machine, workspaces) in demand {
                if machine == Choice::Local {
                    feed.expedite(workspaces);
                }
            }
            if following {
                feed.tick(now, git, ended, |which| {
                    let demand = match &which {
                        Read::Sampled if git => GitDemand::All,
                        Read::Sampled | Read::Canonical => GitDemand::None,
                        Read::Expedited(workspaces) => GitDemand::Only(workspaces),
                    };
                    crate::machine_spaces::read::read(&mut port, now + READ_TIMEOUT, demand)
                });
            }
            vec![(Choice::Local, feed.presented(now))]
        } else {
            *spaces = None;
            Vec::new()
        };
        redraw |= view.machines.observe_spaces(observed);
        // The page turns the interface at least this often, so a hold's bound needs no turn of its
        // own.
        redraw |= view.machines.advance_space_holds(now);
        let native = client.view();
        if view
            .machines
            .needs_agent_attention(native.machine_attention_version())
        {
            let bindings = view.machines.agent_attention_bindings();
            let snapshots: Vec<_> = bindings
                .chunks(MAXIMUM_CLIENT_ATTENTION_SESSIONS)
                .filter_map(|chunk| native.machine_agent_attention(chunk))
                .collect();
            redraw |= view.machines.observe_agent_attention(&snapshots);
        }
        redraw |= view.machines.drive_agent_navigation(now);
        redraw
    }

    /// Reads the Session's changes since the last turn: true when it published one. Until the page
    /// serves its changes, the feeds read nothing and withdraw what no sampling keeps.
    fn follow_changes(&mut self, now: Instant) -> bool {
        if self.changes.is_none() && self.changes_retry.is_none_or(|retry| now >= retry) {
            self.changes = super::snapshot_read(super::MACHINE_CHANGES)
                .ok()
                .and_then(|request| self.page.subscribe(&request, StreamMode::Invalidations));
            if self.changes.is_some() {
                self.changes_retry = None;
                self.changes_failures = 0;
            } else {
                self.changes_retry = Some(now + retry_after(&mut self.changes_failures));
                self.agents.withdraw();
                if let Some(spaces) = &mut self.spaces {
                    spaces.withdraw();
                }
            }
        }
        let Some(changes) = &mut self.changes else {
            return false;
        };
        // Changes that arrived together ask for one read.
        let mut changed = false;
        while changes.next().is_some() {
            changed = true;
        }
        changed
    }

    /// Takes the person's latest selection and moves the Client toward the one that waits.
    fn select(
        &mut self,
        client: &mut WorkbenchClient<()>,
        view: &mut ClientView,
        now: Instant,
        release: &mut dyn FnMut(&mut dyn TerminalInputPort),
    ) -> bool {
        let mut redraw = false;
        if !self.selection_current(view) {
            self.cancel();
        }
        if let Some(request) = view.machines.request.take()
            && let Some(scope) = view.machines.selection_scope()
        {
            self.cancel();
            self.selection_scope = Some(scope);
            view.clear_workspace_navigation_notice();
            match (request.machine, request.context) {
                (Choice::Local, Some(target)) => {
                    self.queued = Some(Queued {
                        destination: Destination::Startup(target),
                        deadline: now + SELECTION_TIMEOUT,
                    });
                    view.machines.error = None;
                }
                // The page's interface has no saved machine, and its Session without a destination
                // is already on screen: the picker closes.
                (Choice::Local | Choice::Remote(_), _) => {
                    view.machines.open = false;
                    self.finish_selection(view);
                }
            }
            redraw = true;
        }
        if let Some(queued) = self.queued.take() {
            self.navigate(queued, client, view, now, release);
            redraw |= self.queued.is_none();
        }
        let busy = self.selection_current(view) && self.queued.is_some();
        redraw |= busy != view.machines.busy;
        view.machines.busy = busy;
        // The Client's own tick replays held keys before this turn retries the navigation, so it
        // learns here that a newer destination still waits.
        client.observe_direct_navigation(self.direct_navigation(view));
        redraw
    }

    /// Moves the Client toward `queued`. The page's Session is the only one its host reaches, so
    /// every selection, from the picker too, navigates within it: an Agent row once the feed checked
    /// that its terminal still runs the Agent, as the native Client checks over a connection of its
    /// own. A folder needs a Session started there, which a page cannot start.
    fn navigate(
        &mut self,
        mut queued: Queued,
        client: &mut WorkbenchClient<()>,
        view: &mut ClientView,
        now: Instant,
        release: &mut dyn FnMut(&mut dyn TerminalInputPort),
    ) {
        if now >= queued.deadline {
            self.fail_selection(view);
            return;
        }
        let unverified = match &queued.destination {
            Destination::Startup(ClientStartupTarget::Agent(target)) => Some(target.clone()),
            Destination::Startup(_) | Destination::VerifiedAgent(_) => None,
        };
        if let Some(target) = unverified {
            if self.verify(&target, queued.deadline).is_err() {
                self.fail_selection(view);
                return;
            }
            queued.destination = Destination::VerifiedAgent(target);
        }
        let admission = match &queued.destination {
            Destination::Startup(ClientStartupTarget::Context(context)) => {
                client.navigate_context(context)
            }
            Destination::Startup(ClientStartupTarget::MainTerminal(context, member)) => {
                client.navigate_main_terminal(context, member)
            }
            Destination::VerifiedAgent(target) => client.navigate_agent(target),
            Destination::Startup(
                ClientStartupTarget::Agent(_) | ClientStartupTarget::LocalDirectory { .. },
            ) => ContextNavigationAdmission::Unavailable,
        };
        match admission {
            ContextNavigationAdmission::Current => self.finish_selection(view),
            ContextNavigationAdmission::Admitted => {
                release(client);
                self.finish_selection(view);
            }
            ContextNavigationAdmission::Busy => self.queued = Some(queued),
            ContextNavigationAdmission::Unavailable => self.fail_selection(view),
        }
    }

    /// Whether `target`'s terminal still runs its Agent where the Session places it.
    fn verify(&self, target: &Target, deadline: Instant) -> Result<(), ()> {
        let mut port = PageObservation {
            page: &*self.page,
            clock: &self.clock,
            minted: &self.minted,
        };
        let snapshot = snapshot(&mut port, deadline)?;
        crate::machine_agents::read::verify(&mut port, &snapshot, target, deadline)
    }

    fn selection_current(&self, view: &ClientView) -> bool {
        self.selection_scope
            .is_some_and(|scope| view.machines.selection_current(scope))
    }

    fn cancel(&mut self) {
        self.queued = None;
        self.selection_scope = None;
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

    fn fail_selection(&mut self, view: &mut ClientView) {
        if self.selection_current(view) {
            if view.machines.direct_selection_pending() {
                view.workspace_navigation_unavailable();
            }
            view.machines.selection_failed("failed");
        }
        self.selection_scope = None;
    }

    /// The Context the person's current sidebar selection still has to reach through the Client.
    fn direct_navigation(&self, view: &ClientView) -> Option<&ClientContextTarget> {
        if !self
            .selection_scope
            .is_some_and(|scope| scope.origin == SelectionOrigin::Direct)
            || !self.selection_current(view)
        {
            return None;
        }
        match &self.queued.as_ref()?.destination {
            Destination::Startup(target) => target.context(),
            Destination::VerifiedAgent(target) => Some(target.destination()),
        }
    }
}
