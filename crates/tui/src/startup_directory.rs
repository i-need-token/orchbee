//! Empty-Session startup intent and retained invocation evidence. Server owns all commits.

// module-layer: state

use crate::localization::Locale;
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget, ClientMemberTarget};
use crate::workbench_projection::{ClientContextTabs, project_native_context_tabs};
use crate::workbench_state::CarrierFailure;
use orchbee_workbench_protocol::exchange::WorkspaceLaunchCommit;
use orchbee_workbench_protocol::{
    SessionId, Snapshot, WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchRequestId,
    WorkbenchTerminalOutcome,
};
use std::{
    path::Path,
    sync::{Arc, Mutex},
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Parameters {
    pub(crate) cwd: WorkbenchDirectoryPath,
    pub(crate) workspace_label: WorkbenchLabel,
}
impl Parameters {
    fn from_path(path: &Path, locale: Locale) -> Option<Self> {
        let cwd = WorkbenchDirectoryPath::parse(path.to_str()?).ok()?;
        // The directory is a wire value; a Windows drive root must not become a
        // literal "C:" label when this pure projection is compiled on Unix.
        let label = cwd
            .as_str()
            .trim_end_matches(['/', '\\'])
            .rsplit(['/', '\\'])
            .next()
            .filter(|name| !name.is_empty() && !name.ends_with(':'))
            .unwrap_or(locale.cli_default_workspace_label());
        let workspace_label =
            WorkbenchLabel::parse(&label.chars().take(512).collect::<String>()).ok()?;
        Some(Self {
            cwd,
            workspace_label,
        })
    }
}

#[derive(Clone, Debug)]
pub enum ClientStartupTarget {
    Context(crate::workbench_projection::ClientContextTarget),
    Agent(Box<crate::machine_agents::Target>),
    MainTerminal(ClientContextTarget, Box<ClientMemberTarget>),
    LocalDirectory {
        position: Option<crate::startup_preference::Position>,
        fallback: std::sync::Arc<std::sync::atomic::AtomicBool>,
        directory: Box<StartupDirectory>,
    },
}
impl PartialEq for ClientStartupTarget {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Context(left), Self::Context(right)) => left == right,
            (Self::Agent(left), Self::Agent(right)) => left == right,
            (Self::MainTerminal(left, member), Self::MainTerminal(right, other)) => {
                left == right && member == other
            }
            (
                Self::LocalDirectory {
                    position: left,
                    fallback: left_notice,
                    directory: left_directory,
                },
                Self::LocalDirectory {
                    position: right,
                    fallback: right_notice,
                    directory: right_directory,
                },
            ) => {
                left == right
                    && left_directory == right_directory
                    && std::sync::Arc::ptr_eq(left_notice, right_notice)
            }
            _ => false,
        }
    }
}
impl Eq for ClientStartupTarget {}
impl From<crate::workbench_projection::ClientContextTarget> for ClientStartupTarget {
    fn from(value: crate::workbench_projection::ClientContextTarget) -> Self {
        Self::Context(value)
    }
}
impl ClientStartupTarget {
    pub fn context(&self) -> Option<&crate::workbench_projection::ClientContextTarget> {
        match self {
            Self::Context(context) | Self::MainTerminal(context, _) => Some(context),
            Self::Agent(target) => Some(&target.context),
            Self::LocalDirectory { .. } => None,
        }
    }
}
#[derive(Clone, Debug)]
pub struct StartupDirectory {
    parameters: Option<Parameters>,
    allowed: bool,
    report: Arc<Mutex<Progress>>,
}
impl PartialEq for StartupDirectory {
    fn eq(&self, other: &Self) -> bool {
        self.parameters == other.parameters
            && self.allowed == other.allowed
            && Arc::ptr_eq(&self.report, &other.report)
    }
}
impl Eq for StartupDirectory {}

#[derive(Debug)]
pub(crate) enum Progress {
    Initial,
    WorkspaceUnknown(WorkbenchRequestId),
    Workspace(Arc<WorkspaceLaunchCommit>),
}

