//! Private retained configuration, terminal directories, Agent session references, the Recent list,
//! the Presentations a machine stopped, the folders Workspaces left on other machines, the
//! terminals that had ended and the programs terminals were created with, without physical runtime
//! authority.

use std::{
    collections::{BTreeMap, BTreeSet},
    fmt,
};

use orchbee_workbench_protocol::{
    AgentStartSelector, AreaNode, ContractError, LaunchProfileEntry, LaunchProfileId,
    LaunchProfileName, LaunchSelection, MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES,
    MAXIMUM_LAUNCH_PROFILE_ENTRIES, MAXIMUM_RECENT_AGENTS, PanelContent, PanelNode, Presentation,
    PresentationBinding, PresentationTerminalEnd, ProtocolVersion, SessionId, Snapshot,
    TerminalContext, TerminalPresentationId, WebContent, WebContentAddress, WebContentProfile,
    WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement, WorkbenchProtocolDocument,
    WorkbenchRevision, WorkerId, serialize_document,
};
use serde::{Deserialize, Serialize};

use super::{
    ProjectIdentities, RANDOM_PROJECT_FLOOR, WorkbenchAuthority, catalog_serialized_size,
    floating_area, identity,
    machine_stops::{MachineStops, StoredMachineStop},
    workspace_folders::{StoredWorkspaceFolder, WorkspaceFolders},
};
use crate::workbench_projection::{WorkbenchProjectionStore, drop_contents};

mod contexts;
use contexts::StoredContext;
mod navigation;
use navigation::StoredNavigation;
mod agent_sessions;
pub use agent_sessions::{AgentResumeProvider, RetainedAgentSession};
mod directories;
mod ended;
mod lineage;
pub(super) use lineage::LayoutLineage;
mod programs;
pub use programs::RestartProgram;
mod restore;
pub use restore::{PreparedWorkbenchRestoreBinding, WorkbenchRestoreError, WorkbenchRestoreTarget};

pub const MAXIMUM_WORKBENCH_CHECKPOINT_BYTES: usize = 2 * 1024 * 1024;

/// The version every Project identity of which came from the Session's counter, as releases up to
/// 0.1.0-beta.22 wrote it, and as a Session that could not move off it still writes.
const COUNTER_PROJECTS: u32 = 1;
/// The version every Project identity in which is random, as this build still writes while nothing
/// needs more, so that a build that reads no later version still reads it.
const RANDOM_PROJECTS: u32 = 2;
/// The version this build writes once a Workspace has a layout or a Panel holds a file, which
/// version 2 cannot spell. Development builds wrote it with several contents stacked in a Panel,
/// which reading splits into Tabs, and with several floating Areas, which reading gathers into the
/// floating window.
const AREAS: u32 = 3;
/// The version this build writes once a Panel holds a web page or the Session keeps a browser
/// profile, which version 3 cannot spell.
const PAGES: u32 = 4;
/// The version this build writes once a Presentation holds a draft of an Agent's start, which
/// version 4 cannot spell.
const DRAFTS: u32 = 5;
/// The version this build writes once a Panel holds the page of ports and processes, which version
/// 5 cannot spell.
const PROCESSES: u32 = 6;
/// The version this build writes once a Panel holds the usage page or a web page that shows a file,
/// which version 6 cannot spell.
const VERSION: u32 = 7;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorkbenchCheckpointError {
    ForeignWorker,
    EncodedTooLarge { actual: usize, maximum: usize },
    InvalidDocument,
    UnsupportedVersion(u32),
    InvalidProjection(ContractError),
    InvalidIdentity,
    InvalidCatalog,
    TerminalBinding,
    InvalidTerminalDirectory,
    InvalidAgentSession,
    InvalidMachineStop,
    InvalidWorkspaceFolder,
    InvalidTerminalEnd,
    InvalidTerminalProgram,
}

impl fmt::Display for WorkbenchCheckpointError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ForeignWorker => formatter.write_str("checkpoint contains a foreign Worker"),
            Self::EncodedTooLarge { actual, maximum } => write!(
                formatter,
                "checkpoint uses {actual} bytes; maximum is {maximum}"
            ),
            Self::InvalidDocument => formatter.write_str("invalid Workbench checkpoint document"),
            Self::UnsupportedVersion(version) => write!(
                formatter,
                "unsupported Workbench checkpoint version {version}; expected version {VERSION} or earlier"
            ),
            Self::InvalidProjection(error) => error.fmt(formatter),
            Self::InvalidIdentity => {
                formatter.write_str("checkpoint identity allocation is invalid")
            }
            Self::InvalidCatalog => {
                formatter.write_str("checkpoint launch profile catalog is invalid")
            }
            Self::TerminalBinding => {
                formatter.write_str("checkpoint cannot retain terminal bindings")
            }
            Self::InvalidTerminalDirectory => {
                formatter.write_str("invalid checkpoint terminal directory")
            }
            Self::InvalidAgentSession => formatter.write_str("invalid checkpoint Agent session"),
            Self::InvalidMachineStop => formatter.write_str("invalid checkpoint machine stop"),
            Self::InvalidWorkspaceFolder => {
                formatter.write_str("invalid checkpoint Workspace folder")
            }
            Self::InvalidTerminalEnd => formatter.write_str("invalid checkpoint terminal end"),
            Self::InvalidTerminalProgram => {
                formatter.write_str("invalid checkpoint terminal program")
            }
        }
    }
}

