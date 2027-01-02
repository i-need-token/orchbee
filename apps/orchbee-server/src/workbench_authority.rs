//! Owns canonical Session Workbench state, revision admission, identity allocation, and the
//! bounded retained request ledger with prepared projection commits. It decides logical
//! membership and publication without performing Worker effects or choosing Client-local
//! focus.

mod area_merge;
mod area_relocate;
mod browser_profiles;
mod closing_scope;
mod content_move;
mod docked_area;
mod earlier_clients;
mod file_content;
mod floating_area;
mod layout_create;
mod layout_replace;
mod new_tab;
mod page_address;
mod panel_contents;
mod peek_pages;
mod request_ledger;
mod retained_operations;
mod unsaved_contents;
mod web_content;
pub use peek_pages::PeekRefusal;
use std::collections::BTreeMap;

use sha2::{Digest, Sha256};

use orchbee_workbench_protocol::{
    ContractError, Directory, LaunchProfileCatalogOutcome, LaunchProfileCatalogRevision,
    LaunchProfileEntry, LaunchProfileId, LaunchProfileSelector,
    MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES, MAXIMUM_LAUNCH_PROFILE_ENTRIES, MAXIMUM_PROJECTS,
    MAXIMUM_TERMINAL_CONTEXTS, MAXIMUM_WORKSPACES, Navigation, Panel, Project, ProtocolVersion,
    SessionId, Snapshot, TerminalContext, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchCommandUnavailableReason,
    WorkbenchDirectoryId, WorkbenchLabel, WorkbenchLaunchProfileCatalogResult, WorkbenchProjectId,
    WorkbenchProtocolDocument, WorkbenchPublicationDocument, WorkbenchPublicationOutcome,
    WorkbenchPublicationResult, WorkbenchRejectionReason, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, WorkbenchRevision, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult,
    WorkbenchSnapshotUnavailableReason, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, Workspace, serialize_document, serialize_workbench_request,
    serialize_workbench_response,
};

use crate::PublicationReader;
use crate::workbench_projection::{
    PreparedProjectionAdvance, ProjectionAdvanceError, WorkbenchProjectionStore,
    WorkbenchPublication,
};

mod checkpoint;
mod creation_machine;
pub use checkpoint::{
    AgentResumeProvider, MAXIMUM_WORKBENCH_CHECKPOINT_BYTES, PreparedWorkbenchRestoreBinding,
    RestartProgram, RetainedAgentSession, TerminalFacts, WorkbenchCheckpoint,
    WorkbenchCheckpointError, WorkbenchRestoreError, WorkbenchRestoreTarget,
};
pub use creation_machine::{CreationMachine, OtherMachineLaunch};
mod agent_reports;
mod machine_stops;
mod navigation_icons;
mod panel_agent;
mod report_membership;
mod repositories;
pub use panel_agent::{
    SessionAgent, TerminalAgentBinding, TerminalAgentClock, TerminalAgentExplainContext,
    TerminalAgentNameOwner, TerminalAgentProcessObservation, TerminalAgentProcessOutcome,
    TerminalAgentScreenObservation,
};
pub use repositories::RepositoryFolders;
mod panel_machine;
pub use panel_machine::{PanelMachineChange, PanelMachinePreflight, PreparedPanelMachine};
mod panel_metadata;
mod plugin_panes;
mod popup_source;
mod split_ratios;
mod tab_relocate;
pub use plugin_panes::PluginPaneLaunch;
mod tab_duplicate;
pub use tab_duplicate::TabDuplicatePlan;
mod tab_set_close;
pub use tab_set_close::{
    TabSetCloseAdmission, TabSetCloseBegin, TabSetCloseMemberPlan, TabSetCloseMemberState,
    TabSetClosePlan,
};
mod terminal_membership;
mod workspace_directory;
mod workspace_folders;
mod workspace_group_close;
mod workspace_machine;
pub use workspace_machine::{
    WorkspaceMachineChange, WorkspaceMachineDirectory, WorkspaceMachinePreflight,
};
mod workspace_metadata;
mod workspace_order;
mod workspace_organization;
mod workspace_page;
pub use workspace_organization::idle_dissolve::{
    WorkbenchProjectDissolveAdmission, WorkbenchProjectDissolveBegin,
};
mod worktree_membership;
mod worktree_operation;
pub use workspace_group_close::{WorkspaceGroupCloseMemberPlan, WorkspaceGroupClosePlan};
mod worktree_query;
pub use terminal_membership::{
    WorkbenchTerminalInvariantError, WorkbenchTerminalMembership, WorkbenchTerminalTab,
};
pub use worktree_operation::{
    PreparedWorktreeRebind, WorktreeBegun, WorktreeOperationPlan, WorktreeRebindError,
    WorktreeSourceTarget, WorktreeTogether, without_worktree_sets,
};
mod terminal_launch_failure;
mod terminal_tab_create;
mod workspace_directory_label;
pub use terminal_tab_create::{
    CommittedWorkbenchTabCreate, CommittedWorkbenchTabCreateMetadata, PendingWorkbenchTabCreate,
    PreparedWorkbenchTabCreate, PreparedWorkbenchTabSettlement, StagedWorkbenchTabCreateMetadata,
    WorkbenchSettlementTokenMismatch, WorkbenchTabCreateAdmission, WorkbenchTabCreateBegin,
    WorkbenchTabCreatePreparation, WorkbenchTabCreateRuntimeUnavailableReason,
};
pub use workspace_directory_label::{same_directory, without_trailing_separator};
mod terminal_panel_create;
pub use terminal_panel_create::{
    CommittedWorkbenchPanelCreateMetadata, PendingWorkbenchPanelCreate,
    PreparedWorkbenchPanelCreate, PreparedWorkbenchPanelCreateSettlement,
    StagedWorkbenchPanelCreateMetadata, WorkbenchPanelCreateAdmission, WorkbenchPanelCreateBegin,
    WorkbenchPanelCreatePreparation, WorkbenchPanelCreateSettlementTokenMismatch,
};
mod terminal_binding_selection;
pub use terminal_binding_selection::WorkbenchBindingExposure;
mod terminal_tab_move;
pub use terminal_tab_move::{
    PreparedWorkbenchTabMove, WorkbenchTabMoveAdmission, WorkbenchTabMoveBegin,
    WorkbenchTabMovePreparation,
};
mod terminal_panel_placement;
pub use terminal_panel_placement::{
    PreparedWorkbenchPanelPlacement, WorkbenchPanelPlacementAdmission,
    WorkbenchPanelPlacementBegin, WorkbenchPanelPlacementPreparation,
};
mod terminal_panel_relocate;
pub use terminal_panel_relocate::{
    PreparedWorkbenchPanelRelocate, WorkbenchPanelRelocateAdmission, WorkbenchPanelRelocateBegin,
    WorkbenchPanelRelocatePreparation,
};
mod terminal_tab_close;
pub use terminal_tab_close::{
    CloseContinuationNext, CloseStepObservation, CloseStepPrequeueFailure, CloseStepToken,
    CloseStepTokenMismatch, PreparedWorkbenchTabClose, PreparedWorkbenchTabClosePublication,
    PreparedWorkbenchTabCloseResume, WorkbenchTabCloseAdmission, WorkbenchTabCloseBegin,
    WorkbenchTabCloseInFlight, WorkbenchTabCloseMemberRuntime, WorkbenchTabClosePreparation,
    WorkbenchTabClosePrimaryAdmission, WorkbenchTabClosePublicationError,
    WorkbenchTabCloseResolution, WorkbenchTabCloseResumeAdmission, WorkbenchTabCloseResumeBegin,
    WorkbenchTabCloseResumePreparation, WorkbenchTabCloseRuntimeTarget,
    WorkbenchTabCloseRuntimeUnavailableReason, WorkbenchTabCloseStepTarget,
    WorkbenchTabCloseTarget, WorkbenchWorkspaceCloseAdmission, WorkbenchWorkspaceCloseBegin,
    WorkbenchWorkspaceCloseResumeAdmission, WorkbenchWorkspaceCloseResumeBegin,
    WorkbenchWorkspaceCloseResumePreparation,
};

#[derive(Clone, Debug)]
pub struct WorkbenchGrant {
    session_id: SessionId,
    mutate_navigation: bool,
    create_terminal: bool,
    close_terminal: bool,
    associate_directory: bool,
}

pub struct WorkbenchReadOrNavigationRequest(ReadOrNavigationRequest);

impl WorkbenchReadOrNavigationRequest {
    /// The same request from a Client that reads the projection as `reader` does: a snapshot or
    /// publication read answers what that Client reads.
    #[must_use]
    pub fn for_reader(self, reader: PublicationReader) -> Self {
        Self(match self.0 {
            ReadOrNavigationRequest::SnapshotRead(intent, _) => {
                ReadOrNavigationRequest::SnapshotRead(intent, reader)
            }
            ReadOrNavigationRequest::PublicationRead(intent, _) => {
                ReadOrNavigationRequest::PublicationRead(intent, reader)
            }
            request @ (ReadOrNavigationRequest::LaunchProfileCatalogRead(_)
            | ReadOrNavigationRequest::Command { .. }) => request,
        })
    }
}

#[allow(clippy::large_enum_variant)]
enum ReadOrNavigationRequest {
    SnapshotRead(
        orchbee_workbench_protocol::SnapshotReadIntent,
        PublicationReader,
    ),
    PublicationRead(
        orchbee_workbench_protocol::PublicationReadIntent,
        PublicationReader,
    ),
    LaunchProfileCatalogRead(orchbee_workbench_protocol::WorkbenchLaunchProfileCatalogRead),
    Command {
        command: WorkbenchCommand,
        action: PureWorkbenchAction,
    },
}

impl TryFrom<WorkbenchRequest> for WorkbenchReadOrNavigationRequest {
    type Error = WorkbenchRequest;

