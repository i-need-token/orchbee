use super::Locale;
use crate::localization::{LocationLabelStatus, LocationLabelTarget};

/// The setup field or confirmation currently selected by its feature owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SetupStage {
    ChooseWorkspaceProject,
    /// The name of a new Project for the Workspace being moved.
    WorkspaceProjectName,
    /// The name of a new Project that starts without a Workspace.
    NewProject,
    TabGroupName,
    PreparingWorkspace,
    QuickProject,
    QuickName,
    QuickDirectory,
    ProjectRename,
    WorkspaceRename,
}

/// Why a form field cannot be submitted, shown in its help row.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FieldError {
    NameRequired,
    NameTooLong,
    PathRequired,
    PathInvalid,
    PathTooLong,
    /// The Server refused the directory: nothing exists at the path.
    DirectoryMissing,
    /// The Server refused the directory: the path names something other than a folder.
    NotADirectory,
    /// The Server refused the directory: the path cannot be read.
    DirectoryInaccessible,
    /// The Server refused the directory without naming a cause.
    DirectoryUnavailable,
}

impl FieldError {
    /// The field error for a Server refusal of a requested directory, when the reason is one.
    pub(crate) const fn refused_directory(
        reason: orchbee_workbench_protocol::WorkbenchCommandUnavailableReason,
    ) -> Option<Self> {
        use orchbee_workbench_protocol::WorkbenchCommandUnavailableReason as R;
        match reason {
            R::DirectoryMissing => Some(Self::DirectoryMissing),
            R::NotADirectory => Some(Self::NotADirectory),
            R::DirectoryInaccessible => Some(Self::DirectoryInaccessible),
            R::DirectoryUnavailable => Some(Self::DirectoryUnavailable),
            R::RequestLedgerFull
            | R::NoCompatibleWorker
            | R::TerminalBusy
            | R::TerminalRuntimeUnavailable
            | R::ServerBusy
            | R::TerminalLimitReached
            | R::MachineDisconnected
            | R::ServiceUnavailable => None,
        }
    }
}

/// Observed setup outcome, including facts retained after loss of publication.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SetupStatus {
    LaunchRequestTooLarge,
    PresentationUnavailable,
    WorkspaceOrganized,
    ProjectDissolved,
    /// A Project dissolved without member Workspaces, so nothing was retained.
    EmptyProjectDissolved,
    TabsConfigured,
    NavigationConfigured,
    TabsNotApplied,
    TabsCommittedNeedRefresh,
    TabsOutcomeUnknown,
    LocationLabel {
        target: LocationLabelTarget,
        status: LocationLabelStatus,
    },
    NotApplied,
    /// Refused because the Workbench changed elsewhere; the session is resynchronizing.
    Stale,
    ProjectCreated,
    WorkspaceCreated,
    DirectoryAccepted,
    CommittedNeedRefresh,
    OutcomeUnknown,
}

/// The creation phase projected without waiting for preparation or terminal startup I/O.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkspaceCreationPhase {
    /// The source directory and launch command are being prepared.
    Preparing,
    /// The accepted launch or its canonical snapshot is still being reconciled.
    Starting,
    /// Canonical creation has settled; the sidebar observer may still be catching up.
    Committed,
}

impl Locale {
    pub(crate) const fn no_current_workspace(self) -> &'static str {
        match self {
            Self::EnUs => "No workspace open. Select a workspace or create one to begin.",
            Self::ZhCn => "当前未打开工作区。请选择已有工作区或新建工作区。",
        }
    }

    /// Localized progress for the Client-local Workspace creation projection.
    pub(crate) const fn workspace_creation_progress(
        self,
        phase: crate::localization::WorkspaceCreationPhase,
    ) -> &'static str {
        use crate::localization::WorkspaceCreationPhase;
        match (self, phase) {
            (Self::EnUs, WorkspaceCreationPhase::Preparing) => "Creating workspace…",
            (Self::ZhCn, WorkspaceCreationPhase::Preparing) => "正在创建工作区…",
            (Self::EnUs, WorkspaceCreationPhase::Starting) => "Starting terminal…",
            (Self::ZhCn, WorkspaceCreationPhase::Starting) => "正在启动终端…",
            (Self::EnUs, WorkspaceCreationPhase::Committed) => "Workspace created",
            (Self::ZhCn, WorkspaceCreationPhase::Committed) => "工作区已创建",
        }
    }
    pub fn cli_default_workspace_label(self) -> &'static str {
        match self {
            Self::EnUs => "Workspace",
            Self::ZhCn => "工作区",
        }
    }
    pub(crate) const fn setup_cancel_label(self) -> &'static str {
        match self {
            Self::EnUs => "Cancel",
            Self::ZhCn => "取消",
        }
    }
    pub(crate) const fn setup_select_hint(self) -> &'static str {
        match self {
            Self::EnUs => "select",
            Self::ZhCn => "选择",
        }
    }
}