impl std::error::Error for WorkbenchCheckpointError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::InvalidProjection(error) => Some(error),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
struct Counter(u128);

impl TryFrom<String> for Counter {
    type Error = WorkbenchCheckpointError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value)
    }
}

impl From<Counter> for String {
    fn from(value: Counter) -> Self {
        identity(value.0)
    }
}

impl Counter {
    fn parse(value: &str) -> Result<Self, WorkbenchCheckpointError> {
        if value.len() != 32
            || !value
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        {
            return Err(WorkbenchCheckpointError::InvalidIdentity);
        }
        let counter = u128::from_str_radix(value, 16)
            .map_err(|_error| WorkbenchCheckpointError::InvalidIdentity)?;
        if counter == 0 {
            return Err(WorkbenchCheckpointError::InvalidIdentity);
        }
        Ok(Self(counter))
    }
}

#[derive(Serialize, Deserialize)]
enum Schema {
    #[serde(rename = "orchbee.workbench.checkpoint")]
    Workbench,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Checkpoint {
    schema: Schema,
    version: u32,
    last_identity: Counter,
    navigation: StoredNavigation,
    terminal_contexts: Vec<StoredContext>,
    profiles: Vec<StoredProfile>,
    terminal_directories: Vec<directories::StoredDirectory>,
    /// Always written; an omitted list reads as no references, while a present list is strict.
    #[serde(default)]
    agent_sessions: Vec<agent_sessions::StoredAgentSession>,
    /// Always written; an omitted list reads as no lineage, while a present list is strict.
    #[serde(default)]
    layout_lineage: Vec<lineage::StoredLineage>,
    /// The Session's Recent list, newest first. Always written; an omitted list reads as empty,
    /// while a present list is strict.
    #[serde(default)]
    recent_agents: Vec<AgentStartSelector>,
    /// Each Presentation whose terminal a machine stopped. Written only when one is, so a Session
    /// that never had one writes what earlier builds read; an omitted list reads as empty, while a
    /// present list is strict.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    machine_stops: Vec<StoredMachineStop>,
    /// The folder each Workspace last used on each machine it left. Written only when one is kept,
    /// so a Session whose Workspaces never changed machine writes what earlier builds read; an
    /// omitted list reads as empty, while a present list is strict.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    workspace_folders: Vec<StoredWorkspaceFolder>,
    /// Each Presentation whose terminal on this computer had ended, how it ended and the kept
    /// output it showed. Written only when one had, so a Session whose terminals all ran writes what
    /// earlier builds read; an omitted list reads as empty, while a present list is strict.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    ended_terminals: Vec<ended::StoredEnd>,
    /// What a restart starts for each Presentation whose terminal was created with a program of its
    /// own. Written only when one was, so a Session whose terminals all started the default program
    /// writes what earlier builds read; an omitted list reads as empty, while a present list is
    /// strict.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    terminal_programs: Vec<programs::StoredProgram>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredProfile {
    counter: Counter,
    name: LaunchProfileName,
    launch: LaunchSelection,
}

/// What the Session knows of its bound terminals beyond what a save observes of them.
#[derive(Clone, Debug, Default)]
pub struct TerminalFacts {
    /// How each terminal that ended ended, which a restore holds unbound instead of starting again.
    pub ends: Vec<(PresentationBinding, PresentationTerminalEnd)>,
    /// What a restart starts for each terminal created with a program of its own.
    pub programs: Vec<(PresentationBinding, RestartProgram)>,
    /// The folder each terminal on a remote node was last in, as its own machine spells it.
    pub node_directories: Vec<(PresentationBinding, WorkbenchDirectoryPath)>,
}

impl TerminalFacts {
    /// How the terminal `binding` names ended, if it did.
    fn end(&self, binding: &PresentationBinding) -> Option<PresentationTerminalEnd> {
        self.ends
            .iter()
            .find(|(ended, _)| ended == binding)
            .map(|(_, end)| *end)
    }