    fn try_from(request: WorkbenchRequest) -> Result<Self, Self::Error> {
        match request {
            WorkbenchRequest::SnapshotRead(intent) => Ok(Self(
                ReadOrNavigationRequest::SnapshotRead(intent, PublicationReader::Full),
            )),
            WorkbenchRequest::PublicationRead(intent) => Ok(Self(
                ReadOrNavigationRequest::PublicationRead(intent, PublicationReader::Full),
            )),
            WorkbenchRequest::LaunchProfileCatalogRead(intent) => Ok(Self(
                ReadOrNavigationRequest::LaunchProfileCatalogRead(intent),
            )),
            WorkbenchRequest::Command(command) => {
                let Some(action) = PureWorkbenchAction::from_action(&command.action) else {
                    return Err(WorkbenchRequest::Command(command));
                };
                Ok(Self(ReadOrNavigationRequest::Command { command, action }))
            }
            request @ (WorkbenchRequest::AgentView(_)
            | WorkbenchRequest::TabCloseRead(_)
            | WorkbenchRequest::TabCloseResume(_)
            | WorkbenchRequest::WorkspaceCloseRead(_)
            | WorkbenchRequest::WorkspaceCloseResume(_)
            | WorkbenchRequest::WorktreeListRead(_)
            | WorkbenchRequest::WorktreeOperation(_)
            | WorkbenchRequest::WorktreeQuery(_)
            | WorkbenchRequest::WorkspaceGroupClose(_)
            | WorkbenchRequest::TabSetClose(_)
            | WorkbenchRequest::TabDuplicate(_)
            | WorkbenchRequest::SessionStop(_)
            | WorkbenchRequest::UpdateCheck(_)
            | WorkbenchRequest::MachineRelease(_)
            | WorkbenchRequest::Configuration(_)
            | WorkbenchRequest::CloseOperationRead(_)
            | WorkbenchRequest::Settings(_)
            | WorkbenchRequest::Plugin(_)
            | WorkbenchRequest::AgentIntegration(_)
            | WorkbenchRequest::WindowTitle(_)
            | WorkbenchRequest::Notification(_)
            | WorkbenchRequest::AgentManifests(_)
            | WorkbenchRequest::PanelAgent(_)
            | WorkbenchRequest::PanelMetadata(_)
            | WorkbenchRequest::WorkspaceMetadata(_)
            | WorkbenchRequest::ClientView(_)
            | WorkbenchRequest::WorkspaceGit(_)
            | WorkbenchRequest::WorktreeRemovalFacts(_)
            | WorkbenchRequest::Repositories(_)
            | WorkbenchRequest::CurrentDirectory(_)
            | WorkbenchRequest::AgentCatalog(_)
            | WorkbenchRequest::AgentLookup(_)
            | WorkbenchRequest::TerminalRuntime(_)
            | WorkbenchRequest::NavigationIcons(_)
            | WorkbenchRequest::Processes(_)
            | WorkbenchRequest::Usage(_)
            | WorkbenchRequest::WorkspaceIdle(_)
            | WorkbenchRequest::ConfiguredCommand(_)
            | WorkbenchRequest::Events(_)
            | WorkbenchRequest::PaneGraphics(_)
            | WorkbenchRequest::Pages(_)
            | WorkbenchRequest::PageOperation(_)
            | WorkbenchRequest::PageHost(_)) => Err(request),
        }
    }
}

impl WorkbenchGrant {
    #[must_use]
    pub fn read_only(session_id: SessionId) -> Self {
        Self {
            session_id,
            mutate_navigation: false,
            create_terminal: false,
            close_terminal: false,
            associate_directory: false,
        }
    }
    #[must_use]
    pub fn manage_navigation(session_id: SessionId) -> Self {
        Self {
            session_id,
            mutate_navigation: true,
            create_terminal: false,
            close_terminal: false,
            associate_directory: false,
        }
    }

    #[must_use]
    pub fn manage_navigation_and_terminal_create(session_id: SessionId) -> Self {
        Self {
            session_id,
            mutate_navigation: true,
            create_terminal: true,
            close_terminal: false,
            associate_directory: false,
        }
    }

    /// Adds the independent terminal lifecycle grant, including for read-only Clients.
    #[must_use]
    pub const fn with_terminal_lifecycle(mut self) -> Self {
        self.close_terminal = true;
        self
    }

    /// Adds directory association; navigation authority remains independently required.
    #[must_use]
    pub const fn with_directory_association(mut self) -> Self {
        self.associate_directory = true;
        self
    }
}

/// The committed point-in-time membership slice a Worktree List request
/// resolves and later re-verifies: session identity, revision, and the registered
/// directory record (which carries its owning Worker identity).
#[derive(Clone, Debug)]
pub struct WorktreeListTarget {
    pub session_id: SessionId,
    pub revision: WorkbenchRevision,
    pub directory: Directory,
}

#[derive(Debug)]
pub enum WorktreeListResolution {
    Found(WorktreeListTarget),
    Missing,
    Unavailable,
}

struct SettledRequest {
    command: WorkbenchCommand,
    result: WorkbenchCommandResult,
}

enum RetainedRequest {
    Settled(Box<SettledRequest>),
    PendingTabCreate(Box<terminal_tab_create::PendingTabCreateEntry>),
    PendingPanelCreate(Box<terminal_panel_create::PendingPanelCreateEntry>),
    TabClose(Box<terminal_tab_close::CloseRecord>),
}

impl RetainedRequest {
    fn command(&self) -> &WorkbenchCommand {
        match self {
            Self::Settled(entry) => &entry.command,
            Self::PendingTabCreate(entry) => &entry.command,
            Self::PendingPanelCreate(entry) => &entry.command,
            Self::TabClose(entry) => &entry.command,
        }
    }

    fn replay_result(&self) -> &WorkbenchCommandResult {
        match self {
            Self::Settled(entry) => &entry.result,
            Self::PendingTabCreate(entry) => &entry.pending_result,
            Self::PendingPanelCreate(entry) => &entry.pending_result,
            Self::TabClose(entry) => &entry.result,
        }
    }
}

pub struct WorkbenchAuthority {
    projection: WorkbenchProjectionStore,
    last_identity: u128,
    project_identities: ProjectIdentities,
    ledger: request_ledger::RequestLedger<RetainedRequest>,
    /// The per-Session ephemeral Launch Profile catalog: private Server state
    /// that never enters the public snapshot, journaled only through the same
    /// request ledger as every other command.
    catalog: Vec<LaunchProfileEntry>,
    /// Catalog-private revision, advanced only by committed create/delete —
    /// navigation mutations never touch it.
    catalog_revision: u64,
    retired: bool,
    worktrees: worktree_operation::WorktreeOperations,
    workspace_groups: workspace_group_close::WorkspaceGroupCloses,
    tab_sets: tab_set_close::TabSetCloses,
    tab_duplicates: tab_duplicate::TabDuplicates,
    workspace_metadata: workspace_metadata::WorkspaceMetadata,
    panel_metadata: panel_metadata::PanelMetadata,
    panel_agent: panel_agent::PanelAgents,
    plugin_panes: plugin_panes::Membership,
    // Restart intent, consumed only after a fresh physical binding is admitted.
    restart_directories: BTreeMap<
        orchbee_workbench_protocol::TerminalPresentationId,
        orchbee_workbench_protocol::WorkbenchDirectoryPath,
    >,
    // Kept recent output each restored Presentation replays when it starts; a capture carries an
    // entry only while its Presentation is still unbound.
    restart_outputs: BTreeMap<orchbee_workbench_protocol::TerminalPresentationId, u64>,
    // Pending Agent resume intent: the driver takes an entry when it attempts it, and a capture
    // carries an entry nobody has taken. Taking one never changes the Workbench revision.
    restart_agent_sessions:
        BTreeMap<orchbee_workbench_protocol::TerminalPresentationId, RetainedAgentSession>,
    // How each restored Presentation's terminal had ended before the restart; a restore holds it
    // unbound, and a capture carries an entry only while its Presentation is still unbound.
    restart_ends: BTreeMap<
        orchbee_workbench_protocol::TerminalPresentationId,
        orchbee_workbench_protocol::PresentationTerminalEnd,
    >,
    // What a restart starts for each restored Presentation whose terminal was created with a
    // program of its own; a capture carries an entry only while its Presentation is still unbound.
    restart_programs: BTreeMap<orchbee_workbench_protocol::TerminalPresentationId, RestartProgram>,
    // The saved identity each reopened Workspace and Tab stands in for.
    layout_lineage: checkpoint::LayoutLineage,
    // Each Presentation whose terminal a machine stopped for good, which nothing starts again.
    machine_stops: machine_stops::MachineStops,
    // The folder each open Workspace last used on each machine it left.
    workspace_folders: workspace_folders::WorkspaceFolders,
    // The icon a person chose for each Project and Workspace, which the Session's store keeps in
    // a record of its own.
    navigation_icons: navigation_icons::NavigationIcons,
    // The file contents whose text some Client holds unsaved changes for, which the Client view
    // registry fills; no request removes one.
    unsaved: crate::UnsavedEdits,
    // The pages Desktop windows show as their Peek, which live while their page host does.
    peeks: peek_pages::PeekPages,
    // The side a new Workspace's File Bar takes, which the Session's settings give.
    new_workspace_file_bar: orchbee_workbench_protocol::FileBarSide,
}

