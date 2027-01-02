//! The Workspace that work starts from, read from the canonical snapshot apart from what the Client
//! shows: its first terminal and the folder its sidebar row stands in.
use crate::workbench_projection::{
    ClientContextLocation, ClientContextTabs, ClientMemberTarget, ClientTerminalBinding,
    MenuContextSource, project_native_context_tabs,
};
use orchbee_workbench_protocol::{
    Snapshot, TerminalContext, WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorktreeSource,
    directory_spelling_within, same_directory_spelling,
};

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;

/// The immutable addressed source is independent of the Client's selected
/// Workspace, Tab, leaf or child Agent. Revision records discovery provenance;
/// later checks compare the complete source scope rather than unrelated writes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AddressedWorktreeSource {
    workspace_id: WorkbenchWorkspaceId,
    pub cache: ClientContextTabs,
    member: Option<ClientMemberTarget>,
    primary: Option<ClientTerminalBinding>,
    source: MenuContextSource,
    context: TerminalContext,
    /// The first terminal's directory the Server follows, which the sidebar's location line shows.
    /// A change to it restarts discovery; the directory Git reads is the Server's fresh answer.
    followed: Option<WorkbenchDirectoryPath>,
}

impl AddressedWorktreeSource {
    pub(crate) fn capture(
        snapshot: &Snapshot,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<Self> {
        let workspace = snapshot.navigation.workspace(workspace_id)?;
        let location = ClientContextLocation::Workspace {
            workspace_id: workspace.workspace_id.clone(),
            terminal_context_id: workspace.terminal_context_id.clone(),
        };
        let cache = project_native_context_tabs(snapshot, &location).ok()?;
        let source = cache.menu_context_source(&location)?;
        let first = cache.tabs().first().and_then(|tab| {
            let panel = tab.panel(0)?;
            Some((tab, panel, panel.first_primary()?))
        });
        let member = first.map(|(tab, panel, primary)| ClientMemberTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            presentation: primary.presentation_id().clone(),
        });
        let primary = first.and_then(|(_, _, primary)| primary.binding()).cloned();
        let context = cache.canonical_context()?.clone();
        let followed = workspace.terminal_directory.clone();
        Some(Self {
            workspace_id: workspace_id.clone(),
            cache,
            member,
            primary,
            source,
            context,
            followed,
        })
    }

    pub const fn workspace_id(&self) -> &WorkbenchWorkspaceId {
        &self.workspace_id
    }

    /// The Workspace's own directory, which its worktrees are or lie in.
    pub(crate) fn own_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        self.cache.directory().map(|directory| &directory.path)
    }

    /// The directory the sidebar's row describes: the first terminal's, otherwise the Workspace's.
    pub(crate) fn stands_in(&self) -> Option<&WorkbenchDirectoryPath> {
        self.followed.as_ref().or_else(|| self.own_directory())
    }

    /// Whether this source stands in `directory` or below it.
    pub(crate) fn stands_under(&self, directory: &WorkbenchDirectoryPath) -> bool {
        self.stands_in()
            .is_some_and(|here| directory_spelling_within(here.as_str(), directory.as_str()))
    }

    /// The terminals that end when the Workspace closes.
    pub(crate) fn terminal_count(&self) -> usize {
        self.cache
            .tabs()
            .iter()
            .map(|tab| {
                (0..tab.panel_count())
                    .filter_map(|index| tab.panel(index))
                    .flat_map(|panel| panel.presentations())
                    .filter(|presentation| presentation.binding().is_some())
                    .count()
            })
            .sum()
    }

    /// The name the Workspace goes by.
    pub(crate) fn label(&self) -> &str {
        self.cache
            .canonical_snapshot()
            .navigation
            .workspace(&self.workspace_id)
            .map_or("", |workspace| &workspace.label)
    }

    /// The same source, standing in the same directory.
    pub fn unchanged(&self, snapshot: &Snapshot) -> bool {
        Self::capture(snapshot, &self.workspace_id)
            .is_some_and(|current| self.stands_with(&current))
    }

    /// Whether `other` is the same source, standing in the same directory.
    pub(crate) fn stands_with(&self, other: &Self) -> bool {
        self.moved_to(other) && self.followed == other.followed
    }

    /// Whether `snapshot` still holds this source, wherever its first terminal stands now. A menu
    /// outlives a `cd`; only its discovery starts over.
    pub(crate) fn current(&self, snapshot: &Snapshot) -> bool {
        Self::capture(snapshot, &self.workspace_id).is_some_and(|current| self.moved_to(&current))
    }

    /// Whether `next` is this source, wherever its first terminal stands now.
    pub(crate) fn moved_to(&self, next: &Self) -> bool {
        self.workspace_id == next.workspace_id
            && self.cache.session_id() == next.cache.session_id()
            && self.source == next.source
            && self.context == next.context
            && self.member == next.member
            && self.primary == next.primary
    }

    /// The source an operation names to a Server without `worktree-sets`, from its
    /// `workbench.current-directory` answer for the Workspace; `None` when neither it nor the
    /// Workspace has a directory. The Server answers where the first terminal stands now, else the
    /// Workspace's own directory. The Workspace stays the owner the Server groups alongside.
    pub fn resolve(&self, observed: Option<&WorkbenchDirectoryPath>) -> Option<WorktreeSource> {
        let workspace_id = self.workspace_id.clone();
        match observed {
            Some(path) if !self.own(path) => Some(WorktreeSource::WorkspaceDirectory {
                workspace_id,
                path: path.clone(),
            }),
            Some(_) => Some(WorktreeSource::Workspace { workspace_id }),
            None => self
                .cache
                .directory()
                .map(|_| WorktreeSource::Workspace { workspace_id }),
        }
    }

    /// Whether `path` names the Workspace's own directory on its first terminal's Worker.
    fn own(&self, path: &WorkbenchDirectoryPath) -> bool {
        self.cache.directory().is_some_and(|directory| {
            self.primary
                .as_ref()
                .is_none_or(|primary| directory.worker_id == *primary.worker_id())
                && same_directory_spelling(directory.path.as_str(), path.as_str())
        })
    }
}