    /// What a restart starts for the terminal `binding` names; none for the default program.
    fn program(&self, binding: &PresentationBinding) -> Option<&RestartProgram> {
        self.programs
            .iter()
            .find(|(created, _)| created == binding)
            .map(|(_, program)| program)
    }

    /// The folder the terminal `binding` names, one on a remote node, was last in, if known.
    fn node_directory(&self, binding: &PresentationBinding) -> Option<&WorkbenchDirectoryPath> {
        self.node_directories
            .iter()
            .find(|(seen, _)| seen == binding)
            .map(|(_, directory)| directory)
    }
}

impl WorkbenchAuthority {
    /// The Worker ids of the Session's remote nodes, as [`Self::node_machines`] names them. A
    /// checkpoint neither observes nor keeps their terminals; the binding record keeps those.
    pub fn node_workers(&self) -> BTreeSet<WorkerId> {
        node_machines(self.snapshot()).into_keys().collect()
    }

    /// The machine of each remote node, by the Worker id every Worker of that node connects with:
    /// as the Session's Directories name them, and as the terminals that run on that machine are
    /// bound.
    pub fn node_machines(&self) -> BTreeMap<WorkerId, WorkbenchMachineId> {
        node_machines(self.snapshot())
    }

    /// Captures committed configuration without changing this authority or authorizing effects.
    pub fn checkpoint(&self, local_worker: &WorkerId) -> Result<Vec<u8>, WorkbenchCheckpointError> {
        self.checkpoint_with_observations(local_worker, &[], None)
    }

    /// The runtime supplies directory and live Agent session observations after exact
    /// physical-generation fencing. `agent_sessions = None` means recording is off: no Agent
    /// session row is written, not even a pending restart reference.
    pub fn checkpoint_with_observations(
        &self,
        local_worker: &WorkerId,
        directories: &[(PresentationBinding, WorkbenchDirectoryPath)],
        agent_sessions: Option<&[(PresentationBinding, RetainedAgentSession)]>,
    ) -> Result<Vec<u8>, WorkbenchCheckpointError> {
        self.checkpoint_with_terminal_output(local_worker, directories, agent_sessions, None)
    }

    /// As [`Self::checkpoint_with_observations`], also naming each terminal's kept output token.
    /// `outputs = None` means replay is off: no row names output, not even a held one's.
    pub fn checkpoint_with_terminal_output(
        &self,
        local_worker: &WorkerId,
        directories: &[(PresentationBinding, WorkbenchDirectoryPath)],
        agent_sessions: Option<&[(PresentationBinding, RetainedAgentSession)]>,
        outputs: Option<&[(PresentationBinding, u64)]>,
    ) -> Result<Vec<u8>, WorkbenchCheckpointError> {
        self.checkpoint_with_recent_agents(local_worker, directories, agent_sessions, outputs, &[])
    }

    /// As [`Self::checkpoint_with_terminal_output`], also saving the Session's Recent list, newest
    /// first. The Agent catalog owns that list; this authority only carries it to disk.
    pub fn checkpoint_with_recent_agents(
        &self,
        local_worker: &WorkerId,
        directories: &[(PresentationBinding, WorkbenchDirectoryPath)],
        agent_sessions: Option<&[(PresentationBinding, RetainedAgentSession)]>,
        outputs: Option<&[(PresentationBinding, u64)]>,
        recent_agents: &[AgentStartSelector],
    ) -> Result<Vec<u8>, WorkbenchCheckpointError> {
        self.checkpoint_with_terminal_facts(
            local_worker,
            directories,
            agent_sessions,
            outputs,
            recent_agents,
            &TerminalFacts::default(),
        )
    }

