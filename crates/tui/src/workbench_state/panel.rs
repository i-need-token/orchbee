//! Owns captured Panel split, placement, and close operations and validates their commits
//! before preparing Client membership changes. It does not create a physical terminal, mutate
//! canonical topology locally, or substitute a new target after submission.

use super::{
    AttachTarget, AttachmentKey, CarrierFailure, ClientPhase, ContentChoice, MembershipCleanup,
    MovedTarget, PaneKey, PreparedMembershipCandidate, WorkbenchClientNotice, WorkbenchClientState,
    moved::Moved,
};
use crate::client_view::PanelDirection;
use crate::workbench_projection::{
    ClientContextTabs, ClientMemberTarget, ClientProjectionDivergence, ClientTab,
    MovedPanelExpectation, SplitPanelExpectation, validate_canonical_refresh, validate_moved_panel,
    validate_split_panel,
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::exchange::{
    WorkbenchPanelCloseAccepted, WorkbenchPanelClosePrecommit, WorkbenchPanelPlacementCommit,
    WorkbenchPanelPlacementPrecommit, WorkbenchPanelSplitCommit, WorkbenchPanelSplitPrecommit,
};
use orchbee_workbench_protocol::{
    LaunchSelection, TerminalPresentationId, WorkbenchCommandUnavailableReason, WorkbenchContentId,
    WorkbenchContentMoveDestination, WorkbenchLabel, WorkbenchPanelId,
    WorkbenchPanelRelocateDestination, WorkbenchPanelSplitDirection, WorkbenchRejectionReason,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchSnapshotOutcome, WorkbenchTabId,
    WorkbenchTabRelocateDestination, WorkbenchTerminalContextId, WorkbenchTerminalGeometry,
};

pub(crate) use area::{
    AreaDestination, AreaRequest, ContentDestination, ContentLanding, PanelPlace, TabDestination,
};

mod area;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PanelRequestKind {
    Split {
        direction: PanelDirection,
    },
    Close,
    /// The close the Server admits only when nothing runs in the Panel, and otherwise answers that
    /// the user must confirm.
    CloseIfIdle,
    CloseChild,
    CloseChildIfIdle,
    /// A new child terminal, which opens in a drawer that starts where `drawer` says.
    CreateChild {
        drawer: crate::child_drawer::DrawerStart,
    },
    Move {
        direction: PanelDirection,
    },
    /// A request about one of the focused Panel's contents or the Panel's own place, which only a
    /// Session serving the Area commands takes; the operation carries its [`AreaRequest`].
    Area,
}

/// Why the focused Panel has nothing to trade places with on one side. The menu row shows it and
/// the move admission refuses by it, so a row is never enabled for a move that does nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PanelMoveUnavailable {
    FocusedPanelRequired,
    /// The zoomed Tab draws one Panel, so a move would rearrange Panels nobody sees.
    Zoomed,
    NoNeighbor,
}

