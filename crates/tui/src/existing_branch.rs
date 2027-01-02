//! A branch that exists already, as Open Existing Branch lists it, with what choosing it does.

// module-layer: values

use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorktreeReference};

/// One row of the list. It names everything its choice needs, so a newer answer under the open menu
/// never makes it stand for something else.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExistingBranch {
    /// None for a checkout on no branch, which goes by its path.
    pub branch: Option<WorktreeReference>,
    /// Its files are on disk, in part at least, and no Workspace has them.
    pub on_disk: bool,
    pub opens: Opens,
    /// The repositories it is about; none where only one is in reach.
    pub repositories: Vec<String>,
    /// The remote that has the branch, where no repository has it itself.
    pub remote: Option<WorktreeReference>,
}

/// What choosing a branch does.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Opens {
    /// Goes to the Workspace that has it.
    Workspace(WorkbenchWorkspaceId),
    /// Opens its checkout, which is on disk.
    Checkout(WorkbenchDirectoryPath),
    /// Makes the worktrees still missing and opens them all.
    Worktrees {
        /// A checkout of each repository, which says where it is.
        repositories: Vec<WorkbenchDirectoryPath>,
        /// The folder that has some of them already.
        folder: Option<WorkbenchDirectoryPath>,
        /// They go into a folder of their own, named after their repositories.
        together: bool,
    },
}

impl ExistingBranch {
    /// What the row is known by: its branch, else its checkout's path.
    #[must_use]
    pub fn name(&self) -> &str {
        match (&self.branch, &self.opens) {
            (Some(branch), _) => branch.as_str(),
            (None, Opens::Checkout(path)) => path.as_str(),
            // Only a checkout is without a branch.
            (None, Opens::Workspace(_) | Opens::Worktrees { .. }) => "",
        }
    }

    /// Whether `text` names it: any part of its name or of its checkout's path, in either case and
    /// with either separator.
    #[must_use]
    pub fn matches(&self, text: &str) -> bool {
        let plain = |text: &str| text.to_lowercase().replace('\\', "/");
        let wanted = plain(text.trim());
        let holds = |known: &str| plain(known).contains(&wanted);
        holds(self.name()) || matches!(&self.opens, Opens::Checkout(path) if holds(path.as_str()))
    }
}

/// What the list of branches says in place of a branch.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BranchesNote {
    Reading,
    /// Git or the Server did not say which there are.
    Unavailable,
    /// The Workspace stands outside every repository.
    NotGit,
    Empty,
    /// The repositories have more branches than are listed, which a typed text finds.
    More,
}