    /// As [`Self::checkpoint_with_recent_agents`], also naming what `terminals` knows of the bound
    /// ones. A checkpoint too large with the programs they were created with leaves those out. A
    /// retired authority still gives its last committed state, so its Session's next start has it.
    pub fn checkpoint_with_terminal_facts(
        &self,
        local_worker: &WorkerId,
        directories: &[(PresentationBinding, WorkbenchDirectoryPath)],
        agent_sessions: Option<&[(PresentationBinding, RetainedAgentSession)]>,
        outputs: Option<&[(PresentationBinding, u64)]>,
        recent_agents: &[AgentStartSelector],
        terminals: &TerminalFacts,
    ) -> Result<Vec<u8>, WorkbenchCheckpointError> {
        validate_catalog(&self.catalog)?;
        validate_recent_agents(recent_agents)?;
        // Serialization alone does not validate the shared graph. Validate before recursion.
        let projection = validate_projection(self.snapshot().clone())?;
        // Of a remote node's terminals only their kept output and the folder `terminals` names are
        // kept: nothing observed of their Agents, and the binding record keeps the terminals
        // themselves.
        let nodes = node_machines(self.snapshot());
        let local = |binding: &PresentationBinding| !nodes.contains_key(&binding.worker_id);
        let directories: Vec<_> = directories
            .iter()
            .filter(|(binding, _)| local(binding))
            .cloned()
            .collect();
        let agent_sessions: Option<Vec<_>> = agent_sessions.map(|sessions| {
            sessions
                .iter()
                .filter(|(binding, _)| local(binding))
                .cloned()
                .collect()
        });
        let mut terminal_directories =
            directories::capture(self, local_worker, &directories, outputs, terminals)?;
        let agent_sessions = agent_sessions::capture(
            self,
            local_worker,
            agent_sessions.as_deref(),
            &terminal_directories,
        )?;
        let ended_terminals = ended::capture(self, terminals, outputs, &mut terminal_directories);
        // Pages of a Temporary profile are never written, and leave what only they filled.
        let mut kept = projection.snapshot().clone();
        drop_contents(&mut kept, |content| {
            content
                .web()
                .is_some_and(|web| matches!(web.profile, WebContentProfile::Temporary { .. }))
        });
        let mut snapshot = kept.clone();
        for context in &mut snapshot.terminal_contexts {
            for tab in &mut context.tabs {
                remove_local_bindings(&mut tab.root, local_worker, &nodes)?;
            }
        }
        let profiles = self
            .catalog
            .iter()
            .map(|entry| {
                let counter = entry
                    .profile_id
                    .as_str()
                    .strip_prefix(self.session_id().as_str())
                    .and_then(|suffix| suffix.strip_prefix(':'))
                    .ok_or(WorkbenchCheckpointError::InvalidIdentity)?;
                Ok(StoredProfile {
                    counter: Counter::parse(counter)?,
                    name: entry.name.clone(),
                    launch: entry.launch.clone(),
                })
            })
            .collect::<Result<Vec<_>, WorkbenchCheckpointError>>()?;
        let last_identity = Counter::parse(&identity(self.last_identity))?;
        let random_version = written_version(&snapshot);
        let version = match self.project_identities {
            ProjectIdentities::Counter => COUNTER_PROJECTS,
            ProjectIdentities::Random => random_version,
        };
        validate_identities(&snapshot, &profiles, last_identity, version)?;
        let navigation = StoredNavigation::capture(snapshot.navigation, local_worker)?;
        let terminal_contexts = snapshot
            .terminal_contexts
            .into_iter()
            .map(StoredContext::from)
            .collect::<Vec<_>>();
        let mut checkpoint = Checkpoint {
            schema: Schema::Workbench,
            version,
            last_identity,
            navigation,
            terminal_contexts,
            profiles,
            terminal_directories,
            agent_sessions,
            layout_lineage: self.layout_lineage.capture(&kept),
            recent_agents: recent_agents.to_vec(),
            machine_stops: self.machine_stops.capture(&kept),
            workspace_folders: self.workspace_folders.capture(&kept),
            ended_terminals,
            terminal_programs: programs::capture(self, terminals),
        };
        let encode = |checkpoint: &Checkpoint| {
            serde_json::to_vec(checkpoint)
                .map_err(|_error| WorkbenchCheckpointError::InvalidDocument)
        };
        let mut encoded = encode(&checkpoint)?;
        if enforce_encoded_limit(&encoded).is_err() && !checkpoint.terminal_programs.is_empty() {
            checkpoint.terminal_programs.clear();
            encoded = encode(&checkpoint)?;
        }
        enforce_encoded_limit(&encoded)?;
        Ok(encoded)
    }

    /// The caller supplies a fresh boot Session and its admitted local Worker.
    pub fn from_checkpoint(
        encoded: &[u8],
        session_id: SessionId,
        local_worker: &WorkerId,
    ) -> Result<Self, WorkbenchCheckpointError> {
        WorkbenchCheckpoint::parse(encoded)?.reconstruct(session_id, local_worker)
    }
}

/// Fully validated retained configuration, admitted before creating runtime processes.
/// Its private records contain no live Session, Worker, terminal or controller authority.
pub struct WorkbenchCheckpoint {
    checkpoint: Checkpoint,
}

impl WorkbenchCheckpoint {
    pub fn parse(encoded: &[u8]) -> Result<Self, WorkbenchCheckpointError> {
        enforce_encoded_limit(encoded)?;
        let mut checkpoint: Checkpoint = serde_json::from_slice(encoded)
            .map_err(|_error| WorkbenchCheckpointError::InvalidDocument)?;
        if !matches!(
            checkpoint.version,
            COUNTER_PROJECTS | RANDOM_PROJECTS | AREAS | PAGES | DRAFTS | PROCESSES | VERSION
        ) {
            return Err(WorkbenchCheckpointError::UnsupportedVersion(
                checkpoint.version,
            ));
        }
        let mut last_identity = checkpoint.last_identity.0;
        for context in &mut checkpoint.terminal_contexts {
            context.split_stacked_panels(&mut last_identity)?;
        }
        checkpoint.last_identity = Counter(last_identity);
        // These values only validate the shared graph shape. No authority is constructed,
        // retained or published; actual boot identities arrive during reconstruction.
        let validation_session = validation_session();
        let validation_worker = WorkerId::parse("00000000000000000000000000000001")
            .expect("canonical nonzero validation identity");
        let _validated = checkpoint_parts(&checkpoint, &validation_session, &validation_worker)?;
        Ok(Self { checkpoint })
    }