impl WorkbenchAuthority {
    pub fn new(session_id: SessionId) -> Result<Self, ContractError> {
        let snapshot = Snapshot {
            protocol_version: ProtocolVersion,
            revision: WorkbenchRevision::new(0),
            session_id,
            navigation: Navigation {
                project_order: Vec::new(),
                directories: Vec::new(),
                workspaces: Vec::new(),
                workspace_order: Vec::new(),
                projects: Vec::new(),
                browser_profiles: Vec::new(),
            },
            terminal_contexts: Vec::new(),
        };
        let encoded = serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot))?;
        Ok(Self {
            projection: WorkbenchProjectionStore::load(&encoded)?,
            last_identity: 1,
            project_identities: ProjectIdentities::Random,
            ledger: request_ledger::RequestLedger::default(),
            catalog: Vec::new(),
            catalog_revision: 0,
            retired: false,
            worktrees: worktree_operation::WorktreeOperations::default(),
            workspace_groups: workspace_group_close::WorkspaceGroupCloses::default(),
            tab_sets: tab_set_close::TabSetCloses::default(),
            tab_duplicates: tab_duplicate::TabDuplicates::default(),
            workspace_metadata: workspace_metadata::WorkspaceMetadata::default(),
            panel_metadata: panel_metadata::PanelMetadata::default(),
            panel_agent: panel_agent::PanelAgents::default(),
            plugin_panes: plugin_panes::Membership::default(),
            restart_directories: BTreeMap::new(),
            restart_outputs: BTreeMap::new(),
            restart_agent_sessions: BTreeMap::new(),
            restart_ends: BTreeMap::new(),
            restart_programs: BTreeMap::new(),
            layout_lineage: checkpoint::LayoutLineage::default(),
            machine_stops: machine_stops::MachineStops::default(),
            workspace_folders: workspace_folders::WorkspaceFolders::default(),
            navigation_icons: navigation_icons::NavigationIcons::default(),
            unsaved: crate::UnsavedEdits::default(),
            peeks: peek_pages::PeekPages::default(),
            new_workspace_file_bar: orchbee_workbench_protocol::FileBarSide::Right,
        })
    }

    /// Sets the side a new Workspace's File Bar takes from now on; Workspaces already open keep
    /// theirs.
    pub fn set_new_workspace_file_bar(&mut self, side: orchbee_workbench_protocol::FileBarSide) {
        self.new_workspace_file_bar = side;
    }

    /// Gives the Workspace `workspace_id` that `candidate` adds its File Bar on the side new
    /// Workspaces take, answering `last_identity` past what that takes: on the left a layout from
    /// the next four identities, on the right none, the layout it shows without one.
    fn place_new_file_bar(
        &self,
        candidate: &mut Snapshot,
        workspace_id: &WorkbenchWorkspaceId,
        last_identity: u128,
    ) -> Result<u128, PlanFailure> {
        if self.new_workspace_file_bar.is_right() {
            return Ok(last_identity);
        }
        let top = allocate(last_identity, 4)?;
        let workspace = candidate
            .navigation
            .workspaces
            .iter_mut()
            .find(|workspace| &workspace.workspace_id == workspace_id)
            .ok_or(PlanFailure::Internal)?;
        workspace.layout = Some(docked_area::single(
            &workspace.terminal_context_id,
            self.new_workspace_file_bar,
            top,
        )?);
        Ok(top)
    }

    #[must_use]
    pub fn session_id(&self) -> &SessionId {
        &self.projection.snapshot().session_id
    }

    /// Whether an operation this authority retains is still pending: a terminal Tab or Panel
    /// creation not yet settled, or a Worktree operation, Workspace group close, Tab set close or
    /// Tab duplication not yet ended.
    #[must_use]
    pub fn operation_pending(&self) -> bool {
        self.ledger.in_flight().any(|(_, request)| {
            matches!(
                request,
                RetainedRequest::PendingTabCreate(_) | RetainedRequest::PendingPanelCreate(_)
            )
        }) || self.worktrees_pending()
            || self.workspace_group_close_active()
            || self.tab_sets_pending()
            || self.tab_duplicates_pending()
    }

    /// The committed projection head. Callers already hold the coordinator
    /// lock, so the returned snapshot is a consistent join with any retained
    /// terminal facts resolved under the same acquisition.
    #[must_use]
    pub fn snapshot(&self) -> &Snapshot {
        self.projection.snapshot()
    }
    /// Shared ephemeral visual owner; production consumers hold the canonical owner before this lock.
    pub fn graphics_owner(&self) -> std::sync::Arc<std::sync::Mutex<crate::PaneGraphicsAuthority>> {
        self.projection.graphics()
    }
    pub fn event_journal(&self) -> crate::SessionEventJournal {
        self.projection.events()
    }

    /// Resolves the stable Directory identity for the Worktree
    /// List path against the projection snapshot; `Unavailable` means the
    /// authority itself is retired, `Missing` means absent membership.
    pub fn worktree_list_target(
        &self,
        directory_id: &WorkbenchDirectoryId,
    ) -> WorktreeListResolution {
        if self.retired {
            return WorktreeListResolution::Unavailable;
        }
        let snapshot = self.projection.snapshot();
        let Some(directory) = snapshot.navigation.directory(directory_id) else {
            return WorktreeListResolution::Missing;
        };
        WorktreeListResolution::Found(WorktreeListTarget {
            session_id: snapshot.session_id.clone(),
            revision: snapshot.revision,
            directory: directory.clone(),
        })
    }

    pub fn execute(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchReadOrNavigationRequest,
    ) -> WorkbenchResponse {
        match request.0 {
            ReadOrNavigationRequest::SnapshotRead(intent, reader) => {
                let authorized = grant.is_some_and(|grant| grant.session_id == *self.session_id());
                let outcome = if !authorized {
                    WorkbenchSnapshotOutcome::Denied {}
                } else if self.retired {
                    WorkbenchSnapshotOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                } else {
                    WorkbenchSnapshotOutcome::Available {
                        snapshot: self.projection.snapshot_for(reader),
                    }
                };
                WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome,
                })
            }
            ReadOrNavigationRequest::PublicationRead(intent, reader) => {
                let authorized = grant.is_some_and(|grant| grant.session_id == *self.session_id());
                let outcome = if !authorized {
                    WorkbenchPublicationOutcome::Denied {}
                } else if self.retired {
                    WorkbenchPublicationOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                } else {
                    self.publication_outcome(intent.known_revision, reader)
                };
                WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome,
                })
            }
            ReadOrNavigationRequest::LaunchProfileCatalogRead(intent) => {
                let authorized = grant.is_some_and(|grant| grant.session_id == *self.session_id());
                let outcome = if !authorized {
                    LaunchProfileCatalogOutcome::Denied {}
                } else if self.retired {
                    LaunchProfileCatalogOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                } else {
                    match self.catalog_outcome(intent.selector.as_ref()) {
                        Ok(outcome) => outcome,
                        Err(()) => LaunchProfileCatalogOutcome::Unavailable {
                            reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                        },
                    }
                };
                WorkbenchResponse::LaunchProfileCatalog(WorkbenchLaunchProfileCatalogResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome,
                })
            }
            ReadOrNavigationRequest::Command { command, action } => {
                let authorized = grant.is_some_and(|grant| {
                    grant.session_id == *self.session_id() && grant.mutate_navigation
                });
                let command_result = if authorized {
                    self.command(command, action)
                } else {
                    result(&command, WorkbenchCommandOutcome::Denied {})
                };
                WorkbenchResponse::Command(command_result)
            }
        }
    }

    /// Builds the committed-publication replay for `known_revision`. A batch that cannot fit the
    /// snapshot-result envelope degrades to a single current Snapshot; that Snapshot already passed
    /// its own encoded bound when it was committed.
    fn publication_outcome(
        &self,
        known_revision: WorkbenchRevision,
        reader: PublicationReader,
    ) -> WorkbenchPublicationOutcome {
        let batch = self.projection.publications_since(known_revision, reader);
        if batch.is_empty() {
            return WorkbenchPublicationOutcome::Current {
                revision: self.projection.snapshot().revision,
            };
        }
        let documents = batch
            .iter()
            .map(|publication| match publication {
                WorkbenchPublication::Delta(delta) => {
                    WorkbenchPublicationDocument::Delta(delta.clone())
                }
                WorkbenchPublication::Snapshot(snapshot) => {
                    WorkbenchPublicationDocument::Snapshot(snapshot.clone())
                }
            })
            .collect::<Vec<_>>();
        if self.publication_batch_fits(&documents) {
            return WorkbenchPublicationOutcome::Published {
                publications: documents,
            };
        }
        let snapshot = vec![WorkbenchPublicationDocument::Snapshot(
            self.projection.snapshot_for(reader),
        )];
        if self.publication_batch_fits(&snapshot) {
            WorkbenchPublicationOutcome::Published {
                publications: snapshot,
            }
        } else {
            WorkbenchPublicationOutcome::Unavailable {
                reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
            }
        }
    }

    /// Serializes a candidate `published` outcome to prove the encoded envelope and every nested
    /// document fit their bounds before the outcome is emitted.
    fn publication_batch_fits(&self, documents: &[WorkbenchPublicationDocument]) -> bool {
        let Ok(request_id) = WorkbenchRequestId::parse("00000000000000000000000000000001") else {
            return false;
        };
        serialize_workbench_response(&WorkbenchResponse::Publication(
            WorkbenchPublicationResult {
                protocol_version: ProtocolVersion,
                request_id,
                outcome: WorkbenchPublicationOutcome::Published {
                    publications: documents.to_vec(),
                },
            },
        ))
        .is_ok()
    }

    /// Resolves the catalog read under the same lock that owns the catalog:
    /// `None` lists every entry, `Some` resolves exactly one profile by
    /// id-first selector semantics. The returned outcome is preflighted
    /// through the typed response serializer before emission, so an
    /// encodable-but-oversize catalog degrades to `Unavailable` instead of
    /// escaping the frame bound.
    fn catalog_outcome(
        &self,
        selector: Option<&LaunchProfileSelector>,
    ) -> Result<LaunchProfileCatalogOutcome, ()> {
        let outcome = match selector {
            None => LaunchProfileCatalogOutcome::Catalog {
                session_id: self.session_id().clone(),
                catalog_revision: LaunchProfileCatalogRevision::new(self.catalog_revision),
                entries: self.catalog.clone(),
            },
            Some(selector) => match resolve_profile_selector(&self.catalog, selector) {
                ProfileSelectorResolution::Found(entry) => LaunchProfileCatalogOutcome::Profile {
                    session_id: self.session_id().clone(),
                    catalog_revision: LaunchProfileCatalogRevision::new(self.catalog_revision),
                    profile: entry.clone(),
                },
                ProfileSelectorResolution::NotFound => LaunchProfileCatalogOutcome::NotFound {},
                ProfileSelectorResolution::Ambiguous(candidate_ids) => {
                    LaunchProfileCatalogOutcome::Ambiguous { candidate_ids }
                }
            },
        };
        self.catalog_result_fits(&outcome)
            .then_some(outcome)
            .ok_or(())
    }

    /// Serializes a candidate catalog outcome through the full typed response
    /// envelope — the same serialize-before-emit proof `publication_batch_fits`
    /// performs — so the dedicated variant cap is verified, never assumed.
    fn catalog_result_fits(&self, outcome: &LaunchProfileCatalogOutcome) -> bool {
        let Ok(request_id) = WorkbenchRequestId::parse("00000000000000000000000000000001") else {
            return false;
        };
        serialize_workbench_response(&WorkbenchResponse::LaunchProfileCatalog(
            WorkbenchLaunchProfileCatalogResult {
                protocol_version: ProtocolVersion,
                request_id,
                outcome: outcome.clone(),
            },
        ))
        .is_ok()
    }

    fn command(
        &mut self,
        command: WorkbenchCommand,
        action: PureWorkbenchAction,
    ) -> WorkbenchCommandResult {
        if let Some(result) = self.command_preflight(&command) {
            return result;
        }
        let plan = match self.plan(&command, action) {
            Ok(plan) => plan,
            Err(PlanFailure::Rejected(reason)) => self.settled(self.rejected(reason)),
            Err(PlanFailure::Internal) => return self.retire(&command),
        };
        match self.prepare_command_commit(command, plan) {
            Ok(prepared) => prepared.commit(),
            Err(result) => *result,
        }
    }

    fn command_preflight(&self, command: &WorkbenchCommand) -> Option<WorkbenchCommandResult> {
        if self.retired {
            return Some(result(
                command,
                unavailable(WorkbenchCommandUnavailableReason::ServiceUnavailable),
            ));
        }
        if let Some(settled) = self.ledger.get(&command.request_id) {
            return Some(if settled.command() == command {
                settled.replay_result().clone()
            } else {
                result(
                    command,
                    self.rejected(WorkbenchRejectionReason::RequestIdentityConflict),
                )
            });
        }
        if !self.ledger.admits(0) {
            return Some(result(
                command,
                unavailable(WorkbenchCommandUnavailableReason::RequestLedgerFull),
            ));
        }
        None
    }

    fn prepare_command_commit(
        &mut self,
        command: WorkbenchCommand,
        plan: CommitPlan,
    ) -> Result<PreparedCommandCommit<'_>, Box<WorkbenchCommandResult>> {
        let response = result(&command, plan.outcome);
        let Some(charge) = ledger_size(&command, &response) else {
            return Err(Box::new(self.retire(&command)));
        };
        if !self.ledger.admits(charge) {
            return Err(Box::new(result(
                &command,
                unavailable(WorkbenchCommandUnavailableReason::RequestLedgerFull),
            )));
        }
        let retained = Box::new(SettledRequest {
            command,
            result: response.clone(),
        });
        Ok(PreparedCommandCommit {
            authority: self,
            projection: plan.projection,
            last_identity: plan.last_identity,
            catalog_next: plan.catalog_next,
            peek: plan.peek,
            charge,
            retained,
            response,
        })
    }

    /// Retains `request` as one in flight, charging the `charge` bytes the ledger admitted, once
    /// its own effect is committed.
    fn retain_request(&mut self, request: RetainedRequest, charge: usize) {
        let command = request.command();
        let request_id = command.request_id.clone();
        let named = command.expected_revision;
        let current = self.projection.snapshot().revision;
        self.ledger
            .insert(request_id, request, named, charge, current);
    }

    /// Whether a draft's `command`, which takes no revision check, must still be refused as one: a
    /// replay of a request the ledger no longer retains would put an older draft over the present
    /// one, and a revision the Session has not reached could never tell such a replay apart.
    fn draft_command_refused(&self, command: &WorkbenchCommand) -> bool {
        command.expected_revision > self.projection.snapshot().revision
            || self.ledger.may_replay(command.expected_revision)
    }

    fn retain_rejection(
        &mut self,
        command: WorkbenchCommand,
        reason: WorkbenchRejectionReason,
    ) -> WorkbenchCommandResult {
        self.retain_outcome(command, self.rejected(reason))
    }

    /// Journals a zero-mutation settled outcome — a typed resolution failure
    /// such as `LaunchProfileUnavailable` — so an identical request replay
    /// returns the same retained result instead of re-resolving.
    pub(crate) fn retain_outcome(
        &mut self,
        command: WorkbenchCommand,
        outcome: WorkbenchCommandOutcome,
    ) -> WorkbenchCommandResult {
        match self.prepare_command_commit(command, self.settled(outcome)) {
            Ok(prepared) => prepared.commit(),
            Err(result) => *result,
        }
    }

    fn settled(&self, outcome: WorkbenchCommandOutcome) -> CommitPlan {
        CommitPlan {
            projection: None,
            last_identity: None,
            catalog_next: None,
            peek: None,
            outcome,
        }
    }

    fn rejected(&self, reason: WorkbenchRejectionReason) -> WorkbenchCommandOutcome {
        WorkbenchCommandOutcome::Rejected {
            revision: self.projection.snapshot().revision,
            reason,
        }
    }

    fn retire(&mut self, command: &WorkbenchCommand) -> WorkbenchCommandResult {
        self.retired = true;
        result(
            command,
            unavailable(WorkbenchCommandUnavailableReason::ServiceUnavailable),
        )
    }

    fn plan(
        &self,
        command: &WorkbenchCommand,
        action: PureWorkbenchAction,
    ) -> Result<CommitPlan, PlanFailure> {
        let current = self.projection.snapshot();
        if command.session_id != current.session_id {
            return reject(WorkbenchRejectionReason::SessionMismatch);
        }
        // A draft's update is decided against the draft it names, so the last one wins.
        let refused = if matches!(action, PureWorkbenchAction::PanelUpdateAgentDraft { .. }) {
            self.draft_command_refused(command)
        } else {
            command.expected_revision != current.revision
        };
        if refused {
            return reject(WorkbenchRejectionReason::RevisionMismatch);
        }
        let mut candidate = current.clone();
        let mut last_identity = self.last_identity;
        let mut catalog_next = None;
        let mut peek = None;
        let outcome =
            match action {
                PureWorkbenchAction::TabCreateLayout {
                    terminal_context_id,
                    label,
                    automatic_label,
                    layout,
                } => {
                    if self.open_close_fences_context(&terminal_context_id) {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    let context = candidate
                        .terminal_contexts
                        .iter_mut()
                        .find(|context| context.terminal_context_id == terminal_context_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TerminalContextUnavailable,
                        ))?;
                    // The Session holds no more pages than its registry lists, its Peek pages
                    // included.
                    layout_create::admit_pages(
                        &layout,
                        self.web_pages().count() + self.peek_pages().count(),
                    )?;
                    let tab_id = layout_create::materialize(
                        context,
                        &layout,
                        &label,
                        automatic_label,
                        &mut last_identity,
                    )?;
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::TabLayoutCreated {
                        revision,
                        terminal_context_id,
                        tab_id,
                    }
                }
                PureWorkbenchAction::ProjectCreate { label, project_id } => {
                    if let Some(named) = &project_id {
                        // A Session still on counter identities takes no named one, which
                        // would leave it with both forms.
                        if self.project_identities == ProjectIdentities::Counter {
                            return Ok(self.settled(unavailable(
                                WorkbenchCommandUnavailableReason::ServiceUnavailable,
                            )));
                        }
                        if candidate.navigation.project(named).is_some() {
                            return Ok(self.unchanged());
                        }
                    }
                    if candidate.navigation.projects.len() >= MAXIMUM_PROJECTS {
                        return reject(WorkbenchRejectionReason::ResourceLimit);
                    }
                    let project_id = match project_id {
                        Some(project_id) => project_id,
                        None => new_project_identity(
                            self.project_identities,
                            &candidate.navigation,
                            &mut last_identity,
                            &candidate.session_id,
                        )?,
                    };
                    let revision = self.next_revision()?;
                    candidate.navigation.add_project(Project {
                        project_id: project_id.clone(),
                        label: label.as_str().to_owned(),
                    });
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::ProjectCreated {
                        revision,
                        project_id,
                    }
                }
                PureWorkbenchAction::ProjectRename { project_id, label } => {
                    let project = candidate
                        .navigation
                        .projects
                        .iter_mut()
                        .find(|project| project.project_id == project_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::ProjectUnavailable,
                        ))?;
                    if project.label == label.as_str() {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    project.label = label.as_str().to_owned();
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::Renamed { revision }
                }
                PureWorkbenchAction::WorkspaceCreate { project_id, label } => {
                    workspace_organization::admit_project_member(
                        &candidate.navigation,
                        project_id.as_ref(),
                    )?;
                    if candidate.navigation.workspaces.len() >= MAXIMUM_WORKSPACES
                        || candidate.terminal_contexts.len() >= MAXIMUM_TERMINAL_CONTEXTS
                    {
                        return reject(WorkbenchRejectionReason::ResourceLimit);
                    }
                    last_identity = allocate(last_identity, 2)?;
                    let workspace_id = WorkbenchWorkspaceId::parse(&identity(last_identity - 1))
                        .map_err(|_error| PlanFailure::Internal)?;
                    let terminal_context_id =
                        WorkbenchTerminalContextId::parse(&identity(last_identity))
                            .map_err(|_error| PlanFailure::Internal)?;
                    let revision = self.next_revision()?;
                    candidate.navigation.workspaces.push(Workspace {
                        layout: None,
                        terminal_directory: None,
                        automatic_label: false,
                        project_id,
                        workspace_id: workspace_id.clone(),
                        primary_directory_id: None,
                        terminal_context_id: terminal_context_id.clone(),
                        label: label.as_str().to_owned(),
                    });
                    workspace_organization::append_workspace_order(
                        &mut candidate.navigation,
                        &workspace_id,
                    );
                    candidate
                        .terminal_contexts
                        .push(empty_context(terminal_context_id.clone()));
                    last_identity =
                        self.place_new_file_bar(&mut candidate, &workspace_id, last_identity)?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WorkspaceCreated {
                        revision,
                        workspace_id,
                        terminal_context_id,
                    }
                }
                PureWorkbenchAction::WorkspaceRename {
                    workspace_id,
                    label,
                } => {
                    let workspace = candidate
                        .navigation
                        .workspaces
                        .iter_mut()
                        .find(|workspace| workspace.workspace_id == workspace_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::WorkspaceUnavailable,
                        ))?;
                    // A rename fixes an automatic label, so equal text still changes its mode.
                    if workspace.label == label.as_str() && !workspace.automatic_label {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    workspace.label = label.as_str().to_owned();
                    workspace.automatic_label = false;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::Renamed { revision }
                }
                PureWorkbenchAction::WorkspaceSetProject {
                    workspace_id,
                    project_id,
                } => {
                    let workspace = candidate.navigation.workspace(&workspace_id).ok_or(
                        PlanFailure::Rejected(WorkbenchRejectionReason::WorkspaceUnavailable),
                    )?;
                    if workspace.project_id == project_id {
                        return Ok(self.unchanged());
                    }
                    if self.workspace_organization_busy(&workspace_id) {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    workspace_organization::admit_project_member(
                        &candidate.navigation,
                        project_id.as_ref(),
                    )?;
                    candidate
                        .navigation
                        .workspaces
                        .iter_mut()
                        .find(|workspace| workspace.workspace_id == workspace_id)
                        .ok_or(PlanFailure::Internal)?
                        .project_id = project_id.clone();
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WorkspaceProjectChanged {
                        revision,
                        workspace_id,
                        project_id,
                    }
                }
                PureWorkbenchAction::WorkspaceCreateProject {
                    workspace_id,
                    label,
                } => {
                    if candidate.navigation.workspace(&workspace_id).is_none() {
                        return reject(WorkbenchRejectionReason::WorkspaceUnavailable);
                    }
                    if self.workspace_organization_busy(&workspace_id) {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    if candidate.navigation.projects.len() >= MAXIMUM_PROJECTS {
                        return reject(WorkbenchRejectionReason::ResourceLimit);
                    }
                    let project_id = workspace_organization::PreparedPlacement::Create {
                        label,
                        source: Some(workspace_id.clone()),
                        identities: self.project_identities,
                    }
                    .apply(
                        &mut candidate.navigation,
                        &mut last_identity,
                        &candidate.session_id,
                    )?;
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WorkspaceProjectChanged {
                        revision,
                        workspace_id,
                        project_id,
                    }
                }
                PureWorkbenchAction::ProjectDissolve { project_id } => {
                    if candidate.navigation.project(&project_id).is_none() {
                        return reject(WorkbenchRejectionReason::ProjectUnavailable);
                    }
                    if candidate
                        .navigation
                        .workspaces_in_project(Some(&project_id))
                        .any(|workspace| self.workspace_organization_busy(&workspace.workspace_id))
                    {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    candidate
                        .navigation
                        .projects
                        .retain(|project| project.project_id != project_id);
                    candidate
                        .navigation
                        .project_order
                        .retain(|id| id != &project_id);
                    for workspace in &mut candidate.navigation.workspaces {
                        if workspace.project_id.as_ref() == Some(&project_id) {
                            workspace.project_id = None;
                        }
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::ProjectDissolved {
                        revision,
                        project_id,
                    }
                }
                action @ (PureWorkbenchAction::WorkspaceMove { .. }
                | PureWorkbenchAction::WorkspaceMoveBlock { .. }) => {
                    let Some(order) = workspace_order::reorder(&candidate.navigation, &action)?
                    else {
                        return Ok(self.unchanged());
                    };
                    let revision = self.next_revision()?;
                    candidate.navigation.workspace_order = order.ids().to_vec();
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WorkspacesReordered {
                        revision,
                        workspace_order: order,
                    }
                }
                PureWorkbenchAction::TabRename {
                    terminal_context_id,
                    tab_id,
                    label,
                } => {
                    let context = candidate
                        .terminal_contexts
                        .iter_mut()
                        .find(|context| context.terminal_context_id == terminal_context_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TerminalContextUnavailable,
                        ))?;
                    let tab = context
                        .tabs
                        .iter_mut()
                        .find(|tab| tab.tab_id == tab_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TabUnavailable,
                        ))?;
                    if !tab.automatic_label && tab.label == label.as_str() {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    tab.label = label.as_str().to_owned();
                    tab.automatic_label = false;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::Renamed { revision }
                }
                PureWorkbenchAction::NavigationConfigure { operation } => {
                    if let orchbee_workbench_protocol::NavigationConfiguration::MoveWorkspace {
                        workspace_id,
                        ..
                    } = &operation
                        && self.workspace_organization_busy(workspace_id)
                    {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    let Some(navigation) = orchbee_workbench_protocol::configure_navigation(
                        &candidate.navigation,
                        &operation,
                    )
                    .map_err(PlanFailure::Rejected)?
                    else {
                        return Ok(self.unchanged());
                    };
                    candidate.navigation = navigation;
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::NavigationConfigured { revision }
                }
                PureWorkbenchAction::TabsConfigure {
                    terminal_context_id,
                    operation,
                } => {
                    if self.open_close_fences_context(&terminal_context_id) {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    // A Tab given its Workspace's machine takes its Workspace's again.
                    let operation = match operation {
                        orchbee_workbench_protocol::TabConfiguration::SetMachine {
                            tab_id,
                            machine,
                        } => {
                            let workspace =
                                candidate.navigation.context_placement(&terminal_context_id);
                            orchbee_workbench_protocol::TabConfiguration::SetMachine {
                                tab_id,
                                machine: machine.filter(|machine| *machine != workspace),
                            }
                        }
                        operation => operation,
                    };
                    let context = candidate
                        .terminal_contexts
                        .iter_mut()
                        .find(|context| context.terminal_context_id == terminal_context_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TerminalContextUnavailable,
                        ))?;
                    let group_id = if operation.creates_group() {
                        last_identity = allocate(last_identity, 1)?;
                        Some(
                            orchbee_workbench_protocol::WorkbenchTabGroupId::parse(&identity(
                                last_identity,
                            ))
                            .map_err(|_| PlanFailure::Internal)?,
                        )
                    } else {
                        None
                    };
                    let Some(configured) = orchbee_workbench_protocol::configure_tabs(
                        context,
                        &operation,
                        group_id.as_ref(),
                    )
                    .map_err(PlanFailure::Rejected)?
                    else {
                        return Ok(self.unchanged());
                    };
                    *context = configured;
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::TabsConfigured { revision, group_id }
                }
                PureWorkbenchAction::PanelUpdateAgentDraft {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id,
                    draft,
                } => {
                    let held = candidate
                        .terminal_contexts
                        .iter_mut()
                        .find(|context| context.terminal_context_id == terminal_context_id)
                        .and_then(|context| {
                            context.tabs.iter_mut().find(|tab| tab.tab_id == tab_id)
                        })
                        .and_then(|tab| tab.root.panel_mut(&panel_id))
                        .and_then(|panel| panel.sole_terminal_mut())
                        .map(|terminal| &mut terminal.primary_presentation)
                        .filter(|primary| {
                            primary.presentation_id == presentation_id && primary.binding.is_none()
                        })
                        .and_then(|primary| primary.agent_draft.as_mut())
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::PanelUnavailable,
                        ))?;
                    if **held == *draft {
                        return Ok(self.settled(WorkbenchCommandOutcome::AgentDraftUpdated {
                            revision: current.revision,
                        }));
                    }
                    let revision = self.next_revision()?;
                    *held = draft;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::AgentDraftUpdated { revision }
                }
                PureWorkbenchAction::PanelRename {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    label,
                } => {
                    let context = candidate
                        .terminal_contexts
                        .iter_mut()
                        .find(|context| context.terminal_context_id == terminal_context_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TerminalContextUnavailable,
                        ))?;
                    let tab = context
                        .tabs
                        .iter_mut()
                        .find(|tab| tab.tab_id == tab_id)
                        .ok_or(PlanFailure::Rejected(
                            WorkbenchRejectionReason::TabUnavailable,
                        ))?;
                    let presentation = panel_primary_mut(&mut tab.root, &panel_id)?;
                    if presentation.custom_label.as_ref() == label.custom_label() {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    presentation.custom_label = label.custom_label().cloned();
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::Renamed { revision }
                }
                PureWorkbenchAction::AreaMerge {
                    terminal_context_id,
                    target_terminal_context_id,
                } => {
                    area_merge::merge(
                        &mut candidate,
                        &terminal_context_id,
                        &target_terminal_context_id,
                    )?;
                    // A Workspace Close removes every Area it was accepted over, and a terminal
                    // still settling in the source Area would no longer find its Tab there. Typed
                    // refusals come first.
                    if self.open_close_fences_context(&terminal_context_id)
                        || self.pending_terminal_covers_context(&terminal_context_id)
                    {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::AreaMerged {
                        revision,
                        target_terminal_context_id,
                    }
                }
                PureWorkbenchAction::TabRelocate {
                    terminal_context_id,
                    moved,
                    destination,
                } => match self.plan_tab_relocate(
                    &mut candidate,
                    &mut last_identity,
                    &terminal_context_id,
                    &moved,
                    &destination,
                )? {
                    tab_relocate::TabRelocatePlan::Busy => {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    tab_relocate::TabRelocatePlan::Relocated {
                        terminal_context_id,
                        tab_id,
                    } => {
                        let revision = self.next_revision()?;
                        candidate.revision = revision;
                        WorkbenchCommandOutcome::TabRelocated {
                            revision,
                            terminal_context_id,
                            tab_id,
                        }
                    }
                },
                PureWorkbenchAction::AreaRelocate {
                    workspace_id,
                    area,
                    destination,
                } => match self.plan_area_relocate(
                    &mut candidate,
                    &mut last_identity,
                    &workspace_id,
                    &area,
                    &destination,
                )? {
                    area_relocate::AreaRelocatePlan::Busy => {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    area_relocate::AreaRelocatePlan::Relocated => {
                        let revision = self.next_revision()?;
                        candidate.revision = revision;
                        WorkbenchCommandOutcome::AreaRelocated { revision }
                    }
                },
                PureWorkbenchAction::AreaSplitRatioSet {
                    workspace_id,
                    split_id,
                    previous_ratio,
                    ratio,
                } => {
                    if !split_ratios::set_area(
                        &mut candidate,
                        &workspace_id,
                        &split_id,
                        previous_ratio,
                        ratio,
                    )? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::SplitRatioConfigured { revision }
                }
                PureWorkbenchAction::ContentMove {
                    source,
                    destination,
                } => match self.plan_content_move(
                    &mut candidate,
                    &mut last_identity,
                    &source,
                    &destination,
                )? {
                    content_move::ContentMovePlan::Busy => {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    content_move::ContentMovePlan::Unchanged => return Ok(self.unchanged()),
                    content_move::ContentMovePlan::Moved {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                    } => {
                        let revision = self.next_revision()?;
                        candidate.revision = revision;
                        WorkbenchCommandOutcome::ContentMoved {
                            revision,
                            content_id: source.content_id,
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        }
                    }
                },
                PureWorkbenchAction::FileContentOpen(open) => {
                    match self.plan_file_open(&mut candidate, &mut last_identity, &open)? {
                        file_content::FileOpenPlan::Busy => {
                            return Ok(self.settled(unavailable(
                                WorkbenchCommandUnavailableReason::TerminalBusy,
                            )));
                        }
                        // The same view is already open: name it and commit nothing.
                        file_content::FileOpenPlan::Existing(place) => {
                            return Ok(self.settled(place.opened(current.revision, true)));
                        }
                        file_content::FileOpenPlan::Opened(place) => {
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            place.opened(revision, false)
                        }
                    }
                }
                PureWorkbenchAction::FileContentUpdate {
                    content_id,
                    label,
                    path,
                    editor,
                } => {
                    if !file_content::update(
                        &mut candidate,
                        &content_id,
                        label.as_ref(),
                        path.as_ref(),
                        editor.as_ref(),
                    )? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::FileContentUpdated { revision }
                }
                PureWorkbenchAction::WorkspacePageOpen {
                    workspace_id,
                    page,
                    raised,
                } => {
                    match self.plan_page_open(
                        &mut candidate,
                        &mut last_identity,
                        &workspace_id,
                        page,
                        raised,
                    )? {
                        workspace_page::PageOpenPlan::Busy => {
                            return Ok(self.settled(unavailable(
                                WorkbenchCommandUnavailableReason::TerminalBusy,
                            )));
                        }
                        // It is open as asked for: name it and commit nothing.
                        workspace_page::PageOpenPlan::Shown {
                            place,
                            how: how @ workspace_page::Shown::Unchanged,
                        } => return Ok(self.settled(place.opened(current.revision, how))),
                        workspace_page::PageOpenPlan::Shown { place, how } => {
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            place.opened(revision, how)
                        }
                    }
                }
                PureWorkbenchAction::ProcessesContentUpdate { content_id, view } => {
                    if !workspace_page::update_processes(&mut candidate, &content_id, view)? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::ProcessesContentUpdated { revision }
                }
                PureWorkbenchAction::WebContentOpen(open) => {
                    match self.plan_web_open(&mut candidate, &mut last_identity, &open)? {
                        web_content::WebOpenPlan::Busy => {
                            return Ok(self.settled(unavailable(
                                WorkbenchCommandUnavailableReason::TerminalBusy,
                            )));
                        }
                        // The Area already shows the same page: name it and commit nothing.
                        web_content::WebOpenPlan::Existing(place) => {
                            return Ok(self.settled(place.opened(current.revision)));
                        }
                        web_content::WebOpenPlan::Opened(place) => {
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            peek = open.adopt.clone().map(peek_pages::PeekChange::EnterLayout);
                            place.opened(revision)
                        }
                    }
                }
                PureWorkbenchAction::WebContentSetMachine {
                    content_id,
                    machine,
                } => {
                    if self.peeks.contains(&content_id) {
                        return self.peek_moved(content_id, &machine);
                    }
                    if !web_content::set_machine(&mut candidate, &content_id, &machine)? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WebContentUpdated { revision }
                }
                PureWorkbenchAction::WebContentSetProfile {
                    content_id,
                    profile,
                } => {
                    if self.peeks.contains(&content_id) {
                        return self.peek_profiled(content_id, &profile);
                    }
                    if !web_content::set_profile(
                        &mut candidate,
                        self.peeks.profiles(),
                        &mut last_identity,
                        &content_id,
                        &profile,
                    )? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::WebContentUpdated { revision }
                }
                PureWorkbenchAction::BrowserProfileCreate { name } => {
                    let profile_id =
                        browser_profiles::create(&mut candidate, &mut last_identity, &name)?;
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::BrowserProfileCreated {
                        revision,
                        profile_id,
                    }
                }
                PureWorkbenchAction::BrowserProfileChange { profile_id, event } => {
                    match browser_profiles::change(
                        &mut candidate,
                        self.peeks.profiles(),
                        &profile_id,
                        event,
                    )? {
                        // Nothing changes: the page host clears the logins while its inbox lists
                        // the profile.
                        browser_profiles::Step::AskAgain => {
                            return Ok(self.settled(
                                WorkbenchCommandOutcome::BrowserProfileDeleting {
                                    revision: current.revision,
                                },
                            ));
                        }
                        browser_profiles::Step::MarkDeleting => {
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            WorkbenchCommandOutcome::BrowserProfileDeleting { revision }
                        }
                        browser_profiles::Step::Remove => {
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            WorkbenchCommandOutcome::BrowserProfileDeleted { revision }
                        }
                    }
                }
                PureWorkbenchAction::SplitRatioSet {
                    terminal_context_id,
                    tab_id,
                    split,
                    previous_ratio,
                    ratio,
                } => {
                    if self.open_close_fences_context(&terminal_context_id) {
                        return Ok(self.settled(unavailable(
                            WorkbenchCommandUnavailableReason::TerminalBusy,
                        )));
                    }
                    if !split_ratios::set(
                        &mut candidate,
                        &terminal_context_id,
                        &tab_id,
                        &split,
                        previous_ratio,
                        ratio,
                    )? {
                        return Ok(self.unchanged());
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    WorkbenchCommandOutcome::SplitRatioConfigured { revision }
                }
                PureWorkbenchAction::LaunchProfileCreate { name, launch } => {
                    if self.catalog.len() >= MAXIMUM_LAUNCH_PROFILE_ENTRIES {
                        return reject(WorkbenchRejectionReason::ResourceLimit);
                    }
                    let catalog_revision =
                        self.catalog_revision
                            .checked_add(1)
                            .ok_or(PlanFailure::Rejected(
                                WorkbenchRejectionReason::RevisionExhausted,
                            ))?;
                    last_identity = allocate(last_identity, 1)?;
                    let profile_id = LaunchProfileId::parse(&format!(
                        "{}:{}",
                        current.session_id.as_str(),
                        identity(last_identity)
                    ))
                    .map_err(|_error| PlanFailure::Internal)?;
                    let mut entries = self.catalog.clone();
                    entries.push(LaunchProfileEntry {
                        profile_id: profile_id.clone(),
                        name,
                        launch,
                    });
                    if catalog_serialized_size(&entries)
                        .is_none_or(|size| size > MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES)
                    {
                        return reject(WorkbenchRejectionReason::ResourceLimit);
                    }
                    let revision = self.next_revision()?;
                    candidate.revision = revision;
                    catalog_next = Some((entries, catalog_revision));
                    WorkbenchCommandOutcome::LaunchProfileCreated {
                        revision,
                        catalog_revision: LaunchProfileCatalogRevision::new(catalog_revision),
                        profile_id,
                    }
                }
                PureWorkbenchAction::LaunchProfileDelete { selector } => {
                    match resolve_profile_selector(&self.catalog, &selector) {
                        ProfileSelectorResolution::NotFound => {
                            return Ok(
                                self.settled(WorkbenchCommandOutcome::LaunchProfileUnavailable {})
                            );
                        }
                        ProfileSelectorResolution::Ambiguous(candidate_ids) => {
                            return Ok(self.settled(
                                WorkbenchCommandOutcome::LaunchProfileAmbiguous { candidate_ids },
                            ));
                        }
                        ProfileSelectorResolution::Found(entry) => {
                            let catalog_revision = self.catalog_revision.checked_add(1).ok_or(
                                PlanFailure::Rejected(WorkbenchRejectionReason::RevisionExhausted),
                            )?;
                            let profile_id = entry.profile_id.clone();
                            let mut entries = self.catalog.clone();
                            entries.retain(|item| item.profile_id != profile_id);
                            let revision = self.next_revision()?;
                            candidate.revision = revision;
                            catalog_next = Some((entries, catalog_revision));
                            WorkbenchCommandOutcome::LaunchProfileDeleted {
                                revision,
                                catalog_revision: LaunchProfileCatalogRevision::new(
                                    catalog_revision,
                                ),
                                profile_id,
                            }
                        }
                    }
                }
            };
        let projection = self.prepare_projection(candidate)?;
        Ok(CommitPlan {
            projection: Some(projection),
            last_identity: Some(last_identity),
            catalog_next,
            peek,
            outcome,
        })
    }

    /// Prepares the advance to `candidate`: one past a bound of its shape or of its encoded size is a
    /// resource limit, and any other failure an internal one.
    fn prepare_projection(
        &self,
        candidate: Snapshot,
    ) -> Result<PreparedProjectionAdvance, PlanFailure> {
        self.projection
            .prepare_candidate(candidate)
            .map_err(|error| match error {
                ProjectionAdvanceError::ShapeLimit
                | ProjectionAdvanceError::Contract(ContractError::EncodedValueTooLarge {
                    ..
                }) => PlanFailure::Rejected(WorkbenchRejectionReason::ResourceLimit),
                ProjectionAdvanceError::Contract(_)
                | ProjectionAdvanceError::SessionMismatch
                | ProjectionAdvanceError::NonIncreasingRevision
                | ProjectionAdvanceError::PublicationInvariant => PlanFailure::Internal,
            })
    }

    fn unchanged(&self) -> CommitPlan {
        self.settled(WorkbenchCommandOutcome::Unchanged {
            revision: self.projection.snapshot().revision,
        })
    }
}

struct CommitPlan {
    projection: Option<PreparedProjectionAdvance>,
    last_identity: Option<u128>,
    /// The private catalog replacement committed atomically with the rest of
    /// the plan: present only for committed profile create/delete.
    catalog_next: Option<(Vec<LaunchProfileEntry>, u64)>,
    /// The change to the Session's Peek pages committed with the rest of the plan.
    peek: Option<peek_pages::PeekChange>,
    outcome: WorkbenchCommandOutcome,
}

struct PreparedCommandCommit<'a> {
    authority: &'a mut WorkbenchAuthority,
    projection: Option<PreparedProjectionAdvance>,
    last_identity: Option<u128>,
    catalog_next: Option<(Vec<LaunchProfileEntry>, u64)>,
    peek: Option<peek_pages::PeekChange>,
    charge: usize,
    retained: Box<SettledRequest>,
    response: WorkbenchCommandResult,
}

impl PreparedCommandCommit<'_> {
    fn commit(self) -> WorkbenchCommandResult {
        if let Some(projection) = self.projection {
            self.authority.projection.commit_prepared(projection);
        }
        if let Some(last_identity) = self.last_identity {
            self.authority.last_identity = last_identity;
        }
        if let Some((catalog, catalog_revision)) = self.catalog_next {
            self.authority.catalog = catalog;
            self.authority.catalog_revision = catalog_revision;
        }
        if let Some(change) = self.peek {
            self.authority.peeks.apply(change);
        }
        let request_id = self.retained.command.request_id.clone();
        self.authority
            .retain_request(RetainedRequest::Settled(self.retained), self.charge);
        self.authority.ledger.settle(&request_id);
        self.response
    }
}
fn panel_mut<'a>(
    node: &'a mut orchbee_workbench_protocol::PanelNode,
    panel_id: &orchbee_workbench_protocol::WorkbenchPanelId,
) -> Option<&'a mut orchbee_workbench_protocol::PanelNode> {
    use orchbee_workbench_protocol::PanelNode;
    match node {
        PanelNode::Panel(Panel {
            panel_id: candidate,
            ..
        }) if candidate == panel_id => Some(node),
        PanelNode::Panel(_) => None,
        PanelNode::Split { children, .. } => children
            .iter_mut()
            .find_map(|slot| panel_mut(&mut slot.node, panel_id)),
    }
}
/// The primary Presentation of the terminal content of Panel `panel_id` that `primary` names, else
/// of the Panel's only terminal content. A Panel the tree lacks, or one without a sole terminal
/// content when `primary` is absent, is `panel-unavailable`; a `primary` that names no terminal
/// content of the Panel, a child Presentation included, is `content-unavailable`.
fn panel_primary_mut<'a>(
    node: &'a mut orchbee_workbench_protocol::PanelNode,
    panel_id: &orchbee_workbench_protocol::WorkbenchPanelId,
) -> Result<&'a mut orchbee_workbench_protocol::Presentation, PlanFailure> {
    let Some(orchbee_workbench_protocol::PanelNode::Panel(panel)) = panel_mut(node, panel_id)
    else {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::PanelUnavailable,
        ));
    };
    panel
        .sole_terminal_mut()
        .map(|terminal| &mut terminal.primary_presentation)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::PanelUnavailable,
        ))
}