/// Why maximizing the selected Tab's Panel would change nothing. The menu row shows it and the
/// toggle refuses by it, so an enabled row always maximizes or restores.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ZoomUnavailable {
    FocusedPanelRequired,
    /// One Panel already fills the Tab.
    SinglePanel,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelIntent {
    Split {
        direction: WorkbenchPanelSplitDirection,
        label: WorkbenchLabel,
        geometry: WorkbenchTerminalGeometry,
    },
    Close,
    CloseIfIdle,
    CreateChild {
        label: WorkbenchLabel,
        geometry: WorkbenchTerminalGeometry,
        source: TerminalPresentationId,
    },
    Move {
        target_panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    },
    /// `content.move` of one content of the Panel.
    ContentMove {
        content_id: WorkbenchContentId,
        destination: WorkbenchContentMoveDestination,
    },
    /// `content.close`, or `content.close-if-idle` while `if_idle`.
    ContentClose {
        content_id: WorkbenchContentId,
        if_idle: bool,
    },
    /// `panel.relocate` of the whole Panel to `destination`.
    Relocate {
        destination: WorkbenchPanelRelocateDestination,
    },
    /// `area.merge` of the Area of Tabs this window shows into `target`, another Area of Tabs of
    /// its Workspace.
    Merge {
        target: WorkbenchTerminalContextId,
    },
    /// `tab.relocate` of the Tab `tab_id` of the operation's Area, or of the whole Tab Group
    /// `group_id` it leads, which this window then shows where it lands at its Panel `panel_id`.
    TabRelocate {
        tab_id: WorkbenchTabId,
        group_id: Option<orchbee_workbench_protocol::WorkbenchTabGroupId>,
        panel_id: WorkbenchPanelId,
        destination: WorkbenchTabRelocateDestination,
    },
    /// `area.relocate` of the operation's Area of Tabs.
    AreaRelocate {
        destination: orchbee_workbench_protocol::WorkbenchAreaRelocateDestination,
    },
    /// `area.set-split-ratio` of a split of the layout of the operation's Workspace, which keeps
    /// every Area of Tabs where it is.
    AreaSplitRatio {
        split_id: orchbee_workbench_protocol::WorkbenchAreaSplitId,
        previous_ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
}

impl PanelIntent {
    /// Whether it closes only once the Server finds nothing running in what it ends, and is
    /// otherwise refused `confirmation-required`.
    pub(crate) const fn closes_if_idle(&self) -> bool {
        matches!(
            self,
            Self::CloseIfIdle | Self::ContentClose { if_idle: true, .. }
        )
    }

    /// Whether it closes what it names, asked about or not.
    const fn closes(&self) -> bool {
        matches!(
            self,
            Self::Close | Self::CloseIfIdle | Self::ContentClose { .. }
        )
    }

    /// Whether it puts a Panel or an Area beside another, as
    /// [`orchbee_workbench_protocol::WorkbenchAction::adds_split`] says of its command.
    const fn adds_split(&self) -> bool {
        use orchbee_workbench_protocol::WorkbenchAreaRelocateDestination as Area;
        match self {
            Self::Split { .. } | Self::Move { .. } => true,
            Self::ContentMove { destination, .. } => {
                matches!(destination, WorkbenchContentMoveDestination::Split { .. })
            }
            Self::Relocate { destination } => {
                matches!(destination, WorkbenchPanelRelocateDestination::Tab { .. })
            }
            Self::TabRelocate { destination, .. } => {
                matches!(destination, WorkbenchTabRelocateDestination::NewArea { .. })
            }
            Self::AreaRelocate { destination } => {
                matches!(destination, Area::Edge { .. } | Area::Layout {})
            }
            Self::Close
            | Self::CloseIfIdle
            | Self::CreateChild { .. }
            | Self::ContentClose { .. }
            | Self::Merge { .. }
            | Self::AreaSplitRatio { .. } => false,
        }
    }

    fn matches_commit(&self, commit: &PanelCommit) -> bool {
        match (self, commit) {
            (
                Self::Move {
                    target_panel_id, ..
                },
                PanelCommit::Move(commit),
            ) => *target_panel_id == commit.target_panel_id,
            (Self::Split { .. }, PanelCommit::Split(_))
            | (Self::CreateChild { .. }, PanelCommit::Child { .. })
            | (
                Self::ContentMove { .. }
                | Self::Relocate { .. }
                | Self::Merge { .. }
                | Self::TabRelocate { .. }
                | Self::AreaRelocate { .. }
                | Self::AreaSplitRatio { .. },
                PanelCommit::Area {
                    landing: Some(_), ..
                },
            )
            | (Self::ContentClose { .. }, PanelCommit::Area { landing: None, .. }) => true,
            _ => false,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PanelOperation {
    request_id: WorkbenchRequestId,
    target: AttachmentKey,
    panel_id: WorkbenchPanelId,
    baseline: ClientContextTabs,
    kind: PanelRequestKind,
    intent: PanelIntent,
    deadline: Instant,
    /// The Agent a split's new shell runs as its first command, by catalog id.
    agent_start: Option<&'static str>,
    launch: Option<Box<LaunchSelection>>,
    child_close: Option<TerminalPresentationId>,
    /// What a moved content or Panel shows where it lands in this window: the content, or what
    /// the Panel showed.
    shown: Option<ContentChoice>,
    area: Option<Box<AreaRequest>>,
}

impl PanelOperation {
    pub(crate) const fn new(
        request_id: WorkbenchRequestId,
        target: AttachmentKey,
        panel_id: WorkbenchPanelId,
        baseline: ClientContextTabs,
        kind: PanelRequestKind,
        intent: PanelIntent,
        deadline: Instant,
    ) -> Self {
        Self {
            request_id,
            target,
            panel_id,
            baseline,
            kind,
            intent,
            deadline,
            agent_start: None,
            launch: None,
            child_close: None,
            shown: None,
            area: None,
        }
    }

    /// The request a [`PanelRequestKind::Area`] operation was planned from.
    pub(crate) fn area_request(&self) -> Option<&AreaRequest> {
        self.area.as_deref()
    }

    /// A split whose new shell runs `provider` as its first command; other operations ignore it.
    #[must_use]
    pub(crate) const fn with_agent_start(mut self, provider: Option<&'static str>) -> Self {
        self.agent_start = provider;
        self
    }

    pub(crate) const fn agent_start(&self) -> Option<&'static str> {
        self.agent_start
    }

    /// The profile and working directory captured for one new child shell.
    pub(crate) fn with_child_launch(mut self, launch: Option<LaunchSelection>) -> Self {
        self.launch = launch.map(Box::new);
        self
    }

    pub(crate) fn child_launch(&self) -> Option<&LaunchSelection> {
        self.launch.as_deref()
    }

    pub(crate) const fn child_close(&self) -> Option<&TerminalPresentationId> {
        self.child_close.as_ref()
    }

    pub(crate) const fn request_id(&self) -> &WorkbenchRequestId {
        &self.request_id
    }
    pub(crate) const fn target(&self) -> &AttachmentKey {
        &self.target
    }
    pub(crate) const fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panel_id
    }
    pub(crate) const fn baseline(&self) -> &ClientContextTabs {
        &self.baseline
    }
    pub(crate) const fn intent(&self) -> &PanelIntent {
        &self.intent
    }
    pub(crate) const fn deadline(&self) -> Instant {
        self.deadline
    }
    /// When the operation was admitted. Every Panel operation is admitted with the whole
    /// `OPERATION_TOTAL` budget, so its deadline is that instant plus the budget.
    pub(crate) fn admitted_at(&self) -> Instant {
        self.deadline
            .checked_sub(super::OPERATION_TOTAL)
            .unwrap_or(self.deadline)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelCommit {
    Split(WorkbenchPanelSplitCommit),
    Move(WorkbenchPanelPlacementCommit),
    Child {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        member: ClientMemberTarget,
    },
    /// A committed Area request on the operation's Panel: a moved content names where it landed;
    /// a closed file or a floated Panel names nothing.
    Area {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        landing: Option<ContentLanding>,
    },
}

impl PanelCommit {
    fn revision(&self) -> WorkbenchRevision {
        match self {
            Self::Split(WorkbenchPanelSplitCommit::Pending { revision, .. })
            | Self::Split(WorkbenchPanelSplitCommit::Created { revision, .. }) => *revision,
            Self::Move(commit) => commit.revision,
            Self::Child { revision, .. } | Self::Area { revision, .. } => *revision,
        }
    }

    fn terminal_context_id(&self) -> &orchbee_workbench_protocol::WorkbenchTerminalContextId {
        match self {
            Self::Split(WorkbenchPanelSplitCommit::Pending {
                terminal_context_id,
                ..
            })
            | Self::Split(WorkbenchPanelSplitCommit::Created {
                terminal_context_id,
                ..
            }) => terminal_context_id,
            Self::Move(commit) => &commit.terminal_context_id,
            Self::Child {
                terminal_context_id,
                ..
            }
            | Self::Area {
                terminal_context_id,
                ..
            } => terminal_context_id,
        }
    }

    fn tab_id(&self) -> &orchbee_workbench_protocol::WorkbenchTabId {
        match self {
            Self::Split(WorkbenchPanelSplitCommit::Pending { tab_id, .. })
            | Self::Split(WorkbenchPanelSplitCommit::Created { tab_id, .. }) => tab_id,
            Self::Move(commit) => &commit.tab_id,
            Self::Child { member, .. } => &member.tab,
            Self::Area { tab_id, .. } => tab_id,
        }
    }

    fn panel_id(&self) -> &WorkbenchPanelId {
        match self {
            Self::Split(WorkbenchPanelSplitCommit::Pending { panel_id, .. })
            | Self::Split(WorkbenchPanelSplitCommit::Created { panel_id, .. }) => panel_id,
            Self::Move(commit) => &commit.panel_id,
            Self::Child { member, .. } => &member.panel,
            Self::Area { panel_id, .. } => panel_id,
        }
    }

    fn new_panel_id(&self) -> Option<&WorkbenchPanelId> {
        match self {
            Self::Split(WorkbenchPanelSplitCommit::Pending { new_panel_id, .. })
            | Self::Split(WorkbenchPanelSplitCommit::Created { new_panel_id, .. }) => {
                Some(new_panel_id)
            }
            Self::Move(_) | Self::Child { .. } | Self::Area { .. } => None,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingPanelCommit {
    operation: PanelOperation,
    commit: PanelCommit,
}

impl PendingPanelCommit {
    pub(crate) const fn new(operation: PanelOperation, commit: PanelCommit) -> Self {
        Self { operation, commit }
    }

    pub(crate) const fn operation(&self) -> &PanelOperation {
        &self.operation
    }

    /// Where a committed split leaves the selection: the new Panel takes the focus.
    pub(super) fn focus_index(&self, candidate: &ClientContextTabs) -> Option<usize> {
        let tab = candidate
            .tabs()
            .get(candidate.tab_index(self.operation.target.tab_id())?)?;
        tab.panel_index(self.commit.new_panel_id()?)
    }

    /// Where the window that made the move shows what it moved, in the Area of Tabs it names, from
    /// the commit's revision: the Tab and Panel a content or Panel landed in, or a Panel dragged
    /// beside another of its Tab in its new place, and what that Panel shows.
    pub(super) fn moved_target(
        &self,
    ) -> Option<(&WorkbenchTerminalContextId, MovedTarget, WorkbenchRevision)> {
        let (terminal_context_id, tab, panel, revision) = match &self.commit {
            PanelCommit::Area {
                revision,
                landing: Some(landing),
                ..
            } => (
                &landing.terminal_context_id,
                &landing.tab_id,
                &landing.panel_id,
                *revision,
            ),
            PanelCommit::Move(commit) if self.operation.area.is_some() => (
                &commit.terminal_context_id,
                &commit.tab_id,
                &commit.panel_id,
                commit.revision,
            ),
            _ => return None,
        };
        Some((
            terminal_context_id,
            MovedTarget {
                tab: tab.clone(),
                panel: panel.clone(),
                shown: self.operation.shown.clone(),
            },
            revision,
        ))
    }

    /// Where the window that made the move shows what it moved, when that is in `candidate`, the
    /// layout of the operation's own Area read after the commit, and not what `state` shows
    /// already.
    fn moved_here(
        &self,
        state: &WorkbenchClientState,
        candidate: &ClientContextTabs,
    ) -> Option<MovedTarget> {
        let (terminal_context_id, target, _) = self.moved_target()?;
        (candidate.terminal_context_id() == Some(terminal_context_id)
            && candidate.tab_index(&target.tab).is_some()
            && !state.shows_moved(&target))
        .then_some(target)
    }

    /// The floating Area a floated Panel, or a content moved to a new floating window, landed in,
    /// with the commit's revision.
    pub(super) fn floated_area(&self) -> Option<(&WorkbenchTerminalContextId, WorkbenchRevision)> {
        match (&self.operation.intent, &self.commit) {
            (
                PanelIntent::Relocate {
                    destination: WorkbenchPanelRelocateDestination::Float {},
                }
                | PanelIntent::ContentMove {
                    destination: WorkbenchContentMoveDestination::Float { .. },
                    ..
                }
                | PanelIntent::TabRelocate {
                    destination: WorkbenchTabRelocateDestination::Float {},
                    ..
                }
                | PanelIntent::AreaRelocate {
                    destination:
                        orchbee_workbench_protocol::WorkbenchAreaRelocateDestination::Float {},
                },
                PanelCommit::Area {
                    revision,
                    landing: Some(landing),
                    ..
                },
            ) => Some((&landing.terminal_context_id, *revision)),
            _ => None,
        }
    }

    /// Selects the acknowledged child if it still belongs to the receipt's Panel.
    pub(super) const fn creates_child(&self) -> bool {
        matches!(self.commit, PanelCommit::Child { .. })
    }

    pub(super) fn focus_child(&self, prepared: &mut PreparedMembershipCandidate) -> bool {
        match &self.commit {
            PanelCommit::Child { member, .. } => {
                prepared.retarget_selected_member(self.operation.baseline.location(), member)
            }
            _ => false,
        }
    }

    fn valid(&self) -> bool {
        let Some(index) = self.operation.baseline.tab_index(self.commit.tab_id()) else {
            return false;
        };
        let tab = &self.operation.baseline.tabs()[index];
        let (base, committed) = (self.operation.baseline.revision(), self.commit.revision());
        let follows = match &self.operation.intent {
            // A closed page's close runs once its leave check passed, at the revision current then.
            PanelIntent::ContentClose { .. } => committed > base,
            _ => base.value().checked_add(1) == Some(committed.value()),
        };
        follows
            && self.operation.baseline.terminal_context_id()
                == Some(self.commit.terminal_context_id())
            && self.operation.target.tab_id() == self.commit.tab_id()
            && &self.operation.panel_id == self.commit.panel_id()
            && tab.panel_index(&self.operation.panel_id).is_some()
            && self.operation.intent.matches_commit(&self.commit)
            && match &self.operation.intent {
                PanelIntent::Move {
                    target_panel_id, ..
                } => tab.panel_index(target_panel_id).is_some(),
                PanelIntent::Split { .. } => self
                    .commit
                    .new_panel_id()
                    .is_some_and(|panel_id| tab.panel_index(panel_id).is_none()),
                PanelIntent::CreateChild { .. } => match &self.commit {
                    PanelCommit::Child { member, .. } => tab
                        .panel_index(&member.panel)
                        .and_then(|index| tab.panel(index))
                        .is_some_and(|panel| {
                            panel.presentation_index(&member.presentation).is_none()
                        }),
                    _ => false,
                },
                PanelIntent::ContentMove { content_id, .. }
                | PanelIntent::ContentClose { content_id, .. } => tab
                    .panel_index(&self.operation.panel_id)
                    .and_then(|index| tab.panel(index))
                    .is_some_and(|panel| panel.content_position(content_id.as_str()).is_some()),
                PanelIntent::Relocate { .. } => true,
                PanelIntent::Merge { target } => matches!(
                    &self.commit,
                    PanelCommit::Area { landing: Some(landing), .. }
                        if &landing.terminal_context_id == target
                ),
                PanelIntent::TabRelocate {
                    tab_id, panel_id, ..
                } => {
                    self.operation.baseline.tab_index(tab_id).is_some()
                        && matches!(
                            &self.commit,
                            PanelCommit::Area { landing: Some(landing), .. }
                                if &landing.tab_id == tab_id && &landing.panel_id == panel_id
                        )
                }
                PanelIntent::AreaRelocate { .. } | PanelIntent::AreaSplitRatio { .. } => true,
                PanelIntent::Close | PanelIntent::CloseIfIdle => false,
            }
    }

    pub(super) fn validate_projection(
        &self,
        candidate: ClientContextTabs,
    ) -> Result<ClientContextTabs, ClientProjectionDivergence> {
        match (&self.operation.intent, &self.commit) {
            (
                PanelIntent::CreateChild { label, .. },
                PanelCommit::Child {
                    revision, member, ..
                },
            ) => crate::workbench_projection::validate_created_child(
                &self.operation.baseline,
                candidate,
                *revision,
                member,
                label,
            ),
            (
                PanelIntent::Split {
                    direction, label, ..
                },
                PanelCommit::Split(commit),
            ) => {
                let (
                    revision,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    new_panel_id,
                    split_id,
                    first_slot_id,
                    second_slot_id,
                    presentation_id,
                ) = match commit {
                    WorkbenchPanelSplitCommit::Pending {
                        revision,
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        new_panel_id,
                        split_id,
                        first_slot_id,
                        second_slot_id,
                        presentation_id,
                    }
                    | WorkbenchPanelSplitCommit::Created {
                        revision,
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        new_panel_id,
                        split_id,
                        first_slot_id,
                        second_slot_id,
                        presentation_id,
                        ..
                    } => (
                        revision,
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        new_panel_id,
                        split_id,
                        first_slot_id,
                        second_slot_id,
                        presentation_id,
                    ),
                };
                validate_split_panel(
                    &self.operation.baseline,
                    &SplitPanelExpectation {
                        committed_revision: *revision,
                        terminal_context_id: terminal_context_id.clone(),
                        tab_id: tab_id.clone(),
                        panel_id: panel_id.clone(),
                        new_panel_id: new_panel_id.clone(),
                        split_id: split_id.clone(),
                        first_slot_id: first_slot_id.clone(),
                        second_slot_id: second_slot_id.clone(),
                        presentation_id: presentation_id.clone(),
                        direction: *direction,
                        requested_label: label.clone(),
                    },
                    candidate,
                )
            }
            (
                PanelIntent::Move {
                    target_panel_id,
                    direction,
                },
                PanelCommit::Move(commit),
            ) => validate_moved_panel(
                &self.operation.baseline,
                &MovedPanelExpectation::new(
                    commit.revision,
                    commit.terminal_context_id.clone(),
                    commit.tab_id.clone(),
                    commit.panel_id.clone(),
                    target_panel_id.clone(),
                    *direction,
                ),
                candidate,
            ),
            (intent, PanelCommit::Area { landing, .. }) => {
                area::validate_projection(&self.operation, intent, landing.as_ref(), candidate)
            }
            _ => Err(ClientProjectionDivergence),
        }
    }
}

/// One product-facing refusal class shared by the three panel submissions; the
/// operation already knows which adapter produced it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelPrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

impl From<WorkbenchPanelSplitPrecommit> for PanelPrecommit {
    fn from(precommit: WorkbenchPanelSplitPrecommit) -> Self {
        match precommit {
            WorkbenchPanelSplitPrecommit::Rejected { revision, reason } => {
                Self::Rejected { revision, reason }
            }
            WorkbenchPanelSplitPrecommit::Denied => Self::Denied,
            WorkbenchPanelSplitPrecommit::Unavailable { reason } => Self::Unavailable { reason },
            // The TUI never submits a `--profile` selector, so the Server has
            // no profile to resolve for its commands; either profile refusal
            // is still an honest "refused" answer rather than a fabricated
            // revision or unavailable reason.
            WorkbenchPanelSplitPrecommit::ProfileUnavailable
            | WorkbenchPanelSplitPrecommit::ProfileAmbiguous { .. } => Self::Denied,
        }
    }
}

impl From<WorkbenchPanelPlacementPrecommit> for PanelPrecommit {
    fn from(precommit: WorkbenchPanelPlacementPrecommit) -> Self {
        match precommit {
            WorkbenchPanelPlacementPrecommit::Rejected { revision, reason } => {
                Self::Rejected { revision, reason }
            }
            WorkbenchPanelPlacementPrecommit::Denied => Self::Denied,
            WorkbenchPanelPlacementPrecommit::Unavailable { reason } => {
                Self::Unavailable { reason }
            }
        }
    }
}

impl From<WorkbenchPanelClosePrecommit> for PanelPrecommit {
    fn from(precommit: WorkbenchPanelClosePrecommit) -> Self {
        match precommit {
            WorkbenchPanelClosePrecommit::Rejected { revision, reason } => {
                Self::Rejected { revision, reason }
            }
            WorkbenchPanelClosePrecommit::Denied => Self::Denied,
            WorkbenchPanelClosePrecommit::Unavailable { reason } => Self::Unavailable { reason },
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelResult {
    NotSubmitted,
    Precommit(PanelPrecommit),
    TabUnavailable {
        revision: WorkbenchRevision,
        outcome: WorkbenchSnapshotOutcome,
    },
    Unchanged(WorkbenchRevision),
    CloseAccepted(WorkbenchPanelCloseAccepted),
    Committed {
        commit: Box<PanelCommit>,
        outcome: WorkbenchSnapshotOutcome,
    },
    /// The Server ran the request and cannot say how it ended, while the connection keeps
    /// serving. The layout is read again rather than guessed.
    OutcomeUnknown,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelDecision {
    Continue,
    Cleanup(MembershipCleanup),
    AttachRecovered(AttachTarget),
    SettledWithoutAttachment,
    Retire,
}

pub(crate) struct PreparedPanel {
    operation: PanelOperation,
    result: PreparedPanelResult,
}

/// What a split or a new child terminal refused for a disconnected machine names: the machine its new terminal would run on, its main terminal's for a child terminal and
/// its Tab's otherwise.
fn machine_refusal(operation: &PanelOperation) -> crate::machine_refusal::Refusal {
    use crate::machine_refusal::{Refusal, Refused};
    let placements = operation.baseline.terminal_context_id().map(|context| {
        crate::machine_marks::Placements::of(operation.baseline.canonical_snapshot(), context)
    });
    let (refused, machine) = match &operation.intent {
        PanelIntent::CreateChild { source, .. } => (
            Refused::NewChildTerminal,
            placements
                .as_ref()
                .and_then(|placements| placements.terminal(source))
                .map(|(machine, _)| machine.clone()),
        ),
        _ => (
            Refused::SplitPanel,
            placements
                .as_ref()
                .and_then(|placements| placements.tab(operation.target.tab_id()))
                .cloned(),
        ),
    };
    Refusal {
        refused,
        machine: machine
            .as_ref()
            .and_then(|machine| machine.machine())
            .cloned(),
    }
}

impl PreparedPanel {
    pub(crate) fn membership_candidate(&self) -> Option<&PreparedMembershipCandidate> {
        match &self.result {
            PreparedPanelResult::Membership { prepared, .. } => Some(prepared),
            _ => None,
        }
    }
}

enum PreparedPanelResult {
    NotApplied,
    LaunchRequestTooLarge,
    TerminalLimitReached,
    MachineDisconnected,
    /// The Server asks before this conditional close: the armed confirmation presents.
    ConfirmationRequired,
    /// Another window holds unsaved changes to a file the close would remove.
    ContentUnsaved,
    /// The page the close would remove asks before it is left.
    PageUnsaved,
    /// The move would take the Workspace's last Area of Tabs out of its layout.
    LastDockedArea,
    /// The place the split or move names is split too many times.
    SplitLimit,
    Unchanged,
    OutcomeUnknown,
    CloseAccepted(WorkbenchPanelCloseAccepted),
    Committed {
        pending: PendingPanelCommit,
        candidate: Option<ClientContextTabs>,
    },
    /// The commit took away the Area of Tabs this window shows: the read after it lands where a
    /// peer's removal of it would.
    LeftArea {
        pending: PendingPanelCommit,
    },
    RefusedProjection(ClientContextTabs),
    Membership {
        pending: Option<PendingPanelCommit>,
        prepared: Box<PreparedMembershipCandidate>,
    },
    Divergent {
        pending: Option<PendingPanelCommit>,
    },
}

/// The side of a Panel a split or a move puts another on, as the wire names it.
pub(crate) const fn wire_direction(direction: PanelDirection) -> WorkbenchPanelSplitDirection {
    match direction {
        PanelDirection::Left => WorkbenchPanelSplitDirection::Left,
        PanelDirection::Right => WorkbenchPanelSplitDirection::Right,
        PanelDirection::Up => WorkbenchPanelSplitDirection::Above,
        PanelDirection::Down => WorkbenchPanelSplitDirection::Below,
    }
}

impl WorkbenchClientState {
    #[cfg(test)]
    pub(crate) fn retained_panel_for_test(&self) -> Option<&PendingPanelCommit> {
        self.settled_panel.as_ref()
    }

    #[cfg(test)]
    pub(crate) fn panel_recovery_for_test(&self) -> Option<&PendingPanelCommit> {
        self.panel_recovery.as_ref()
    }

    pub(crate) fn panel_blocks_structure(&self) -> bool {
        self.pending_panel().is_some() || self.panel_recovery.is_some()
    }

    pub(crate) fn pending_panel(&self) -> Option<&PanelOperation> {
        match &self.pending_mutation {
            Some(super::PendingMutation::Panel(operation)) => Some(operation),
            _ => None,
        }
    }

    /// Whether the Server is deciding if the armed Panel close needs asking: its conditional
    /// close, of the Panel, a child terminal or a content, is on its way.
    pub(super) fn panel_close_confirmation_deciding(&self) -> bool {
        self.pending_panel()
            .is_some_and(|operation| operation.intent().closes_if_idle())
    }

    /// Whether a close of a Panel, a child terminal or a content is on its way, the conditional one
    /// or the one that ends what runs there.
    pub(super) fn panel_close_on_its_way(&self) -> bool {
        self.pending_panel()
            .is_some_and(|operation| operation.intent().closes())
    }

    /// The Panel the focused Panel trades places with when it moves toward `direction`, found in
    /// the unzoomed layout of the selected Tab.
    pub(crate) fn panel_move_target(
        &self,
        direction: PanelDirection,
    ) -> Result<&crate::workbench_projection::ClientPanel, PanelMoveUnavailable> {
        let active = self
            .active()
            .ok_or(PanelMoveUnavailable::FocusedPanelRequired)?;
        let tab = self
            .cache
            .tabs()
            .get(active.index())
            .ok_or(PanelMoveUnavailable::FocusedPanelRequired)?;
        if self.layout_zoomed(tab) {
            return Err(PanelMoveUnavailable::Zoomed);
        }
        tab.panel_focus_target(active.panel_index(), direction)
            .and_then(|index| tab.panel(index))
            .ok_or(PanelMoveUnavailable::NoNeighbor)
    }

    /// The selected Tab that the maximize toggle acts on. A maximized Tab always holds another
    /// Panel, so it stays available and the toggle restores it.
    pub(crate) fn zoom_tab(&self) -> Result<&ClientTab, ZoomUnavailable> {
        let tab = self
            .active()
            .and_then(|active| self.cache.tabs().get(active.index()))
            .ok_or(ZoomUnavailable::FocusedPanelRequired)?;
        if tab.panel_count() <= 1 {
            return Err(ZoomUnavailable::SinglePanel);
        }
        Ok(tab)
    }

    /// Whether the Session is settled enough to plan a change to the selected Tab's Panels.
    fn panel_structure_admits(&self) -> bool {
        !(self.mutation_blocks_structure()
            || self.rename_draft_blocks_structure()
            || self.close_status_only()
            || self.pending_refresh.is_some()
            || !self.invariant_holds()
            || !matches!(
                &self.phase,
                ClientPhase::Ready(_)
                    | ClientPhase::SelectedWithoutAttachment(_)
                    | ClientPhase::RetryableAttachUnavailable(_)
            ))
    }

    pub(crate) fn plan_panel(
        &self,
        request_id: WorkbenchRequestId,
        kind: PanelRequestKind,
        deadline: Instant,
    ) -> Option<PanelOperation> {
        if !self.panel_structure_admits() {
            return None;
        }
        let active = self.active()?;
        let tab = self.cache.tabs().get(active.index())?;
        let panel = tab.panel(active.panel_index())?;
        let child_close = match kind {
            PanelRequestKind::CloseChild | PanelRequestKind::CloseChildIfIdle => {
                let member = self.selected_presentation(panel)?;
                if panel.is_main(member.presentation_id()) {
                    return None;
                }
                Some(member.presentation_id().clone())
            }
            _ => None,
        };
        let intent = match kind {
            PanelRequestKind::Split { direction } => PanelIntent::Split {
                direction: wire_direction(direction),
                label: WorkbenchLabel::parse(
                    &(0..tab.panel_count())
                        .filter_map(|index| tab.panel(index))
                        .flat_map(crate::workbench_projection::ClientPanel::terminals)
                        .filter_map(|terminal| {
                            terminal
                                .primary()
                                .presentation_label()
                                .as_str()
                                .parse::<u64>()
                                .ok()
                        })
                        .max()
                        .unwrap_or(0)
                        .checked_add(1)?
                        .to_string(),
                )
                .ok()?,
                geometry: WorkbenchTerminalGeometry::new(
                    self.latest_geometry.columns(),
                    self.latest_geometry.rows(),
                    self.latest_geometry.cell_pixel_width(),
                    self.latest_geometry.cell_pixel_height(),
                )
                .ok()?,
            },
            PanelRequestKind::Close | PanelRequestKind::CloseChild => PanelIntent::Close,
            PanelRequestKind::CloseIfIdle | PanelRequestKind::CloseChildIfIdle => {
                PanelIntent::CloseIfIdle
            }
            PanelRequestKind::CreateChild { drawer } => {
                let source = self.selected_presentation(panel)?.presentation_id();
                // The new child opens in the drawer over the main terminal, so it starts at the
                // drawer's size: the pane's own while it already shows a child there.
                let (columns, rows) = if panel.is_main(source) {
                    crate::child_drawer::child_size(
                        self.latest_geometry.columns(),
                        self.latest_geometry.rows(),
                        drawer,
                    )
                } else {
                    (self.latest_geometry.columns(), self.latest_geometry.rows())
                };
                PanelIntent::CreateChild {
                    source: source.clone(),
                    label: WorkbenchLabel::next_child(
                        panel
                            .presentations()
                            .map(|member| member.presentation_label().as_str()),
                    ),
                    geometry: WorkbenchTerminalGeometry::new(
                        columns,
                        rows,
                        self.latest_geometry.cell_pixel_width(),
                        self.latest_geometry.cell_pixel_height(),
                    )
                    .ok()?,
                }
            }
            // An Area request is planned from its request alone, by `plan_area`.
            PanelRequestKind::Area => return None,
            PanelRequestKind::Move { direction } => {
                let target = self.panel_move_target(direction).ok()?;
                PanelIntent::Move {
                    target_panel_id: target.panel_id().clone(),
                    direction: wire_direction(direction),
                }
            }
        };
        let mut operation = PanelOperation::new(
            request_id,
            self.desired.as_ref()?.anchor().clone(),
            panel.panel_id().clone(),
            self.cache.clone(),
            kind,
            intent,
            deadline,
        );
        operation.child_close = child_close;
        Some(operation)
    }

    pub(crate) fn begin_panel(&mut self, operation: PanelOperation) -> bool {
        let expected = if operation.kind == PanelRequestKind::Area {
            operation.area_request().and_then(|request| {
                self.plan_area(
                    operation.request_id.clone(),
                    &operation.panel_id,
                    request,
                    operation.deadline,
                )
            })
        } else {
            self.plan_panel(
                operation.request_id.clone(),
                operation.kind,
                operation.deadline,
            )
            .map(|mut expected| {
                expected.agent_start = operation.agent_start;
                expected.launch.clone_from(&operation.launch);
                expected
            })
        };
        if expected.as_ref() != Some(&operation) {
            return false;
        }
        if operation.area.is_some() {
            self.moved = Some(Moved::Sent(operation.request_id.clone()));
        }
        self.pending_mutation = Some(super::PendingMutation::Panel(operation));
        self.notice = None;
        true
    }

    /// Notes what a committed move of this window's goes on to show. A floating window it made
    /// shows here as a window; while the person has not acted since sending it, what it moved
    /// shows where it landed once the layout this window holds has the commit, unless the commit's
    /// own layout showed it already.
    fn note_moved(&mut self, pending: &PendingPanelCommit) {
        if let Some((terminal_context_id, _)) = pending.floated_area() {
            self.float_as_window(terminal_context_id);
        }
        let follows = self.follows_move(pending.operation.request_id());
        self.moved = None;
        if follows && let Some((terminal_context_id, target, revision)) = pending.moved_target() {
            self.moved = Some(Moved::Landed {
                origin: pending.operation.baseline.location().clone(),
                terminal_context_id: terminal_context_id.clone(),
                target,
                revision,
            });
        }
    }

    pub(crate) fn prepare_panel(
        &self,
        operation: &PanelOperation,
        result: PanelResult,
    ) -> PreparedPanel {
        let result = match result {
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::LaunchRequestTooLarge,
                ..
            }) => PreparedPanelResult::LaunchRequestTooLarge,
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::ConfirmationRequired,
                ..
            }) if operation.intent.closes_if_idle() => PreparedPanelResult::ConfirmationRequired,
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::ContentUnsaved,
                ..
            }) => PreparedPanelResult::ContentUnsaved,
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::PageUnsaved,
                ..
            }) => PreparedPanelResult::PageUnsaved,
            PanelResult::Precommit(PanelPrecommit::Unavailable {
                reason: WorkbenchCommandUnavailableReason::TerminalLimitReached,
            }) => PreparedPanelResult::TerminalLimitReached,
            PanelResult::Precommit(PanelPrecommit::Unavailable {
                reason: WorkbenchCommandUnavailableReason::MachineDisconnected,
            }) => PreparedPanelResult::MachineDisconnected,
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::LastDockedArea,
                ..
            }) => PreparedPanelResult::LastDockedArea,
            PanelResult::Precommit(PanelPrecommit::Rejected {
                reason: WorkbenchRejectionReason::ResourceLimit,
                ..
            }) if operation.intent.adds_split() => PreparedPanelResult::SplitLimit,
            PanelResult::NotSubmitted | PanelResult::Precommit(_) => {
                PreparedPanelResult::NotApplied
            }
            PanelResult::OutcomeUnknown => PreparedPanelResult::OutcomeUnknown,
            PanelResult::TabUnavailable { revision, outcome } => {
                if revision.value() < operation.baseline.revision().value() {
                    PreparedPanelResult::Divergent { pending: None }
                } else if let WorkbenchSnapshotOutcome::Available { snapshot } = outcome {
                    match operation
                        .baseline
                        .project_snapshot(&snapshot)
                        .map_err(|_| ())
                        .and_then(|candidate| {
                            if candidate.revision().value() < revision.value()
                                || (candidate.revision() == revision
                                    && candidate.tab_index(operation.target.tab_id()).is_some())
                            {
                                return Err(());
                            }
                            validate_canonical_refresh(&operation.baseline, candidate)
                                .map_err(|_| ())
                        }) {
                        Ok(candidate) => self.prepare_panel_candidate(operation, None, candidate),
                        Err(()) => PreparedPanelResult::Divergent { pending: None },
                    }
                } else {
                    PreparedPanelResult::NotApplied
                }
            }
            PanelResult::Unchanged(revision) if revision == operation.baseline.revision() => {
                PreparedPanelResult::Unchanged
            }
            PanelResult::Unchanged(_) => PreparedPanelResult::Divergent { pending: None },
            PanelResult::CloseAccepted(accepted) => {
                if Some(&accepted.terminal_context_id) == operation.baseline.terminal_context_id()
                    && &accepted.tab_id == operation.target.tab_id()
                    && accepted.panel_id == operation.panel_id
                {
                    PreparedPanelResult::CloseAccepted(accepted)
                } else {
                    PreparedPanelResult::Divergent { pending: None }
                }
            }
            PanelResult::Committed { commit, outcome } => {
                let pending = PendingPanelCommit::new(operation.clone(), *commit);
                if !pending.valid() {
                    PreparedPanelResult::Divergent { pending: None }
                } else if let WorkbenchSnapshotOutcome::Available { snapshot } = outcome {
                    match operation
                        .baseline
                        .project_snapshot(&snapshot)
                        .map_err(|_| ())
                        .and_then(|candidate| {
                            pending.validate_projection(candidate).map_err(|_| ())
                        }) {
                        Ok(candidate) => {
                            self.prepare_panel_candidate(operation, Some(pending), candidate)
                        }
                        Err(()) if self.snapshot_removes_context(&snapshot) => {
                            PreparedPanelResult::LeftArea { pending }
                        }
                        Err(()) => PreparedPanelResult::Divergent {
                            pending: Some(pending),
                        },
                    }
                } else {
                    PreparedPanelResult::Committed {
                        pending,
                        candidate: None,
                    }
                }
            }
        };
        PreparedPanel {
            operation: operation.clone(),
            result,
        }
    }

    fn prepare_panel_candidate(
        &self,
        operation: &PanelOperation,
        pending: Option<PendingPanelCommit>,
        candidate: ClientContextTabs,
    ) -> PreparedPanelResult {
        let mut leaf_repair = pending
            .as_ref()
            .and_then(|pending| pending.focus_index(&candidate));
        // The window that made a move shows what it moved where it landed in this Area, while the
        // person has not acted since sending it.
        let moved = pending
            .as_ref()
            .filter(|_| self.follows_move(operation.request_id()))
            .and_then(|pending| pending.moved_here(self, &candidate));
        if candidate.tab_index(operation.target.tab_id()).is_some() {
            // A superseding candidate may have folded in a peer panel.close that removed the
            // selected leaf while the Tab survives: repair the selection through the paired
            // membership path instead of a direct merge that cannot find it.
            leaf_repair = leaf_repair.or_else(|| {
                self.active()
                    .and_then(|active| self.selected_leaf_repair_index(&candidate, active))
            });
            if leaf_repair.is_none()
                && moved.is_none()
                && !pending
                    .as_ref()
                    .is_some_and(PendingPanelCommit::creates_child)
            {
                return match pending {
                    Some(pending) => PreparedPanelResult::Committed {
                        pending,
                        candidate: Some(candidate),
                    },
                    None => PreparedPanelResult::RefusedProjection(candidate),
                };
            }
        }
        match self.prepare_membership_candidate(
            candidate,
            Some(operation.target.tab_id()),
            operation.baseline.tab_index(operation.target.tab_id()),
            None,
            None,
        ) {
            Ok(mut prepared) => {
                let shown = pending
                    .as_ref()
                    .is_some_and(|receipt| receipt.focus_child(&mut prepared))
                    || moved.as_ref().is_some_and(|target| {
                        prepared.retarget_moved(operation.baseline.location(), target)
                    });
                if !shown && let Some(panel_index) = leaf_repair {
                    prepared.retarget_selected_panel(panel_index);
                }
                PreparedPanelResult::Membership {
                    pending,
                    prepared: Box::new(prepared),
                }
            }
            Err(_) => PreparedPanelResult::Divergent { pending },
        }
    }

    pub(crate) fn apply_prepared_panel(&mut self, prepared: PreparedPanel) -> PanelDecision {
        if !self.panel_result_is_current(&prepared.operation) {
            self.retire(CarrierFailure::Protocol);
            return PanelDecision::Retire;
        }
        // A conditional close that went ahead or was refused withdraws its armed confirmation.
        if prepared.operation.intent.closes_if_idle()
            && !matches!(prepared.result, PreparedPanelResult::ConfirmationRequired)
        {
            self.cancel_panel_close_confirmation();
        }
        let accepted_close = match &prepared.result {
            PreparedPanelResult::CloseAccepted(accepted) => Some(accepted.clone()),
            _ => None,
        };
        match prepared.result {
            PreparedPanelResult::NotApplied => {
                self.notice = Some(match prepared.operation.intent {
                    PanelIntent::ContentClose { .. } => WorkbenchClientNotice::ContentNotClosed,
                    PanelIntent::Merge { .. }
                        if prepared.operation.baseline.shows_floating_area() =>
                    {
                        WorkbenchClientNotice::MergeNotApplied
                    }
                    PanelIntent::Merge { .. } => WorkbenchClientNotice::AreaNotMerged,
                    PanelIntent::TabRelocate { .. } => WorkbenchClientNotice::TabNotMoved,
                    PanelIntent::AreaRelocate { .. } => WorkbenchClientNotice::AreaNotMoved,
                    PanelIntent::AreaSplitRatio { .. } => WorkbenchClientNotice::AreaNotResized,
                    _ => WorkbenchClientNotice::PanelNotApplied,
                });
            }
            PreparedPanelResult::LastDockedArea => {
                self.notice = Some(WorkbenchClientNotice::LastDockedArea);
            }
            PreparedPanelResult::SplitLimit => {
                self.notice = Some(WorkbenchClientNotice::SplitLimit);
            }
            PreparedPanelResult::LaunchRequestTooLarge => {
                self.notice = Some(WorkbenchClientNotice::LaunchRequestTooLarge)
            }
            PreparedPanelResult::ContentUnsaved => {
                self.notice = Some(WorkbenchClientNotice::ContentUnsaved)
            }
            PreparedPanelResult::PageUnsaved => {
                self.notice = Some(WorkbenchClientNotice::PageUnsaved)
            }
            PreparedPanelResult::TerminalLimitReached => {
                self.notice = Some(WorkbenchClientNotice::TerminalLimitReached)
            }
            PreparedPanelResult::MachineDisconnected => {
                self.refuse_for_machine(machine_refusal(&prepared.operation));
            }
            PreparedPanelResult::Unchanged | PreparedPanelResult::ConfirmationRequired => {
                self.notice = None;
            }
            // The layout this Client holds may be stale: the publication drain reads the Session's
            // layout again and installs whatever the request left, as it would a peer's change.
            PreparedPanelResult::OutcomeUnknown => {
                self.notice = Some(WorkbenchClientNotice::ChangeOutcomeUnknown);
                self.owe_publication_read();
            }
            PreparedPanelResult::CloseAccepted(_) => {
                self.notice = None;
                self.note_publication_hint();
            }
            PreparedPanelResult::RefusedProjection(candidate) => {
                if !self.merge_projection(candidate) {
                    self.retire(CarrierFailure::AuthorityDivergence);
                    return PanelDecision::Retire;
                }
                self.notice = Some(WorkbenchClientNotice::PanelNotApplied);
            }
            PreparedPanelResult::Membership { pending, .. } => {
                // Membership must use the common paired installation/cleanup consumer.
                if let Some(pending) = pending {
                    self.settled_panel = Some(pending);
                }
                self.retire(CarrierFailure::Protocol);
                return PanelDecision::Retire;
            }
            PreparedPanelResult::Committed { pending, candidate } => {
                self.note_moved(&pending);
                self.settled_panel = Some(pending.clone());
                if let Some(candidate) = candidate {
                    if !self.merge_projection(candidate) {
                        self.retire(CarrierFailure::AuthorityDivergence);
                        return PanelDecision::Retire;
                    }
                } else {
                    self.panel_recovery = Some(pending);
                }
                self.notice = None;
            }
            PreparedPanelResult::Divergent { pending } => {
                if let Some(pending) = pending {
                    self.settled_panel = Some(pending);
                }
                self.retire(CarrierFailure::AuthorityDivergence);
                return PanelDecision::Retire;
            }
            PreparedPanelResult::LeftArea { pending } => {
                self.note_moved(&pending);
                self.settled_panel = Some(pending);
                self.notice = None;
                self.owe_publication_read();
            }
        }
        self.pending_mutation = None;
        if let Some(accepted) = accepted_close {
            if let Some(child) = prepared.operation.child_close() {
                let _ = self.retain_panel_close(
                    &accepted,
                    Some(child),
                    prepared.operation.admitted_at(),
                );
            } else {
                self.leave_accepted_panel_close(&prepared.operation, &accepted);
            }
        }
        PanelDecision::Continue
    }

    fn panel_result_is_current(&self, operation: &PanelOperation) -> bool {
        self.pending_panel() == Some(operation)
            && self.cache == operation.baseline
            && self.desired.as_ref().map(PaneKey::anchor) == Some(&operation.target)
            && self.invariant_holds()
            && matches!(
                self.phase,
                ClientPhase::Ready(_)
                    | ClientPhase::SelectedWithoutAttachment(_)
                    | ClientPhase::RetryableAttachUnavailable(_)
            )
    }

    /// The exact known command outcome survives every later cleanup/install preparation failure.
    pub(crate) fn retain_prepared_panel_membership(
        &mut self,
        prepared: PreparedPanel,
    ) -> Result<(PanelOperation, PreparedMembershipCandidate), CarrierFailure> {
        if !self.panel_result_is_current(&prepared.operation) {
            return Err(CarrierFailure::Protocol);
        }
        let PreparedPanelResult::Membership {
            pending,
            prepared: candidate,
        } = prepared.result
        else {
            return Err(CarrierFailure::Protocol);
        };
        self.notice = if let Some(pending) = pending {
            self.note_moved(&pending);
            self.settled_panel = Some(pending);
            None
        } else {
            Some(WorkbenchClientNotice::PanelNotApplied)
        };
        Ok((prepared.operation, *candidate))
    }

    pub(super) fn panel_membership_is_current(&self, request_id: &WorkbenchRequestId) -> bool {
        self.pending_panel().is_some_and(|operation| {
            operation.request_id() == request_id
                && operation.baseline() == &self.cache
                && self.desired.as_ref().map(PaneKey::anchor) == Some(operation.target())
                && (self
                    .settled_panel
                    .as_ref()
                    .is_some_and(|pending| pending.operation() == operation)
                    || self.notice == Some(WorkbenchClientNotice::PanelNotApplied))
        })
    }

    pub(crate) fn retain_pending_panel(&mut self, pending: PendingPanelCommit) -> bool {
        if !pending.valid() {
            return false;
        }
        if self.settled_panel.as_ref() == Some(&pending) {
            return true;
        }
        if self.pending_panel() != Some(&pending.operation) {
            return false;
        }
        self.settled_panel = Some(pending);
        true
    }

    pub(super) fn panel_invariant_holds(&self) -> bool {
        if let Some(recovery) = &self.panel_recovery
            && (self.pending_panel().is_some()
                || !recovery.valid()
                || self.settled_panel.as_ref() != Some(recovery))
        {
            return false;
        }
        if matches!(&self.phase, ClientPhase::Retired(_)) {
            return true;
        }
        if self.panel_blocks_structure()
            && !matches!(
                &self.phase,
                ClientPhase::Ready(_)
                    | ClientPhase::SelectedWithoutAttachment(_)
                    | ClientPhase::RetryableAttachUnavailable(_)
            )
            && !(matches!(self.phase, ClientPhase::ReconcilingMembership(_))
                && ((self.panel_recovery.is_some() && self.pending_refresh.is_some())
                    || self.pending_panel().is_some())
                && self.pending_membership.is_some())
        {
            return false;
        }
        self.pending_panel().is_none_or(|operation| {
            Some(&operation.target) == self.desired.as_ref().map(PaneKey::anchor)
                && operation.baseline == self.cache
        }) && self.panel_recovery.as_ref().is_none_or(|pending| {
            Some(&pending.operation.target) == self.desired.as_ref().map(PaneKey::anchor)
                && pending.operation.baseline == self.cache
        })
    }
}