impl Locale {
    /// After the connection ends, a change that landed says so, so the person does not repeat it.
    pub(crate) const fn setup_committed_fact(self) -> &'static str {
        match self {
            Self::EnUs => "The change was saved.",
            Self::ZhCn => "更改已保存。",
        }
    }

    pub(crate) const fn setup_workspace_directory_action(self) -> &'static str {
        match self {
            Self::EnUs => "This Workspace has no folder yet.",
            Self::ZhCn => "这个工作区还没有目录。",
        }
    }

    /// The title names the task; a follow-up step keeps the frame and states its own task.
    pub(crate) const fn setup_title(self, stage: SetupStage) -> &'static str {
        match (self, stage) {
            (Self::EnUs, SetupStage::ChooseWorkspaceProject) => "Move Workspace to Project",
            (Self::ZhCn, SetupStage::ChooseWorkspaceProject) => "将工作区移入项目",
            (Self::EnUs, SetupStage::WorkspaceProjectName | SetupStage::NewProject) => {
                "New Project"
            }
            (Self::ZhCn, SetupStage::WorkspaceProjectName | SetupStage::NewProject) => "新建项目",
            (Self::EnUs, SetupStage::TabGroupName) => "New Tab Group",
            (Self::ZhCn, SetupStage::TabGroupName) => "新建标签页分组",
            (
                Self::EnUs,
                SetupStage::PreparingWorkspace
                | SetupStage::QuickProject
                | SetupStage::QuickName
                | SetupStage::QuickDirectory,
            ) => "New Workspace",
            (
                Self::ZhCn,
                SetupStage::PreparingWorkspace
                | SetupStage::QuickProject
                | SetupStage::QuickName
                | SetupStage::QuickDirectory,
            ) => "新建工作区",
            (_, SetupStage::ProjectRename) => self.location_rename_title(true),
            (_, SetupStage::WorkspaceRename) => self.location_rename_title(false),
        }
    }
    /// The primary names the outcome with the title's verb.
    pub(crate) const fn setup_submit_label(self, stage: SetupStage) -> &'static str {
        match (self, stage) {
            (Self::EnUs, SetupStage::ChooseWorkspaceProject) => "Move",
            (Self::ZhCn, SetupStage::ChooseWorkspaceProject) => "移入",
            (Self::EnUs, SetupStage::ProjectRename | SetupStage::WorkspaceRename) => "Rename",
            (Self::ZhCn, SetupStage::ProjectRename | SetupStage::WorkspaceRename) => "重命名",
            (Self::EnUs, _) => "Create",
            (Self::ZhCn, _) => "创建",
        }
    }
    pub(crate) const fn tab_group_rename_title(self) -> &'static str {
        match self {
            Self::EnUs => "Rename Tab Group",
            Self::ZhCn => "重命名标签页分组",
        }
    }
    /// A picker's choice key names its outcome: moving the Workspace, or choosing a Project.
    pub(crate) const fn setup_choose_hint(self, stage: SetupStage) -> &'static str {
        match (self, stage) {
            (Self::EnUs, SetupStage::ChooseWorkspaceProject) => "move",
            (Self::ZhCn, SetupStage::ChooseWorkspaceProject) => "移入",
            (Self::EnUs, _) => "choose",
            (Self::ZhCn, _) => "选择",
        }
    }
    pub(crate) const fn setup_close_hint(self) -> &'static str {
        match self {
            Self::EnUs => "close",
            Self::ZhCn => "关闭",
        }
    }
    /// The heading of the recent folders listed under the directory field.
    pub(crate) const fn quick_workspace_recent(self) -> &'static str {
        match self {
            Self::EnUs => "Recent",
            Self::ZhCn => "最近",
        }
    }
    pub(crate) const fn setup_group_name_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Leave blank for an unnamed group.",
            Self::ZhCn => "留空则为未命名分组。",
        }
    }
    /// Field errors state the fix in one sentence.
    pub(crate) const fn field_error(self, error: FieldError) -> &'static str {
        match (self, error) {
            (Self::EnUs, FieldError::NameRequired) => "Enter a name.",
            (Self::ZhCn, FieldError::NameRequired) => "请输入名称。",
            (Self::EnUs, FieldError::NameTooLong) => "Use at most 512 characters.",
            (Self::ZhCn, FieldError::NameTooLong) => "最多使用 512 个字符。",
            (Self::EnUs, FieldError::PathRequired) => "Enter a path.",
            (Self::ZhCn, FieldError::PathRequired) => "请输入路径。",
            (Self::EnUs, FieldError::PathInvalid) => "Use the full path of a folder.",
            (Self::ZhCn, FieldError::PathInvalid) => "请使用文件夹的完整路径。",
            (Self::EnUs, FieldError::PathTooLong) => "Use a shorter path.",
            (Self::ZhCn, FieldError::PathTooLong) => "请使用更短的路径。",
            (Self::EnUs, FieldError::DirectoryMissing) => "This folder does not exist.",
            (Self::ZhCn, FieldError::DirectoryMissing) => "此文件夹不存在。",
            (Self::EnUs, FieldError::NotADirectory) => "This path is not a folder.",
            (Self::ZhCn, FieldError::NotADirectory) => "此路径不是文件夹。",
            (Self::EnUs, FieldError::DirectoryInaccessible) => "This folder cannot be accessed.",
            (Self::ZhCn, FieldError::DirectoryInaccessible) => "无法访问此文件夹。",
            (Self::EnUs, FieldError::DirectoryUnavailable) => "This folder cannot be used.",
            (Self::ZhCn, FieldError::DirectoryUnavailable) => "无法使用此文件夹。",
        }
    }
    pub(crate) const fn quick_workspace_name(self) -> &'static str {
        match self {
            Self::EnUs => "Name",
            Self::ZhCn => "名称",
        }
    }
    pub(crate) const fn quick_workspace_directory(self) -> &'static str {
        match self {
            Self::EnUs => "Directory",
            Self::ZhCn => "目录",
        }
    }
    pub(crate) const fn setup_new_project(self) -> &'static str {
        match self {
            Self::EnUs => "New Project",
            Self::ZhCn => "新建项目",
        }
    }
    pub(crate) const fn setup_ungrouped(self) -> &'static str {
        match self {
            Self::EnUs => "No Project",
            Self::ZhCn => "不属于项目",
        }
    }

    /// The New Workspace context line: the Project the Workspace joins.
    pub(crate) fn setup_project_context(self, project: &str) -> String {
        match self {
            Self::EnUs => format!("Project: {project}"),
            Self::ZhCn => format!("项目：{project}"),
        }
    }

    /// What a setup outcome says, if anything: a change that landed shows itself.
    pub(crate) const fn setup_status(self, status: SetupStatus) -> Option<&'static str> {
        Some(match (self, status) {
            (_, SetupStatus::LaunchRequestTooLarge) => self.launch_request_too_large(),
            (_, SetupStatus::PresentationUnavailable) => self.presentation_notice(false),
            (
                _,
                SetupStatus::WorkspaceOrganized
                | SetupStatus::ProjectDissolved
                | SetupStatus::EmptyProjectDissolved
                | SetupStatus::NavigationConfigured
                | SetupStatus::TabsConfigured
                | SetupStatus::ProjectCreated
                | SetupStatus::WorkspaceCreated
                | SetupStatus::DirectoryAccepted,
            ) => return None,
            (Self::EnUs, SetupStatus::TabsNotApplied) => "Couldn't update the Tabs.",
            (Self::ZhCn, SetupStatus::TabsNotApplied) => "没能更新标签页。",
            // The change landed but this window cannot show it until the person refreshes.
            (
                Self::EnUs,
                SetupStatus::TabsCommittedNeedRefresh | SetupStatus::CommittedNeedRefresh,
            ) => "Couldn't show the latest change.",
            (
                Self::ZhCn,
                SetupStatus::TabsCommittedNeedRefresh | SetupStatus::CommittedNeedRefresh,
            ) => "没能显示最新的更改。",
            (_, SetupStatus::TabsOutcomeUnknown | SetupStatus::OutcomeUnknown) => {
                self.outcome_unknown()
            }
            (_, SetupStatus::LocationLabel { target, status }) => {
                return self.location_label_status(target, status);
            }
            (Self::EnUs, SetupStatus::NotApplied | SetupStatus::Stale) => {
                "Couldn't apply the change."
            }
            (Self::ZhCn, SetupStatus::NotApplied | SetupStatus::Stale) => "没能应用更改。",
        })
    }

    pub(crate) fn setup_directory_ready(self, path: &str) -> String {
        match self {
            Self::EnUs => format!("Directory: {path}"),
            Self::ZhCn => format!("目录：{path}"),
        }
    }

    pub(crate) const fn setup_directory_needed(self) -> &'static str {
        match self {
            Self::EnUs => "No directory configured.",
            Self::ZhCn => "尚未配置目录。",
        }
    }
}