    pub fn reconstruct(
        self,
        session_id: SessionId,
        local_worker: &WorkerId,
    ) -> Result<WorkbenchAuthority, WorkbenchCheckpointError> {
        let parts = checkpoint_parts(&self.checkpoint, &session_id, local_worker)?;
        let mut authority = WorkbenchAuthority::new(session_id)
            .map_err(WorkbenchCheckpointError::InvalidProjection)?;
        authority.projection = parts.projection;
        authority.last_identity = parts.last_identity;
        authority.project_identities = match self.checkpoint.version {
            COUNTER_PROJECTS => ProjectIdentities::Counter,
            _ => ProjectIdentities::Random,
        };
        authority.catalog = parts.catalog;
        authority.restart_outputs = self
            .checkpoint
            .terminal_directories
            .iter()
            .filter_map(|r| Some((r.presentation_id.clone(), r.output?.0)))
            .chain(
                ended::outputs(&self.checkpoint.ended_terminals)
                    .map(|(presentation, token)| (presentation.clone(), token)),
            )
            .collect();
        authority.restart_directories = self
            .checkpoint
            .terminal_directories
            .into_iter()
            .map(|r| (r.presentation_id, r.path))
            .collect();
        authority.restart_agent_sessions = parts.agent_sessions;
        authority.layout_lineage = parts.layout_lineage;
        authority.machine_stops = parts.machine_stops;
        authority.workspace_folders = parts.workspace_folders;
        authority.restart_ends = parts.ends;
        authority.restart_programs = parts.programs;
        Ok(authority)
    }
}

impl WorkbenchCheckpoint {
    /// Whether this checkpoint still takes Project identities from the Session's counter, which
    /// [`Self::upgrade`] steps up. Version 2 needs no step: versions 3 to 7 only add what it cannot
    /// spell.
    #[must_use]
    pub fn upgrade_needed(&self) -> bool {
        self.checkpoint.version == COUNTER_PROJECTS
    }

    /// The checkpoint step from version 1 to 2: a checkpoint whose Project identities came from the
    /// Session's counter gives every Project a random one, which the Project order and each member
    /// Workspace follow, and comes back with the payload to publish. `None` for a current one. The
    /// caller draws `seed` from operating-system randomness, so the identities differ from every
    /// other Session's. The result passes this build's parser; nothing is written here.
    pub fn upgrade(
        &self,
        seed: &[u8],
    ) -> Result<Option<(Self, Vec<u8>)>, WorkbenchCheckpointError> {
        if !self.upgrade_needed() {
            return Ok(None);
        }
        let current = serde_json::to_vec(&self.checkpoint)
            .map_err(|_error| WorkbenchCheckpointError::InvalidDocument)?;
        let mut next: Checkpoint = serde_json::from_slice(&current)
            .map_err(|_error| WorkbenchCheckpointError::InvalidDocument)?;
        next.navigation.give_projects_random_identities(seed)?;
        next.version = if next.navigation.has_browser_profiles()
            || next
                .terminal_contexts
                .iter()
                .any(StoredContext::holds_pages)
        {
            PAGES
        } else if next.navigation.has_layouts()
            || next
                .terminal_contexts
                .iter()
                .any(StoredContext::holds_files)
        {
            AREAS
        } else {
            RANDOM_PROJECTS
        };
        let encoded = serde_json::to_vec(&next)
            .map_err(|_error| WorkbenchCheckpointError::InvalidDocument)?;
        Ok(Some((Self::parse(&encoded)?, encoded)))
    }

    /// The Session's saved Recent list, newest first; empty when the checkpoint has none.
    #[must_use]
    pub fn recent_agents(&self) -> &[AgentStartSelector] {
        &self.checkpoint.recent_agents
    }

