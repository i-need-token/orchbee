//! A lane origin whose Session never answers, as a native origin without a promoted connection
//! is: its requests and streams cannot open, and a copy query or Worktree lane takes its first job
//! and stays connecting. Only what the Agents used and the repositories in a folder can be given an
//! answer.

use crate::agent_board::start::jobs::{RunRequest, StartOrigin, StartRun};
use crate::independent_popup::{PopupLaunch, PopupOrigin, PopupRun};
use crate::read_only_view::{ReadOnlyLaunch, ReadOnlyRun, ReadOnlyViewOrigin};
use crate::terminal_copy_query::Outcome;
use crate::terminal_copy_query::driver::{CopyQueryLane, CopyQueryLaneOrigin, Job, Refusal};
use crate::terminal_link_activation::driver::{LinkLane, LinkLaneOrigin};
use crate::usage_page::Counter;
use crate::workbench_client::agent_read_port::AgentReadLane;
use crate::workbench_client::client_control::{
    ClientControlOrigin, ClientControlRun, ControlHandoff,
};
use crate::workbench_client::connection::ClientConnection;
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_client::mailbox::CommandMailbox;
use crate::workbench_client::plugin_overlay_port::PluginOverlays;
use crate::workbench_client::usage_port::{self, UsageLane};
use crate::workbench_client::worktree_port::{self, WorktreeLane};
use crate::workbench_port::{ChangeWatch, PendingReply, RecordStream, WorkbenchPort};
use orchbee_connection_handshake::{CapabilityName, CapabilitySet};
use orchbee_workbench_protocol::{
    RepositoriesOutcome, RepositoriesRequest, RepositoriesResult, SessionId, StreamMode,
    SurveyedRepository, UsageOutcome, UsageRequest, UsageResult, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision,
};
use std::cell::{Cell, RefCell};
use std::io;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Instant;

/// What the Session's machines say of what the Agents used; nothing while the answer is on its way.
type UsageAnswers = Rc<dyn Fn(&UsageRequest) -> Option<UsageOutcome>>;
/// The repositories that the Session finds where it is asked to look.
type RepositoryAnswers = Box<dyn Fn(&RepositoriesRequest) -> Vec<SurveyedRepository>>;

pub(in crate::workbench_client::ui) struct NoServer {
    local: bool,
    capabilities: Option<CapabilitySet>,
    requests: Cell<u128>,
    worktree: RefCell<Option<Box<dyn WorktreeLane>>>,
    usage: Option<UsageAnswers>,
    repositories: Option<RepositoryAnswers>,
}

impl NoServer {
    /// An origin on this computer when `local`, else on another.
    pub(in crate::workbench_client::ui) const fn new(local: bool) -> Self {
        Self {
            local,
            capabilities: None,
            requests: Cell::new(0),
            worktree: RefCell::new(None),
            usage: None,
            repositories: None,
        }
    }

    /// An origin on this computer whose Server's handshake listed `capabilities`.
    pub(in crate::workbench_client::ui) fn serving(capabilities: &[&str]) -> Self {
        let names = capabilities
            .iter()
            .map(|name| CapabilityName::new(*name).unwrap());
        Self {
            capabilities: Some(CapabilitySet::new(names).unwrap()),
            ..Self::new(true)
        }
    }

    /// The origin whose first Worktree lane is `lane`; later ones stay connecting.
    pub(in crate::workbench_client::ui) fn with_worktree_lane(
        self,
        lane: Box<dyn WorktreeLane>,
    ) -> Self {
        *self.worktree.borrow_mut() = Some(lane);
        self
    }

    /// The origin whose machines say what the Agents used by `answers`, each at once.
    pub(in crate::workbench_client::ui) fn with_usage(
        self,
        answers: impl Fn(&UsageRequest) -> Option<UsageOutcome> + 'static,
    ) -> Self {
        Self {
            usage: Some(Rc::new(answers)),
            ..self
        }
    }

    /// The origin whose Session finds the repositories that `answers` names, each time at once.
    pub(in crate::workbench_client::ui) fn with_repositories(
        self,
        answers: impl Fn(&RepositoriesRequest) -> Vec<SurveyedRepository> + 'static,
    ) -> Self {
        Self {
            repositories: Some(Box::new(answers)),
            ..self
        }
    }
}

/// A reply that arrived with its request.
struct Answered(WorkbenchResponse);

impl PendingReply for Answered {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        Some(Ok(self.0.clone()))
    }
}

fn not_connected<T>() -> io::Result<T> {
    Err(io::ErrorKind::NotConnected.into())
}

