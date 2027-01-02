//! The confirmed quick-launch fields and exact Project policy; I/O stays in the native executor.
use super::super::line_editor::{LengthLimit, LineEditor};
use super::ClientContextTabs;
use crate::client_actions::ProjectFolder;
use crate::localization::Locale;
use crate::typed_folder::TypedFolders;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    Project, WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchMachineId, WorkbenchPlacement,
    WorkbenchProjectId, WorkbenchWorkspaceId, same_directory_spelling,
};

/// One accepted launch's local return; neither status nor a later visit can rearm it.
pub(super) enum ProjectQuickEntry {
    Preparing(SetupToken),
    Submitted(u64),
    Entering {
        generation: u64,
        key: super::super::PaneKey,
    },
    /// A Project was made without a Workspace: its row in the sidebar takes the keyboard.
    Created(WorkbenchProjectId),
}

impl WorkbenchClientState {
    pub(crate) fn cancel_project_quick_entry(&mut self) {
        self.setup.project_quick_entry = None;
    }

    /// The Project the person just made, until its row has the keyboard or they turned elsewhere.
    pub(crate) fn created_project(&self) -> Option<&WorkbenchProjectId> {
        match &self.setup.project_quick_entry {
            Some(ProjectQuickEntry::Created(project)) => Some(project),
            _ => None,
        }
    }

    pub(crate) fn take_project_quick_terminal_entry(&mut self) -> bool {
        let Some(ProjectQuickEntry::Entering { generation, key }) =
            self.setup.project_quick_entry.as_ref()
        else {
            return false;
        };
        let exact = !self.setup_blocks_structure()
            && self.desired() == Some(key)
            && self.setup.settled.as_ref().is_some_and(|known| {
                let super::WorkbenchSetupCommit::WorkspaceLaunched(receipt) = &known.commit else {
                    return false;
                };
                known.operation.generation == *generation
                    && known.target() == *self.cache.location()
                    && key.anchor().tab_id() == &receipt.tab_id
                    && key.panel() == &receipt.panel_id
                    && self.active().is_some_and(|selected| {
                        selected.key() == key
                            && self.cache.tabs().get(selected.index()).is_some_and(|tab| {
                                tab.panel(selected.panel_index()).is_some_and(|panel| {
                                    self.selected_presentation(panel).is_some_and(|member| {
                                        member.presentation_id() == &receipt.presentation_id
                                    })
                                })
                            })
                    })
            });
        if !exact {
            self.cancel_project_quick_entry();
            return false;
        }
        if self.ready().is_none() {
            return false;
        }
        self.cancel_project_quick_entry();
        true
    }
}

/// A menu handoff to the existing quick-launch owner, with a fixed place and source proof.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct QuickWorkspaceRequest {
    target: Box<QuickWorkspaceTarget>,
    deadline: Instant,
}

/// Where a new Workspace starts, in place of where the focused Panel stands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum QuickPlace {
    /// In this folder, on its machine.
    Folder(ProjectFolder),
    /// Where this other Workspace stands, on its machine.
    Beside(WorkbenchWorkspaceId),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct QuickWorkspaceTarget {
    /// The Project the new Workspace joins; none for one in no Project.
    project: Option<Project>,
    place: Option<QuickPlace>,
    /// The name it takes; none for one made from its folder.
    name: Option<String>,
    source: ClientContextTabs,
    desired: Option<super::super::PaneKey>,
    focus: Option<super::super::PaneRef>,
}

impl QuickWorkspaceTarget {
    pub(crate) fn place(&self) -> Option<&QuickPlace> {
        self.place.as_ref()
    }

    pub(crate) fn project_id(&self) -> Option<&WorkbenchProjectId> {
        self.project.as_ref().map(|project| &project.project_id)
    }