    /// Every kept terminal output token this checkpoint names; any other kept file is stale.
    #[must_use]
    pub fn terminal_output_tokens(&self) -> Vec<u64> {
        self.checkpoint
            .terminal_directories
            .iter()
            .filter_map(|row| row.output.map(|token| token.0))
            .chain(ended::outputs(&self.checkpoint.ended_terminals).map(|(_, token)| token))
            .collect()
    }
}

fn validation_session() -> SessionId {
    SessionId::parse("00000000000000000000000000000001")
        .expect("canonical nonzero validation identity")
}

struct CheckpointParts {
    projection: WorkbenchProjectionStore,
    /// The checkpoint's last identity, past those that gathering its floating Areas took.
    last_identity: u128,
    catalog: Vec<LaunchProfileEntry>,
    agent_sessions: BTreeMap<TerminalPresentationId, RetainedAgentSession>,
    layout_lineage: LayoutLineage,
    machine_stops: MachineStops,
    workspace_folders: WorkspaceFolders,
    ends: BTreeMap<TerminalPresentationId, PresentationTerminalEnd>,
    programs: BTreeMap<TerminalPresentationId, RestartProgram>,
}

fn checkpoint_parts(
    checkpoint: &Checkpoint,
    session_id: &SessionId,
    local_worker: &WorkerId,
) -> Result<CheckpointParts, WorkbenchCheckpointError> {
    if checkpoint.profiles.len() > MAXIMUM_LAUNCH_PROFILE_ENTRIES {
        return Err(WorkbenchCheckpointError::InvalidCatalog);
    }
    validate_recent_agents(&checkpoint.recent_agents)?;
    let catalog = checkpoint
        .profiles
        .iter()
        .map(|profile| {
            Ok(LaunchProfileEntry {
                profile_id: LaunchProfileId::parse(&format!(
                    "{}:{}",
                    session_id.as_str(),
                    identity(profile.counter.0)
                ))
                .map_err(|_error| WorkbenchCheckpointError::InvalidIdentity)?,
                name: profile.name.clone(),
                launch: profile.launch.clone(),
            })
        })
        .collect::<Result<Vec<_>, WorkbenchCheckpointError>>()?;
    validate_catalog(&catalog)?;
    let mut snapshot = Snapshot {
        protocol_version: ProtocolVersion,
        revision: WorkbenchRevision::new(0),
        session_id: session_id.clone(),
        navigation: checkpoint.navigation.restore(local_worker)?,
        terminal_contexts: checkpoint
            .terminal_contexts
            .iter()
            .cloned()
            .map(TerminalContext::try_from)
            .collect::<Result<_, _>>()?,
    };
    // A page of a Temporary profile is never written.
    let temporary = snapshot.terminal_contexts.iter().any(|context| {
        context.tabs.iter().any(|tab| {
            tab.root.panels().into_iter().any(|panel| {
                panel
                    .content
                    .web()
                    .is_some_and(|web| matches!(web.profile, WebContentProfile::Temporary { .. }))
            })
        })
    });
    if temporary {
        return Err(WorkbenchCheckpointError::InvalidDocument);
    }
    let mut last_identity = checkpoint.last_identity.0;
    floating_area::gather(&mut snapshot, &mut last_identity)
        .map_err(|_failure| WorkbenchCheckpointError::InvalidDocument)?;
    let projection = validate_projection(snapshot)?;
    validate_identities(
        projection.snapshot(),
        &checkpoint.profiles,
        Counter(last_identity),
        checkpoint.version,
    )?;
    directories::validate(&checkpoint.terminal_directories, projection.snapshot())?;
    let agent_sessions = agent_sessions::validate(
        &checkpoint.agent_sessions,
        projection.snapshot(),
        &checkpoint.terminal_directories,
    )?;
    let layout_lineage = LayoutLineage::restore(
        &checkpoint.layout_lineage,
        projection.snapshot(),
        last_identity,
    )?;
    let machine_stops = MachineStops::admit(&checkpoint.machine_stops, projection.snapshot())
        .ok_or(WorkbenchCheckpointError::InvalidMachineStop)?;
    let workspace_folders =
        WorkspaceFolders::admit(&checkpoint.workspace_folders, projection.snapshot())
            .ok_or(WorkbenchCheckpointError::InvalidWorkspaceFolder)?;
    let ends = ended::admit(
        &checkpoint.ended_terminals,
        projection.snapshot(),
        &checkpoint.terminal_directories,
    )?;
    let programs = programs::admit(&checkpoint.terminal_programs, projection.snapshot())?;
    Ok(CheckpointParts {
        projection,
        last_identity,
        catalog,
        agent_sessions,
        layout_lineage,
        machine_stops,
        workspace_folders,
        ends,
        programs,
    })
}
fn enforce_encoded_limit(encoded: &[u8]) -> Result<(), WorkbenchCheckpointError> {
    if encoded.len() > MAXIMUM_WORKBENCH_CHECKPOINT_BYTES {
        return Err(WorkbenchCheckpointError::EncodedTooLarge {
            actual: encoded.len(),
            maximum: MAXIMUM_WORKBENCH_CHECKPOINT_BYTES,
        });
    }
    Ok(())
}

fn validate_projection(
    snapshot: Snapshot,
) -> Result<WorkbenchProjectionStore, WorkbenchCheckpointError> {
    let encoded = serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot))
        .map_err(WorkbenchCheckpointError::InvalidProjection)?;
    WorkbenchProjectionStore::load(&encoded).map_err(WorkbenchCheckpointError::InvalidProjection)
}