impl WorkbenchPort for NoServer {
    fn is_local(&self) -> bool {
        self.local
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        self.capabilities.clone()
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        let next = self.requests.get() + 1;
        self.requests.set(next);
        WorkbenchRequestId::parse(&format!("{next:032x}")).map_err(|_| ())
    }
    fn request(
        &self,
        request: &WorkbenchRequest,
        _deadline: Instant,
    ) -> io::Result<Box<dyn PendingReply>> {
        let (WorkbenchRequest::Repositories(asked), Some(answers)) = (request, &self.repositories)
        else {
            return not_connected();
        };
        Ok(Box::new(Answered(WorkbenchResponse::Repositories(
            RepositoriesResult {
                protocol_version: asked.protocol_version,
                request_id: asked.request_id.clone(),
                session_id: asked.session_id.clone(),
                outcome: RepositoriesOutcome::Found {
                    workbench_revision: WorkbenchRevision::new(1),
                    group_name: None,
                    repositories: answers(asked),
                },
            },
        ))))
    }
    fn subscribe(
        &self,
        _request: &WorkbenchRequest,
        _mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        not_connected()
    }
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        not_connected()
    }
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        not_connected()
    }
}

/// A copy query lane still connecting: it takes one job and never answers.
#[derive(Default)]
struct Connecting {
    busy: Cell<bool>,
}

impl CopyQueryLane for Connecting {
    fn send(&self, _job: Job) -> Result<(), Refusal> {
        if self.busy.replace(true) {
            return Err(Refusal::Busy);
        }
        Ok(())
    }
    fn take_outcome(&self) -> Option<Outcome> {
        None
    }
    fn finished(&self) -> bool {
        false
    }
    fn interrupt(&mut self) {}
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
    fn close(self: Box<Self>) {}
}

/// A Worktree lane still connecting: it takes one job and never answers.
#[derive(Default)]
struct ConnectingWorktree {
    busy: Cell<bool>,
}

impl WorktreeLane for ConnectingWorktree {
    fn idle(&self) -> bool {
        !self.busy.get()
    }
    fn submit(&self, _job: worktree_port::Job) -> bool {
        !self.busy.replace(true)
    }
    fn take(&self) -> Option<worktree_port::Reply> {
        None
    }
    fn failed(&self) -> bool {
        false
    }
    fn close(&mut self) -> bool {
        true
    }
    fn request_stop(&mut self) {}
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

/// A usage lane that does each job as it is handed over.
struct AnsweringUsage {
    answers: UsageAnswers,
    counter: RefCell<Counter>,
    reply: RefCell<Option<usage_port::Reply>>,
}

impl UsageLane for AnsweringUsage {
    fn idle(&self) -> bool {
        self.reply.borrow().is_none()
    }
    fn submit(&self, job: usage_port::Job) -> bool {
        let reply = match job {
            usage_port::Job::Ask { request, .. } => {
                let Some(outcome) = (self.answers)(&request) else {
                    return true;
                };
                usage_port::Reply::Answered(Some(UsageResult {
                    protocol_version: request.protocol_version,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome,
                }))
            }
            usage_port::Job::Count(question) => {
                usage_port::Reply::Counted(Box::new(self.counter.borrow_mut().count(*question)))
            }
        };
        self.reply.replace(Some(reply)).is_none()
    }
    fn take(&self) -> Option<usage_port::Reply> {
        self.reply.take()
    }
    fn failed(&self) -> bool {
        false
    }
    fn request_stop(&mut self) {}
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

impl CopyQueryLaneOrigin for NoServer {
    fn copy_query_lane(&self) -> io::Result<Box<dyn CopyQueryLane>> {
        Ok(Box::new(Connecting::default()))
    }
}

impl LinkLaneOrigin for NoServer {
    fn link_lane(&self) -> io::Result<Box<dyn LinkLane>> {
        not_connected()
    }
}

impl StartOrigin for NoServer {
    fn start_run(&self, _run: RunRequest) -> io::Result<Box<dyn StartRun>> {
        not_connected()
    }
}

impl PopupOrigin for NoServer {
    fn popup_run(&self, _launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        not_connected()
    }
}

impl ReadOnlyViewOrigin for NoServer {
    fn read_only_run(&self, _launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>> {
        not_connected()
    }
}

impl ClientControlOrigin for NoServer {
    fn client_control_run(
        &self,
        _handoff: ControlHandoff,
        _session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>> {
        not_connected()
    }
}

impl LaneOrigin for NoServer {
    fn plugin_overlays(&self) -> Option<Box<dyn PluginOverlays>> {
        None
    }
    fn agent_read_lane(&self) -> io::Result<Box<dyn AgentReadLane>> {
        not_connected()
    }
    fn worktree_lane(&self) -> io::Result<Box<dyn WorktreeLane>> {
        Ok(self
            .worktree
            .borrow_mut()
            .take()
            .unwrap_or_else(|| Box::new(ConnectingWorktree::default())))
    }
    fn usage_lane(&self, _done: Arc<dyn Fn() + Send + Sync>) -> io::Result<Box<dyn UsageLane>> {
        let Some(answers) = &self.usage else {
            return not_connected();
        };
        Ok(Box::new(AnsweringUsage {
            answers: Rc::clone(answers),
            counter: RefCell::default(),
            reply: RefCell::default(),
        }))
    }
    fn status_recovery(
        &self,
        _mailbox: Arc<CommandMailbox>,
        _deadline: Instant,
        _membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>> {
        not_connected()
    }
}