    fn matches(&self, state: &WorkbenchClientState) -> bool {
        self.source == *state.cache()
            && self.desired.as_ref() == state.desired()
            && self.focus == state.focus_pane_ref()
            && self
                .project
                .as_ref()
                .is_none_or(|project| state.cache().projects().contains(project))
    }
}

impl QuickWorkspaceRequest {
    /// A new Workspace of `project` at `place`; without a place, where the focused Panel stands.
    pub(crate) fn capture(
        state: &WorkbenchClientState,
        project: Option<&Project>,
        place: Option<QuickPlace>,
        deadline: Instant,
    ) -> Option<Self> {
        let target = QuickWorkspaceTarget {
            project: project.cloned(),
            place,
            name: None,
            source: state.cache().clone(),
            desired: state.desired().cloned(),
            focus: state.focus_pane_ref(),
        };
        target.matches(state).then(|| Self {
            target: Box::new(target),
            deadline,
        })
    }

    /// The same Workspace under `name`, where a person gave it one.
    pub(crate) fn named(mut self, name: Option<String>) -> Self {
        self.target.name = name;
        self
    }

    pub(crate) fn deadline(&self) -> Instant {
        self.deadline
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum QuickProject {
    Existing(WorkbenchProjectId),
    Targeted(Box<QuickWorkspaceTarget>),
    Ungrouped,
    Choose,
}

impl QuickProject {
    pub(super) fn existing_id(&self) -> Option<&WorkbenchProjectId> {
        match self {
            Self::Existing(id) => Some(id),
            Self::Targeted(target) => target.project_id(),
            _ => None,
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct QuickWorkspaceFields {
    /// The machine the Workspace runs on, whose folders the directory names; none for this
    /// computer.
    machine: Option<WorkbenchMachineId>,
    /// How the folders typed here resolve, from the one the draft opened with.
    folders: TypedFolders,
    name: LineEditor,
    directory: LineEditor,
    project: QuickProject,
    directories: Vec<WorkbenchDirectoryPath>,
    automatic_name: bool,
    locale: Locale,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct QuickLaunchPlan {
    pub(crate) cwd: WorkbenchDirectoryPath,
    /// The machine whose folder `cwd` is, which the Workspace runs on; none for this computer.
    pub(crate) machine: Option<WorkbenchMachineId>,
    pub(crate) label: WorkbenchLabel,
    /// The generated name was never edited, so the Workspace label follows its first terminal.
    pub(crate) automatic_label: bool,
    pub(crate) project: QuickProject,
}

impl QuickWorkspaceFields {
    /// A Workspace beside the one the person is in, which joins that one's Project.
    pub(crate) fn new(
        cache: &ClientContextTabs,
        cwd: WorkbenchDirectoryPath,
        locale: Locale,
    ) -> Self {
        let project = cache
            .project_id()
            .cloned()
            .map_or(QuickProject::Ungrouped, QuickProject::Existing);
        Self::with_project(cache, project, cwd, locale)
    }
    fn with_project(
        cache: &ClientContextTabs,
        project: QuickProject,
        cwd: WorkbenchDirectoryPath,
        locale: Locale,
    ) -> Self {
        let name = std::path::Path::new(cwd.as_str())
            .file_name()
            .and_then(|name| name.to_str())
            .filter(|name| !name.is_empty())
            .unwrap_or(locale.cli_default_workspace_label());
        let mut label = name.chars().take(512).collect::<String>();
        let mut ordinal = 2;
        // Membership is optional, so generated names avoid collisions across all
        // Workspaces in this snapshot. Concurrent creation still uses stable IDs.
        while cache
            .canonical_snapshot()
            .navigation
            .workspaces
            .iter()
            .any(|workspace| workspace.label == label)
        {
            let suffix = format!(" ({ordinal})");
            label = name.chars().take(512 - suffix.len()).collect::<String>();
            label.push_str(&suffix);
            ordinal += 1;
        }
        Self {
            name: LineEditor::new(label, LengthLimit::Scalars(512)),
            directory: LineEditor::new(cwd.as_str().to_owned(), LengthLimit::Bytes(4096)),
            directories: vec![cwd.clone()],
            folders: TypedFolders::new(cwd, Vec::new()),
            machine: None,
            project,
            automatic_name: true,
            locale,
        }
    }
    pub(crate) fn name(&self) -> &str {
        self.name.text()
    }
    pub(crate) fn directory(&self) -> &str {
        self.directory.text()
    }
    #[cfg(test)]
    pub(crate) fn name_editor(&mut self) -> &mut LineEditor {
        &mut self.name
    }
    #[cfg(test)]
    pub(crate) fn directory_editor(&mut self) -> &mut LineEditor {
        &mut self.directory
    }
    #[cfg(test)]
    pub(crate) fn set_environment(&mut self, environment: Vec<(String, std::ffi::OsString)>) {
        self.folders.set_environment(environment);
    }
    pub(crate) fn project(&self) -> &QuickProject {
        &self.project
    }
    pub(crate) fn select_project(
        &mut self,
        id: &WorkbenchProjectId,
        cache: &ClientContextTabs,
    ) -> bool {
        if matches!(self.project, QuickProject::Targeted(_))
            || !cache
                .projects()
                .iter()
                .any(|project| &project.project_id == id)
        {
            return false;
        }
        self.project = QuickProject::Existing(id.clone());
        true
    }
    pub(crate) fn field(&self, directory: bool) -> &LineEditor {
        if directory {
            &self.directory
        } else {
            &self.name
        }
    }
    pub(super) fn directory_choices(&self) -> &[WorkbenchDirectoryPath] {
        &self.directories
    }
    pub(super) fn selected_directory(&self) -> Option<usize> {
        self.directories
            .iter()
            .position(|path| same_directory_spelling(path.as_str(), self.directory()))
    }
    pub(super) fn select_directory(&mut self, index: usize, cache: &ClientContextTabs) -> bool {
        let Some(path) = self.directories.get(index) else {
            return false;
        };
        self.directory = LineEditor::new(path.as_str().to_owned(), LengthLimit::Bytes(4096));
        self.refresh_name(cache);
        true
    }
    pub(super) fn refresh_name(&mut self, cache: &ClientContextTabs) {
        if self.automatic_name
            && let Some(path) = self
                .normalized_path()
                .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok())
        {
            self.name = Self::with_project(cache, self.project.clone(), path, self.locale).name;
        }
    }
    pub(crate) fn field_mut(&mut self, directory: bool) -> &mut LineEditor {
        if directory {
            &mut self.directory
        } else {
            self.automatic_name = false;
            &mut self.name
        }
    }
    pub(crate) fn name_valid(&self) -> bool {
        WorkbenchLabel::parse_workspace(self.name()).is_ok()
    }
    pub(crate) fn directory_valid(&self) -> bool {
        self.normalized_path()
            .is_some_and(|path| WorkbenchDirectoryPath::parse(&path).is_ok())
    }
    pub(crate) fn plan(&self) -> Option<QuickLaunchPlan> {
        if self.project == QuickProject::Choose {
            return None;
        }
        let path = self.normalized_path()?;
        Some(QuickLaunchPlan {
            cwd: WorkbenchDirectoryPath::parse(&path).ok()?,
            machine: self.machine.clone(),
            label: WorkbenchLabel::parse_workspace(self.name()).ok()?,
            automatic_label: self.automatic_name,
            project: self.project.clone(),
        })
    }
    pub(super) fn target_current(&self, state: &WorkbenchClientState) -> bool {
        match &self.project {
            QuickProject::Targeted(target) => target.matches(state),
            _ => true,
        }
    }
    /// The `~` spelling of `path`, for one inside the captured home folder.
    pub(crate) fn home_spelling(&self, path: &str) -> Option<String> {
        self.folders.home_spelling(path)
    }
    fn normalized_path(&self) -> Option<String> {
        self.folders.expand(self.directory())
    }
}

use super::{SetupDraft, SetupStage, SetupToken, WorkbenchClientState};
use crate::workbench_state::OperationDeadlines;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct QuickPreparation {
    pub(crate) review_directory: bool,
    pub(crate) target: Option<Box<QuickWorkspaceTarget>>,
    pub(crate) generation: u64,
    pub(crate) token: SetupToken,
    pub(crate) baseline: ClientContextTabs,
    /// The focused Panel's shown Presentation when no menu row named another place and its
    /// terminal runs on `machine`, so the default follows a `cd` in that Panel; otherwise the
    /// first terminal of the Workspace that it starts beside answers.
    pub(crate) panel: Option<orchbee_workbench_protocol::CurrentDirectoryPanel>,
    /// The machine the new Workspace runs on: that of the named place, else the focused
    /// Workspace's; none for this computer.
    pub(crate) machine: Option<WorkbenchMachineId>,
    pub(crate) deadlines: OperationDeadlines,
}

impl WorkbenchClientState {
    pub(crate) fn quick_workspace_available(&self) -> bool {
        !self.setup_blocks_structure() && self.setup_authority_available() && self.invariant_holds()
    }

    pub(crate) fn settle_stale_quick_workspace(&mut self) -> bool {
        let stale = self.setup.draft.as_ref().is_some_and(|draft| {
            draft
                .quick
                .as_ref()
                .is_some_and(|fields| !fields.target_current(self))
        });
        if stale {
            self.setup.draft = None;
            self.setup.status = Some(super::SetupStatus::NotApplied);
        }
        stale
    }

    pub(crate) fn quick_workspace_recovery(&self) -> Option<QuickRecovery<'_>> {
        if self.setup.pending.is_some() && self.setup.uncertain.is_none() {
            return None;
        }
        if let Some(known) = &self.setup.known {
            known.operation.quick.as_ref()?;
            return match &known.commit {
                super::WorkbenchSetupCommit::WorkspaceLaunched(commit) => Some(QuickRecovery {
                    project: commit.project_id.as_ref().map(WorkbenchProjectId::as_str),
                    workspace: Some(commit.workspace_id.as_str()),
                    unknown: None,
                }),
                _ => None,
            };
        }
        if let Some(operation) = &self.setup.uncertain {
            operation.quick.as_ref()?;
            let project = match &operation.command.action {
                orchbee_workbench_protocol::WorkbenchAction::WorkspaceLaunch {
                    placement:
                        orchbee_workbench_protocol::WorkspacePlacement::Project { project_id },
                    ..
                } => Some(project_id.as_str()),
                // This verifier is scoped to its original mutation; a different command receipt cannot prove its postconditions.
                _ => None,
            };
            return Some(QuickRecovery {
                project,
                workspace: None,
                unknown: Some(operation.command.request_id.as_str()),
            });
        }
        None
    }
    /// Whether the terminal `presentation` shows runs on `machine`, none for this computer; one
    /// the snapshot does not hold counts as this computer's. A folder names a place on one machine
    /// only, so a new Workspace follows a terminal's folder only there; elsewhere its source
    /// Workspace's first terminal answers.
    fn runs_on(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        machine: Option<&WorkbenchMachineId>,
    ) -> bool {
        let placement = self.cache.terminal_context_id().and_then(|context| {
            crate::machine_marks::Placements::of(self.cache.canonical_snapshot(), context)
                .terminal(presentation)
                .map(|(placement, _)| placement.clone())
        });
        placement.unwrap_or(WorkbenchPlacement::Local) == WorkbenchPlacement::of(machine)
    }

    pub(crate) fn begin_quick_preparation(
        &mut self,
        generation: u64,
        deadlines: OperationDeadlines,
        request: Option<QuickWorkspaceRequest>,
    ) -> Option<QuickPreparation> {
        self.begin_quick_preparation_with_review(generation, deadlines, request, false)
    }

    pub(crate) fn begin_quick_preparation_with_review(
        &mut self,
        generation: u64,
        deadlines: OperationDeadlines,
        request: Option<QuickWorkspaceRequest>,
        review_directory: bool,
    ) -> Option<QuickPreparation> {
        if !self.quick_workspace_available()
            || request
                .as_ref()
                .is_some_and(|request| !request.target.matches(self))
        {
            return None;
        }
        let token = SetupToken(self.setup.last_token.checked_add(1)?);
        // The new Workspace runs where its folder is: the named place's machine, else the focused
        // Workspace's, whose folders a directory the person reviews names too.
        let place = request
            .as_ref()
            .and_then(|request| request.target.place.as_ref());
        let machine = match place {
            Some(QuickPlace::Folder(folder)) => folder.machine.clone(),
            Some(QuickPlace::Beside(workspace)) => self
                .cache
                .canonical_snapshot()
                .navigation
                .workspace_directory(workspace)
                .and_then(|directory| directory.machine.clone()),
            None => self
                .cache
                .directory()
                .and_then(|directory| directory.machine.clone()),
        };
        let panel = place
            .is_none()
            .then(|| self.focused_member())
            .flatten()
            .filter(|member| self.runs_on(&member.presentation, machine.as_ref()))
            .map(|member| orchbee_workbench_protocol::CurrentDirectoryPanel {
                panel_id: member.panel,
                presentation_id: member.presentation,
            });
        let preparation = QuickPreparation {
            review_directory,
            target: request.map(|request| request.target),
            generation,
            token,
            baseline: self.cache.clone(),
            panel,
            machine,
            deadlines,
        };
        if !self.start_pending_refresh(generation) {
            return None;
        }
        self.setup.last_token = token.0;
        self.setup.status = None;
        self.setup.presentation = crate::tui_presentation::PresentationPhase::Pending;
        self.setup.preparation = Some(preparation.clone());
        {
            self.setup.project_quick_entry = Some(ProjectQuickEntry::Preparing(token));
        }
        self.setup.draft = Some(SetupDraft {
            organization: None,
            tab_configuration: None,
            project_rename: None,
            token,
            baseline: self.cache.clone(),
            stage: SetupStage::PreparingWorkspace,
            selected: 0,
            project: preparation
                .target
                .as_ref()
                .map_or_else(|| self.cache.project_id(), |target| target.project_id())
                .cloned(),
            editor: LineEditor::new(String::new(), LengthLimit::Scalars(512)),
            shown: false,
            complete: true,
            faulted: false,
            touched: [false; 2],
            quick: None,
            continuation: None,
            parent: None,
            refused: None,
        });
        Some(preparation)
    }
    pub(crate) fn take_quick_preparation(
        &mut self,
        preparation: &QuickPreparation,
    ) -> Option<bool> {
        if self.setup.preparation.as_ref() != Some(preparation) {
            return None;
        }
        self.setup.preparation = None;
        let shown = self
            .setup
            .draft
            .as_ref()
            .is_some_and(|draft| draft.token == preparation.token);
        self.setup.draft = None;
        Some(shown)
    }
    pub(crate) fn finish_quick_preparation(
        &mut self,
        preparation: &QuickPreparation,
        cwd: Option<WorkbenchDirectoryPath>,
        locale: Locale,
        environment: Vec<(String, std::ffi::OsString)>,
    ) {
        if self.cache != preparation.baseline
            || !self.setup_authority_available()
            || preparation
                .target
                .as_ref()
                .is_some_and(|target| !target.matches(self))
        {
            self.setup.status = Some(super::SetupStatus::NotApplied);
            return;
        }
        let Some(cwd) = cwd else {
            self.setup.status = Some(super::SetupStatus::NotApplied);
            return;
        };
        let Some(next) = self.setup.last_token.checked_add(1) else {
            return;
        };
        let mut fields = match &preparation.target {
            Some(target) => QuickWorkspaceFields::with_project(
                &self.cache,
                QuickProject::Targeted(target.clone()),
                cwd,
                locale,
            ),
            // An opened folder is what else a person works on, and no part of the Project they are
            // in unless that Project's menu asked for it.
            None if preparation.review_directory => QuickWorkspaceFields::with_project(
                &self.cache,
                QuickProject::Ungrouped,
                cwd,
                locale,
            ),
            None => QuickWorkspaceFields::new(&self.cache, cwd, locale),
        };
        fields.folders.set_environment(environment);
        fields.machine = preparation.machine.clone();
        if let Some(name) = preparation
            .target
            .as_ref()
            .and_then(|target| target.name.clone())
        {
            fields.name = LineEditor::new(name, LengthLimit::Scalars(512));
            fields.automatic_name = false;
        }
        // Current directory first, then recent selections, then other known Workspaces.
        // Choices are frozen with the draft and bounded independently of navigation size.
        let locations = self.navigation_memory.recent_locations().chain(
            self.cache
                .navigation()
                .iter()
                .map(|context| &context.location),
        );
        for location in locations {
            let crate::workbench_projection::ClientContextLocation::Workspace {
                workspace_id, ..
            } = location
            else {
                continue;
            };
            // A folder names a place on one machine, so only the new Workspace's machine offers it.
            let Some(directory) = self
                .cache
                .canonical_snapshot()
                .navigation
                .workspace_directory(workspace_id)
                .filter(|directory| directory.machine == preparation.machine)
            else {
                continue;
            };
            let path = directory.path.clone();
            if !fields
                .directories
                .iter()
                .any(|prior| same_directory_spelling(prior.as_str(), path.as_str()))
            {
                fields.directories.push(path);
            }
            if fields.directories.len() >= 8 {
                break;
            }
        }
        let stage = if preparation.review_directory {
            SetupStage::QuickDirectory
        } else if fields.project() == &QuickProject::Choose {
            SetupStage::QuickProject
        } else {
            SetupStage::QuickName
        };
        let project = fields.project().existing_id().cloned();
        self.setup.last_token = next;
        if matches!(self.setup.project_quick_entry, Some(ProjectQuickEntry::Preparing(token)) if token == preparation.token)
        {
            self.setup.project_quick_entry = Some(ProjectQuickEntry::Preparing(SetupToken(next)));
        }
        self.setup.draft = Some(SetupDraft {
            organization: None,
            tab_configuration: None,
            project_rename: None,
            token: SetupToken(next),
            baseline: self.cache.clone(),
            stage,
            selected: 0,
            project,
            editor: LineEditor::new(String::new(), LengthLimit::Scalars(512)),
            shown: false,
            complete: true,
            faulted: false,
            touched: [false; 2],
            quick: Some(fields),
            continuation: (!preparation.review_directory).then_some(preparation.deadlines),
            parent: None,
            refused: None,
        });
    }
    pub(crate) fn quick_continuation(&self) -> Option<(SetupToken, OperationDeadlines)> {
        let draft = self.setup.draft.as_ref()?;
        Some((draft.token, draft.continuation?))
    }
    pub(crate) fn abort_quick_continuation(&mut self, token: SetupToken) {
        if self
            .setup
            .draft
            .as_ref()
            .is_some_and(|draft| draft.token == token && draft.continuation.is_some())
        {
            self.setup.draft = None;
            self.setup.status = Some(super::SetupStatus::NotApplied);
        }
    }
}

pub(crate) struct QuickRecovery<'a> {
    pub(crate) project: Option<&'a str>,
    pub(crate) workspace: Option<&'a str>,
    pub(crate) unknown: Option<&'a str>,
}