/// At most [`MAXIMUM_RECENT_AGENTS`] providers, each once.
fn validate_recent_agents(recent: &[AgentStartSelector]) -> Result<(), WorkbenchCheckpointError> {
    let unique = recent
        .iter()
        .enumerate()
        .all(|(index, agent)| !recent[..index].contains(agent));
    if recent.len() > MAXIMUM_RECENT_AGENTS || !unique {
        return Err(WorkbenchCheckpointError::InvalidDocument);
    }
    Ok(())
}

fn validate_catalog(catalog: &[LaunchProfileEntry]) -> Result<(), WorkbenchCheckpointError> {
    if catalog.len() > MAXIMUM_LAUNCH_PROFILE_ENTRIES
        || catalog_serialized_size(catalog)
            .is_none_or(|size| size > MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES)
    {
        return Err(WorkbenchCheckpointError::InvalidCatalog);
    }
    Ok(())
}

/// The machine of each remote node, by the Worker id the Session's Directories name for it, and by
/// the Worker each terminal that runs on a remote machine is bound on.
fn node_machines(snapshot: &Snapshot) -> BTreeMap<WorkerId, WorkbenchMachineId> {
    let navigation = &snapshot.navigation;
    let mut machines: BTreeMap<WorkerId, WorkbenchMachineId> = navigation
        .directories
        .iter()
        .filter_map(|directory| Some((directory.worker_id.clone(), directory.machine.clone()?)))
        .collect();
    for context in &snapshot.terminal_contexts {
        let workspace = navigation.context_placement(&context.terminal_context_id);
        for tab in &context.tabs {
            super::terminal_membership::visit_panel_presentations(
                &tab.root,
                &mut |_, presentation| {
                    if let (Some(binding), WorkbenchPlacement::Machine(machine)) =
                        (&presentation.binding, presentation.placement(&workspace))
                    {
                        machines.entry(binding.worker_id.clone()).or_insert(machine);
                    }
                },
            );
        }
    }
    machines
}

/// Clears every binding of the local Worker and of the remote nodes `nodes` names; a binding of
/// any other Worker refuses.
fn remove_local_bindings(
    node: &mut PanelNode,
    local_worker: &WorkerId,
    nodes: &BTreeMap<WorkerId, WorkbenchMachineId>,
) -> Result<(), WorkbenchCheckpointError> {
    match node {
        PanelNode::Split { children, .. } => {
            for child in children.iter_mut() {
                remove_local_bindings(&mut child.node, local_worker, nodes)?;
            }
        }
        PanelNode::Panel(panel) => {
            for presentation in panel.presentations_mut() {
                if presentation.binding.as_ref().is_some_and(|binding| {
                    binding.worker_id != *local_worker && !nodes.contains_key(&binding.worker_id)
                }) {
                    return Err(WorkbenchCheckpointError::ForeignWorker);
                }
                presentation.binding = None;
                presentation.launch_failure = None;
                presentation.launch_program = None;
                presentation.agent_not_resumed = None;
                presentation.agent_start_failure = None;
                presentation.new_conversation = None;
                presentation.conversation_title = None;
            }
        }
    }
    Ok(())
}

struct Identities {
    maximum: Counter,
    seen: BTreeSet<u128>,
}

impl Identities {
    fn insert(&mut self, value: &str) -> Result<(), WorkbenchCheckpointError> {
        let value = Counter::parse(value)?;
        if value.0 > self.maximum.0 || !self.seen.insert(value.0) {
            return Err(WorkbenchCheckpointError::InvalidIdentity);
        }
        Ok(())
    }

    /// A random Project identity: in the range the counter never reaches, and unique.
    fn random(&mut self, value: &str) -> Result<(), WorkbenchCheckpointError> {
        let value = Counter::parse(value)?;
        if value.0 < RANDOM_PROJECT_FLOOR || !self.seen.insert(value.0) {
            return Err(WorkbenchCheckpointError::InvalidIdentity);
        }
        Ok(())
    }

    fn presentation(
        &mut self,
        presentation: &Presentation,
    ) -> Result<(), WorkbenchCheckpointError> {
        if presentation.binding.is_some() {
            return Err(WorkbenchCheckpointError::TerminalBinding);
        }
        self.insert(presentation.presentation_id.as_str())
    }

