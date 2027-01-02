//! Defines what a survey asks and finds: the repositories that folders stand in, with their
//! checkouts and newest branches. A survey is larger than one frame, so a Worker keeps it as the
//! bytes this module writes and hands them over in parts; it starts no Git itself.

use crate::{AbsoluteCwd, GitReference, ProtocolError};

/// The most repositories one survey names.
pub const MAXIMUM_SURVEYED_REPOSITORIES: usize = 16;
/// The most branches one survey names, all repositories together.
pub const MAXIMUM_SURVEYED_BRANCHES: usize = 1000;
/// The most bytes one survey takes.
pub const MAXIMUM_WORKTREE_SURVEY_BYTES: usize = 256 * 1024;

/// What the folders and names of one request take at most, which leaves its fixed fields room in the
/// payload of a frame.
const MAXIMUM_SCOPE_BYTES: usize = 7936;

/// What a survey looks at.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeSurveyScope {
    pub(crate) own: Vec<AbsoluteCwd>,
    pub(crate) others: Vec<AbsoluteCwd>,
    /// Name only the branches that hold this text, whatever its case.
    pub like: Option<GitReference>,
    /// The base that serves every repository, looked for in each.
    pub base: Option<GitReference>,
    pub trust_repository: bool,
}

impl WorktreeSurveyScope {
    /// `own` are the folder one stands in, which names the checkout stood in, and then those that are
    /// one's own besides. Their repositories come first, and a folder of them that holds nothing but
    /// worktrees of one feature counts as the one stood in. Of the `others`, those that no longer fit
    /// one request are left out.
    ///
    /// # Errors
    /// Refuses `own` folders that do not fit one request.
    pub fn new(
        own: Vec<AbsoluteCwd>,
        others: Vec<AbsoluteCwd>,
        like: Option<GitReference>,
        base: Option<GitReference>,
        trust_repository: bool,
    ) -> Result<Self, ProtocolError> {
        // Each folder takes two bytes for its length beside its text.
        let field = |folder: &AbsoluteCwd| folder.as_str().len() + 2;
        let text =
            |value: &Option<GitReference>| value.as_ref().map_or(0, |value| value.as_str().len());
        let mut actual = text(&like) + text(&base) + own.iter().map(field).sum::<usize>();
        if actual > MAXIMUM_SCOPE_BYTES || own.len() > usize::from(u8::MAX) {
            return Err(ProtocolError::PayloadTooLarge {
                actual,
                maximum: MAXIMUM_SCOPE_BYTES,
            });
        }
        let others = others
            .into_iter()
            .take_while(|folder| {
                actual += field(folder);
                actual <= MAXIMUM_SCOPE_BYTES
            })
            .collect();
        Ok(Self {
            own,
            others,
            like,
            base,
            trust_repository,
        })
    }

    #[must_use]
    pub fn own(&self) -> &[AbsoluteCwd] {
        &self.own
    }

    #[must_use]
    pub fn others(&self) -> &[AbsoluteCwd] {
        &self.others
    }
}

/// One checkout as its repository records it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeSurveyCheckout {
    pub path: AbsoluteCwd,
    pub branch: Option<GitReference>,
    /// Whether it is a worktree beside the main checkout.
    pub linked: bool,
    /// Its folder is gone.
    pub missing: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeSurveyBranch {
    /// Without the remote's name.
    pub name: GitReference,
    pub local: bool,
    /// The remote a checkout of it would follow, when a remote has it.
    pub remote: Option<GitReference>,
    /// When its newest commit was made, in seconds since 1970.
    pub committed_at: u64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeSurveyRepository {
    /// Its main checkout, or its own folder where it is bare.
    pub root: AbsoluteCwd,
    pub common_directory: AbsoluteCwd,
    /// Which of `checkouts` the first of the own folders is in or holds.
    pub standing: Option<u16>,
    pub checkouts: Vec<WorktreeSurveyCheckout>,
    /// The newest first.
    pub branches: Vec<WorktreeSurveyBranch>,
    /// There are more such branches than these.
    pub more_branches: bool,
    /// Whether the base that serves every repository names a commit in this one.
    pub has_base: bool,
}

/// The repositories a survey found, those of the own folders first.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct WorktreeSurvey {
    pub repositories: Vec<WorktreeSurveyRepository>,
}