enum PlanFailure {
    Rejected(WorkbenchRejectionReason),
    Internal,
}

enum PureWorkbenchAction {
    NavigationConfigure {
        operation: orchbee_workbench_protocol::NavigationConfiguration,
    },
    TabsConfigure {
        terminal_context_id: WorkbenchTerminalContextId,
        operation: orchbee_workbench_protocol::TabConfiguration,
    },
    TabCreateLayout {
        terminal_context_id: WorkbenchTerminalContextId,
        label: WorkbenchLabel,
        automatic_label: bool,
        layout: orchbee_workbench_protocol::WorkbenchLayoutTemplate,
    },
    WorkspaceMove {
        workspace_id: WorkbenchWorkspaceId,
        insert_index: orchbee_workbench_protocol::WorkbenchWorkspaceInsertIndex,
    },
    WorkspaceMoveBlock {
        workspace_ids: orchbee_workbench_protocol::WorkbenchWorkspaceList,
        before_workspace_id: Option<WorkbenchWorkspaceId>,
    },
    ProjectCreate {
        label: WorkbenchLabel,
        project_id: Option<WorkbenchProjectId>,
    },
    ProjectRename {
        project_id: WorkbenchProjectId,
        label: WorkbenchLabel,
    },
    WorkspaceCreate {
        project_id: Option<WorkbenchProjectId>,
        label: WorkbenchLabel,
    },
    WorkspaceRename {
        workspace_id: WorkbenchWorkspaceId,
        label: WorkbenchLabel,
    },
    WorkspaceSetProject {
        workspace_id: WorkbenchWorkspaceId,
        project_id: Option<WorkbenchProjectId>,
    },
    WorkspaceCreateProject {
        workspace_id: WorkbenchWorkspaceId,
        label: WorkbenchLabel,
    },
    ProjectDissolve {
        project_id: WorkbenchProjectId,
    },
    TabRename {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        label: WorkbenchLabel,
    },
    PanelRename {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: orchbee_workbench_protocol::WorkbenchPanelId,
        label: orchbee_workbench_protocol::PanelLabelUpdate,
    },
    PanelUpdateAgentDraft {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: orchbee_workbench_protocol::WorkbenchPanelId,
        presentation_id: orchbee_workbench_protocol::TerminalPresentationId,
        draft: Box<orchbee_workbench_protocol::AgentDraft>,
    },
    SplitRatioSet {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        split: orchbee_workbench_protocol::ClientSplitIdentity,
        previous_ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
    LaunchProfileCreate {
        name: orchbee_workbench_protocol::LaunchProfileName,
        launch: orchbee_workbench_protocol::LaunchSelection,
    },
    LaunchProfileDelete {
        selector: LaunchProfileSelector,
    },
    AreaMerge {
        terminal_context_id: WorkbenchTerminalContextId,
        target_terminal_context_id: WorkbenchTerminalContextId,
    },
    TabRelocate {
        terminal_context_id: WorkbenchTerminalContextId,
        moved: tab_relocate::RelocatedTabs,
        destination: orchbee_workbench_protocol::WorkbenchTabRelocateDestination,
    },
    AreaRelocate {
        workspace_id: WorkbenchWorkspaceId,
        area: orchbee_workbench_protocol::WorkbenchAreaReference,
        destination: orchbee_workbench_protocol::WorkbenchAreaRelocateDestination,
    },
    AreaSplitRatioSet {
        workspace_id: WorkbenchWorkspaceId,
        split_id: orchbee_workbench_protocol::WorkbenchAreaSplitId,
        previous_ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
    ContentMove {
        source: content_move::ContentSource,
        destination: orchbee_workbench_protocol::WorkbenchContentMoveDestination,
    },
    FileContentOpen(file_content::FileOpen),
    FileContentUpdate {
        content_id: orchbee_workbench_protocol::WorkbenchContentId,
        label: Option<WorkbenchLabel>,
        path: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        editor: Option<orchbee_workbench_protocol::FileContentEditor>,
    },
    WorkspacePageOpen {
        workspace_id: WorkbenchWorkspaceId,
        page: workspace_page::WorkspacePage,
        raised: bool,
    },
    ProcessesContentUpdate {
        content_id: orchbee_workbench_protocol::WorkbenchContentId,
        view: orchbee_workbench_protocol::ProcessesView,
    },
    WebContentOpen(web_content::WebOpen),
    WebContentSetMachine {
        content_id: orchbee_workbench_protocol::WorkbenchContentId,
        machine: orchbee_workbench_protocol::WorkbenchPlacement,
    },
    WebContentSetProfile {
        content_id: orchbee_workbench_protocol::WorkbenchContentId,
        profile: orchbee_workbench_protocol::WebContentProfileChoice,
    },
    BrowserProfileCreate {
        name: orchbee_workbench_protocol::BrowserProfileName,
    },
    BrowserProfileChange {
        profile_id: orchbee_workbench_protocol::WorkbenchBrowserProfileId,
        event: browser_profiles::Event,
    },
}

impl PureWorkbenchAction {
    fn from_action(action: &WorkbenchAction) -> Option<Self> {
        Some(match action {
            WorkbenchAction::NavigationConfigure { operation } => Self::NavigationConfigure {
                operation: operation.clone(),
            },
            WorkbenchAction::TabsConfigure {
                terminal_context_id,
                operation,
            } => Self::TabsConfigure {
                terminal_context_id: terminal_context_id.clone(),
                operation: operation.clone(),
            },
            WorkbenchAction::TabCreateLayout {
                terminal_context_id,
                label,
                automatic_label,
                layout,
            } => Self::TabCreateLayout {
                terminal_context_id: terminal_context_id.clone(),
                label: label.clone(),
                automatic_label: *automatic_label,
                layout: layout.clone(),
            },
            WorkbenchAction::WorkspaceMove {
                workspace_id,
                insert_index,
            } => Self::WorkspaceMove {
                workspace_id: workspace_id.clone(),
                insert_index: *insert_index,
            },
            WorkbenchAction::WorkspaceMoveBlock {
                workspace_ids,
                before_workspace_id,
            } => Self::WorkspaceMoveBlock {
                workspace_ids: workspace_ids.clone(),
                before_workspace_id: before_workspace_id.clone(),
            },
            WorkbenchAction::ProjectCreate { label, project_id } => Self::ProjectCreate {
                label: label.clone(),
                project_id: project_id.clone(),
            },
            WorkbenchAction::ProjectRename { project_id, label } => Self::ProjectRename {
                project_id: project_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::WorkspaceCreate { project_id, label } => Self::WorkspaceCreate {
                project_id: project_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::WorkspaceRename {
                workspace_id,
                label,
            } => Self::WorkspaceRename {
                workspace_id: workspace_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::WorkspaceSetProject {
                workspace_id,
                project_id,
            } => Self::WorkspaceSetProject {
                workspace_id: workspace_id.clone(),
                project_id: project_id.clone(),
            },
            WorkbenchAction::WorkspaceCreateProject {
                workspace_id,
                label,
            } => Self::WorkspaceCreateProject {
                workspace_id: workspace_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::ProjectDissolve { project_id } => Self::ProjectDissolve {
                project_id: project_id.clone(),
            },
            WorkbenchAction::TabRename {
                terminal_context_id,
                tab_id,
                label,
            } => Self::TabRename {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::PanelRename {
                terminal_context_id,
                tab_id,
                panel_id,
                label,
            } => Self::PanelRename {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                label: label.clone(),
            },
            WorkbenchAction::PanelUpdateAgentDraft {
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
                draft,
            } => Self::PanelUpdateAgentDraft {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                presentation_id: presentation_id.clone(),
                draft: Box::new(draft.clone()),
            },
            WorkbenchAction::SplitRatioSet {
                terminal_context_id,
                tab_id,
                split,
                previous_ratio,
                ratio,
            } => Self::SplitRatioSet {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                split: split.clone(),
                previous_ratio: *previous_ratio,
                ratio: *ratio,
            },
            WorkbenchAction::LaunchProfileCreate { name, launch } => Self::LaunchProfileCreate {
                name: name.clone(),
                launch: launch.clone(),
            },
            WorkbenchAction::LaunchProfileDelete { selector } => Self::LaunchProfileDelete {
                selector: selector.clone(),
            },
            WorkbenchAction::AreaMerge {
                terminal_context_id,
                target_terminal_context_id,
            } => Self::AreaMerge {
                terminal_context_id: terminal_context_id.clone(),
                target_terminal_context_id: target_terminal_context_id.clone(),
            },
            WorkbenchAction::TabRelocate {
                terminal_context_id,
                tab_id,
                group_id,
                destination,
            } => Self::TabRelocate {
                terminal_context_id: terminal_context_id.clone(),
                // A validated command names exactly one of the two.
                moved: match (tab_id, group_id) {
                    (Some(tab_id), None) => tab_relocate::RelocatedTabs::Tab(tab_id.clone()),
                    (None, Some(group_id)) => tab_relocate::RelocatedTabs::Group(group_id.clone()),
                    (Some(_), Some(_)) | (None, None) => return None,
                },
                destination: destination.clone(),
            },
            WorkbenchAction::AreaRelocate {
                workspace_id,
                area,
                destination,
            } => Self::AreaRelocate {
                workspace_id: workspace_id.clone(),
                area: area.clone(),
                destination: destination.clone(),
            },
            WorkbenchAction::AreaSplitRatioSet {
                workspace_id,
                split_id,
                previous_ratio,
                ratio,
            } => Self::AreaSplitRatioSet {
                workspace_id: workspace_id.clone(),
                split_id: split_id.clone(),
                previous_ratio: *previous_ratio,
                ratio: *ratio,
            },
            WorkbenchAction::ContentMove {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
                destination,
            } => Self::ContentMove {
                source: content_move::ContentSource {
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    content_id: content_id.clone(),
                },
                destination: destination.clone(),
            },
            WorkbenchAction::FileContentOpen {
                workspace_id,
                machine,
                label,
                editor,
                path,
                destination,
            } => Self::FileContentOpen(file_content::FileOpen {
                workspace_id: workspace_id.clone(),
                machine: machine.clone(),
                label: label.clone(),
                editor: editor.clone(),
                path: path.clone(),
                destination: destination.clone(),
            }),
            WorkbenchAction::FileContentUpdate {
                content_id,
                label,
                path,
                editor,
            } => Self::FileContentUpdate {
                content_id: content_id.clone(),
                label: label.clone(),
                path: path.clone(),
                editor: editor.clone(),
            },
            WorkbenchAction::ProcessesContentOpen {
                workspace_id,
                view,
                raised,
            } => Self::WorkspacePageOpen {
                workspace_id: workspace_id.clone(),
                page: workspace_page::WorkspacePage::Processes(*view),
                raised: *raised,
            },
            WorkbenchAction::ProcessesContentUpdate { content_id, view } => {
                Self::ProcessesContentUpdate {
                    content_id: content_id.clone(),
                    view: *view,
                }
            }
            WorkbenchAction::UsageContentOpen {
                workspace_id,
                raised,
            } => Self::WorkspacePageOpen {
                workspace_id: workspace_id.clone(),
                page: workspace_page::WorkspacePage::Usage,
                raised: *raised,
            },
            WorkbenchAction::WebContentOpen {
                workspace_id,
                machine,
                profile,
                url,
                file_url,
                opener,
                adopt,
                destination,
            } => Self::WebContentOpen(web_content::WebOpen {
                workspace_id: workspace_id.clone(),
                machine: machine.clone(),
                profile: profile.clone(),
                address: orchbee_workbench_protocol::WebContentAddress::named(
                    url.clone(),
                    file_url.clone(),
                ),
                opener: opener.clone(),
                adopt: adopt.clone(),
                destination: destination.clone(),
            }),
            // Whether the person confirmed leaving the page matters only once the page host can
            // run its leave check.
            WorkbenchAction::WebContentSetMachine {
                content_id,
                machine,
                leave_confirmed: _,
            } => Self::WebContentSetMachine {
                content_id: content_id.clone(),
                machine: machine.clone(),
            },
            WorkbenchAction::WebContentSetProfile {
                content_id,
                profile,
                leave_confirmed: _,
            } => Self::WebContentSetProfile {
                content_id: content_id.clone(),
                profile: profile.clone(),
            },
            WorkbenchAction::BrowserProfileCreate { name } => {
                Self::BrowserProfileCreate { name: name.clone() }
            }
            WorkbenchAction::BrowserProfileDelete { profile_id } => Self::BrowserProfileChange {
                profile_id: profile_id.clone(),
                event: browser_profiles::Event::Delete,
            },
            WorkbenchAction::BrowserProfileDeleteComplete { profile_id } => {
                Self::BrowserProfileChange {
                    profile_id: profile_id.clone(),
                    event: browser_profiles::Event::DeleteComplete,
                }
            }
            WorkbenchAction::WorkspaceLaunch { .. }
            | WorkbenchAction::TabCreate { .. }
            | WorkbenchAction::PanelSplit { .. }
            | WorkbenchAction::PanelCreateTerminal { .. }
            | WorkbenchAction::PanelStartAgentDraft { .. }
            | WorkbenchAction::PanelRestoreTerminal { .. }
            | WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
            | WorkbenchAction::WorkspaceSetMachine { .. }
            | WorkbenchAction::PanelSetMachine { .. }
            | WorkbenchAction::PanelSetMachineIfIdle { .. }
            | WorkbenchAction::TabMove { .. }
            | WorkbenchAction::TabMoveIndex { .. }
            | WorkbenchAction::TabClose { .. }
            | WorkbenchAction::TabCloseIfIdle { .. }
            | WorkbenchAction::PanelClose { .. }
            | WorkbenchAction::PanelCloseIfIdle { .. }
            | WorkbenchAction::PanelMove { .. }
            | WorkbenchAction::PanelSwap { .. }
            | WorkbenchAction::PanelRelocate { .. }
            | WorkbenchAction::ContentClose { .. }
            | WorkbenchAction::ContentCloseIfIdle { .. }
            | WorkbenchAction::WorkspaceClose { .. }
            | WorkbenchAction::WorkspaceCloseIfIdle { .. }
            | WorkbenchAction::WorkspaceReplaceLayout { .. }
            | WorkbenchAction::ProjectDissolveIfIdle { .. }
            // The page host's report of what a page shows is not a ledger request.
            | WorkbenchAction::WebContentUpdate { .. } => return None,
        })
    }
}

/// The selector contract shared by get/delete/use resolutions: an exact
/// profile id match wins first; otherwise the name's cardinality decides
/// not-found, unique, or ambiguous — and ambiguity carries only the bounded
/// candidate id list captured at this same resolution.
pub(crate) enum ProfileSelectorResolution<'a> {
    Found(&'a LaunchProfileEntry),
    NotFound,
    Ambiguous(Vec<LaunchProfileId>),
}

pub(crate) fn resolve_profile_selector<'a>(
    catalog: &'a [LaunchProfileEntry],
    selector: &LaunchProfileSelector,
) -> ProfileSelectorResolution<'a> {
    if let Some(entry) = catalog
        .iter()
        .find(|entry| entry.profile_id.as_str() == selector.as_str())
    {
        return ProfileSelectorResolution::Found(entry);
    }
    let mut named = catalog
        .iter()
        .filter(|entry| entry.name.as_str() == selector.as_str());
    let Some(entry) = named.next() else {
        return ProfileSelectorResolution::NotFound;
    };
    if named.next().is_none() {
        return ProfileSelectorResolution::Found(entry);
    }
    ProfileSelectorResolution::Ambiguous(
        catalog
            .iter()
            .filter(|entry| entry.name.as_str() == selector.as_str())
            .map(|entry| entry.profile_id.clone())
            .collect(),
    )
}

/// Exact serialized bytes of the catalog document, escaping included — the
/// `ledger_size` pattern applied to the private catalog candidate before any
/// live mutation.
fn catalog_serialized_size(entries: &[LaunchProfileEntry]) -> Option<usize> {
    serde_json::to_vec(entries)
        .ok()
        .map(|encoded| encoded.len())
}

/// The launch facts frozen at prepare when a command resolves a profile:
/// the entry's stored selection plus the provenance retained for later
/// publication — captured under the coordinator lock, immutable across the
/// asynchronous gap, and independent of any later catalog mutation.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LaunchProfileUse {
    pub launch: orchbee_workbench_protocol::LaunchSelection,
    pub profile_id: LaunchProfileId,
    pub catalog_revision: LaunchProfileCatalogRevision,
}

fn reject<T>(reason: WorkbenchRejectionReason) -> Result<T, PlanFailure> {
    Err(PlanFailure::Rejected(reason))
}
/// The counter stops below the random Project range, so the two forms never meet.
fn allocate(last: u128, count: u128) -> Result<u128, PlanFailure> {
    last.checked_add(count)
        .filter(|next| *next < RANDOM_PROJECT_FLOOR)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::IdentityExhausted,
        ))
}

/// The least random Project identity: the top bit set.
const RANDOM_PROJECT_FLOOR: u128 = 1 << 127;

/// How a Session names the Projects it creates.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum ProjectIdentities {
    /// From its counter, as before random identities: a Session whose checkpoint could not move to
    /// them keeps this until its next start, and takes no named identity.
    Counter,
    /// Above [`RANDOM_PROJECT_FLOOR`], unique across machines, or as a Client names one.
    Random,
}

/// A Project identity above `last` in the random range, picked by `seed` and `index`: the step is
/// up to 2^96, or up to the top when less is left. Seeds come from operating-system randomness
/// outside this module, so the step is as unpredictable as a random draw while the transition stays
/// deterministic, and two Sessions practically never reach the same identity. The identities one
/// seed gives in turn increase, because the protocol keeps Projects in identity order and a Client
/// of an earlier version predicts a Project it creates as the last one.
fn project_identity_above(last: u128, seed: &[u8], index: u128) -> Result<u128, PlanFailure> {
    let last = last.max(RANDOM_PROJECT_FLOOR - 1);
    let span = (u128::MAX - last).min(1 << 96);
    if span == 0 {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::IdentityExhausted,
        ));
    }
    let digest = Sha256::new()
        .chain_update(seed)
        .chain_update(index.to_be_bytes())
        .finalize();
    let mut step = [0; 16];
    step.copy_from_slice(&digest[..16]);
    Ok(last + 1 + u128::from_be_bytes(step) % span)
}