impl StartupDirectory {
    pub fn new(path: Option<&Path>, locale: Locale, allowed: bool) -> Self {
        Self {
            parameters: path.and_then(|path| Parameters::from_path(path, locale)),
            allowed,
            report: Arc::new(Mutex::new(Progress::Initial)),
        }
    }
    /// A start that opens what the Session holds and never starts a Workspace of its own.
    pub fn without_workspace() -> Self {
        Self {
            parameters: None,
            allowed: false,
            report: Arc::new(Mutex::new(Progress::Initial)),
        }
    }
    pub(crate) fn admits(&self, snapshot: &Snapshot) -> bool {
        self.allowed
            && snapshot.navigation.workspaces.is_empty()
            && snapshot
                .terminal_contexts
                .iter()
                .all(|context| context.tabs.is_empty())
    }
    pub(crate) fn parameters(&self) -> Result<Parameters, CarrierFailure> {
        self.parameters.clone().ok_or(CarrierFailure::Transport)
    }
    pub(crate) fn retain(&self, progress: Progress) -> Result<(), CarrierFailure> {
        *self.report.lock().map_err(|_| CarrierFailure::Protocol)? = progress;
        Ok(())
    }
    pub fn failure_note(&self, locale: Locale) -> std::io::Result<Option<String>> {
        let report = self
            .report
            .lock()
            .map_err(|_| std::io::Error::other("startup report poisoned"))?;
        let (workspace, unknown) = match &*report {
            Progress::Initial => return Ok(None),
            Progress::WorkspaceUnknown(request) => (None, Some(request.as_str())),
            Progress::Workspace(commit) => (Some(commit.workspace_id.as_str()), None),
        };
        Ok(Some(locale.directory_startup_failure(workspace, unknown)))
    }
}

pub(crate) fn validate_workspace(
    snapshot: &Snapshot,
    session: &SessionId,
    commit: &WorkspaceLaunchCommit,
    parameters: &Parameters,
) -> Result<(ClientContextTabs, ClientMemberTarget), CarrierFailure> {
    if !matches!(
        commit.terminal_outcome,
        Some(WorkbenchTerminalOutcome::Started { .. })
    ) {
        return Err(CarrierFailure::AuthorityDivergence);
    }
    if &snapshot.session_id != session
        || snapshot.revision < commit.revision
        || commit.project_id.is_some()
    {
        return Err(CarrierFailure::AuthorityDivergence);
    }
    let location = ClientContextLocation::Workspace {
        workspace_id: commit.workspace_id.clone(),
        terminal_context_id: commit.terminal_context_id.clone(),
    };
    let cache = project_native_context_tabs(snapshot, &location)
        .map_err(|_| CarrierFailure::AuthorityDivergence)?;
    let directory = cache
        .directory()
        .ok_or(CarrierFailure::AuthorityDivergence)?;
    let tab = cache
        .tab_index(&commit.tab_id)
        .and_then(|index| cache.tabs().get(index))
        .ok_or(CarrierFailure::AuthorityDivergence)?;
    let panel = tab
        .panel_index(&commit.panel_id)
        .and_then(|index| tab.panel(index))
        .ok_or(CarrierFailure::AuthorityDivergence)?;
    let primary = panel
        .first_primary()
        .ok_or(CarrierFailure::AuthorityDivergence)?;
    let binding = primary
        .binding()
        .ok_or(CarrierFailure::AuthorityDivergence)?;
    if directory.directory_id != commit.directory_id
        || directory.path != parameters.cwd
        || &directory.worker_id != binding.worker_id()
        || primary.presentation_id() != &commit.presentation_id
    {
        return Err(CarrierFailure::AuthorityDivergence);
    }
    let member = ClientMemberTarget {
        tab: commit.tab_id.clone(),
        panel: commit.panel_id.clone(),
        presentation: commit.presentation_id.clone(),
    };
    Ok((cache, member))
}

#[cfg(test)]
pub(crate) mod tests;