    /// The identities of an Area tree's File Bar, Splits and slots; its Areas of Tabs are terminal
    /// contexts, which each count once on their own.
    fn layout(&mut self, node: &AreaNode) -> Result<(), WorkbenchCheckpointError> {
        match node {
            AreaNode::Tabs { .. } => Ok(()),
            AreaNode::FileBar { area_id } => self.insert(area_id.as_str()),
            AreaNode::Split {
                children, split_id, ..
            } => {
                self.insert(split_id.as_str())?;
                for child in children.iter() {
                    self.insert(child.slot_id.as_str())?;
                    self.layout(&child.node)?;
                }
                Ok(())
            }
        }
    }

    fn panel(&mut self, node: &PanelNode) -> Result<(), WorkbenchCheckpointError> {
        match node {
            PanelNode::Panel(panel) => {
                self.insert(panel.panel_id.as_str())?;
                for presentation in panel.presentations() {
                    self.presentation(presentation)?;
                }
                if let Some(content_id) = panel.content.content_id() {
                    self.insert(content_id.as_str())?;
                }
            }
            PanelNode::Split {
                split_id, children, ..
            } => {
                self.insert(split_id.as_str())?;
                for child in children.iter() {
                    self.insert(child.slot_id.as_str())?;
                    self.panel(&child.node)?;
                }
            }
        }
        Ok(())
    }
}

/// The version a checkpoint of `snapshot` whose Project identities are random is written at:
/// version 2 unless a Workspace has a layout or a Panel holds a file, which version 3 spells, a
/// Panel holds a web page or the Session keeps a browser profile, which version 4 spells, a
/// Presentation holds a draft of an Agent's start, which version 5 spells, or a Panel holds the page
/// of ports and processes, which version 6 spells, or the usage page or a web page that shows a file,
/// which only version 7 spells.
fn written_version(snapshot: &Snapshot) -> u32 {
    let layouts = snapshot
        .navigation
        .workspaces
        .iter()
        .any(|workspace| workspace.layout.is_some());
    let panels = || {
        snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
    };
    let pages = panels().any(|panel| panel.content.web().is_some());
    let drafts = panels()
        .filter_map(|panel| panel.sole_terminal())
        .any(|terminal| terminal.primary_presentation.agent_draft.is_some());
    let shows_file =
        |web: &WebContent| web.address.as_ref().is_some_and(WebContentAddress::is_file);
    if panels().any(|panel| {
        matches!(panel.content, PanelContent::Usage(_))
            || panel.content.web().is_some_and(shows_file)
    }) {
        VERSION
    } else if panels().any(|panel| panel.content.processes().is_some()) {
        PROCESSES
    } else if drafts {
        DRAFTS
    } else if pages || !snapshot.navigation.browser_profiles.is_empty() {
        PAGES
    } else if layouts || panels().any(|panel| !panel.is_sole_terminal()) {
        AREAS
    } else {
        RANDOM_PROJECTS
    }
}

/// Every identity is unique. Version 1 allocates every one from the counter, no later than
/// `last_identity`; version 2 takes every Project's at random instead, above the counter's range.
fn validate_identities(
    snapshot: &Snapshot,
    profiles: &[StoredProfile],
    last_identity: Counter,
    version: u32,
) -> Result<(), WorkbenchCheckpointError> {
    if last_identity.0 >= RANDOM_PROJECT_FLOOR {
        return Err(WorkbenchCheckpointError::InvalidIdentity);
    }
    let mut ids = Identities {
        maximum: last_identity,
        seen: BTreeSet::new(),
    };
    for project in &snapshot.navigation.projects {
        let project_id = project.project_id.as_str();
        match version {
            COUNTER_PROJECTS => ids.insert(project_id)?,
            _ => ids.random(project_id)?,
        }
    }
    for directory in &snapshot.navigation.directories {
        ids.insert(directory.directory_id.as_str())?;
    }
    for workspace in &snapshot.navigation.workspaces {
        ids.insert(workspace.workspace_id.as_str())?;
        if let Some(layout) = &workspace.layout {
            ids.layout(&layout.root)?;
        }
    }
    for context in &snapshot.terminal_contexts {
        ids.insert(context.terminal_context_id.as_str())?;
        for group in &context.groups {
            ids.insert(group.group_id.as_str())?;
        }
        for tab in &context.tabs {
            ids.insert(tab.tab_id.as_str())?;
            ids.panel(&tab.root)?;
        }
    }
    for profile in &snapshot.navigation.browser_profiles {
        ids.insert(profile.profile_id.as_str())?;
    }
    for profile in profiles {
        ids.insert(&identity(profile.counter.0))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