/// A new Project's identity as `identities` names them. Either way it takes the next counter value:
/// as the identity itself, or as the index of a step above every Project of `navigation`, seeded by
/// the Session identity, which the adapter draws from operating-system randomness. A Project this
/// Session creates therefore always sorts last, and a deleted one's identity does not come back,
/// since the index never repeats. When a Project named from elsewhere leaves nothing above it,
/// creation is refused as exhausted, as the counter's is.
fn new_project_identity(
    identities: ProjectIdentities,
    navigation: &Navigation,
    last_identity: &mut u128,
    session_id: &SessionId,
) -> Result<WorkbenchProjectId, PlanFailure> {
    *last_identity = allocate(*last_identity, 1)?;
    let value = match identities {
        ProjectIdentities::Counter => *last_identity,
        ProjectIdentities::Random => {
            let highest = navigation
                .projects
                .iter()
                .filter_map(|project| u128::from_str_radix(project.project_id.as_str(), 16).ok())
                .max()
                .unwrap_or(0);
            project_identity_above(highest, session_id.as_str().as_bytes(), *last_identity)?
        }
    };
    WorkbenchProjectId::parse(&identity(value)).map_err(|_error| PlanFailure::Internal)
}
fn identity(value: u128) -> String {
    format!("{value:032x}")
}
fn empty_context(terminal_context_id: WorkbenchTerminalContextId) -> TerminalContext {
    TerminalContext {
        terminal_context_id,
        groups: Vec::new(),
        tabs: Vec::new(),
    }
}
fn result(command: &WorkbenchCommand, outcome: WorkbenchCommandOutcome) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome,
    }
}
fn unavailable(reason: WorkbenchCommandUnavailableReason) -> WorkbenchCommandOutcome {
    WorkbenchCommandOutcome::Unavailable { reason }
}
fn ledger_size(command: &WorkbenchCommand, result: &WorkbenchCommandResult) -> Option<usize> {
    let request = serialize_workbench_request(&WorkbenchRequest::Command(command.clone())).ok()?;
    let response =
        serialize_workbench_response(&WorkbenchResponse::Command(result.clone())).ok()?;
    request.len().checked_add(response.len())
}

#[cfg(test)]
mod tests;
