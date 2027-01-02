//! Localized Worktree forms, retained receipts and progress hints.
use super::Locale;
use crate::terminal_text::{PathText, sanitize_terminal_text};
use orchbee_workbench_protocol::{WorktreeFileCount, WorktreeOperationFailure};
use std::borrow::Cow;
mod removal;

/// What a Worktree surface is about, as its title names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeSubject {
    /// A new branch, in the repository or the group of repositories of this name.
    New { place: Option<String> },
    /// A branch that exists already.
    Existing,
    /// One more repository for the Workspace of this name.
    Added { workspace: String },
    /// The worktrees a Workspace closes with.
    Removed { worktrees: usize },
    /// The files that the closed Workspace of this name left.
    Deleted { workspace: String },
}

/// A presentation reason, independent of transport diagnostic text.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeNotice {
    PresentationUnavailable,
    Preparing,
    InvalidInput,
    InputLimit,
    SourceUnavailable,
    ListingUnavailable,
    /// Git's probe refused the source: not a repository, or an untrusted owner.
    NotRepository,
    Busy,
    NotSubmitted,
    Pending(WorktreeWork),
    Unknown,
    Failed,
    Opened,
    Removed,
    EntryDeferred,
    EntryPending,
    EntryFailed,
    SourceChanged,
    /// This Client process stands in the removal target, which Windows keeps in use.
    ClientInCheckout,
    /// A page of the Workspace a removal closes asks before it is left.
    PageUnsaved,
}

/// What a running operation does.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeWork {
    /// None of its files were on disk.
    Creating,
    /// Some of its files are on disk already.
    Opening,
    /// A Workspace closes with them.
    Removing,
    /// No Workspace has them.
    Deleting,
}

/// Why a name or a base cannot be submitted.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeFieldError {
    Invalid,
    TooLong,
}

/// Why a folder adds no repository to the form.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeFolderRefusal {
    /// It is no path.
    Invalid,
    TooLong,
    /// Git finds no repository in it.
    Empty(String),
    /// The Server did not say what is there.
    Unread,
}

/// Where a branch starts when its create names no base, as far as this Client can tell.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) enum WorktreeDefaultBase {
    /// The settings have not arrived, or an earlier Server's say that repositories have settings of
    /// their own and not which.
    #[default]
    Unknown,
    /// No setting names a base, so the branch starts at `HEAD`.
    Head,
    /// `worktrees.base`; a repository without it starts at `HEAD`.
    Named(String),
    /// The repository's own: what its Server says, or its settings, without which a create there
    /// fails.
    Own(String),
}

/// The uncommitted files a removal would discard, as its warning names them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeDiscarded {
    Counted {
        changed: u32,
        untracked: u32,
    },
    /// More files than one read of the checkout holds.
    Many,
    /// Git refused the last removal for changes this decision could not count.
    Uncounted,
}

/// What the Server was asked to do when it refused.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct WorktreeAttempt<'a> {
    pub(crate) branch: Option<&'a str>,
    /// The repository it had come to, where the operation is about several.
    pub(crate) repository: Option<&'a str>,
    /// Some of its files were on disk already.
    pub(crate) opening: bool,
}

/// How far a running operation has come with the files of one worktree.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct WorktreeFiles<'a> {
    pub(crate) removing: bool,
    /// The repository whose files they are, where the operation is about several.
    pub(crate) repository: Option<&'a str>,
    pub(crate) count: WorktreeFileCount,
}

/// The current keyboard owner inside the Worktree surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeStage {
    Preparing,
    Form,
    Remove,
    ResumeRemove,
    AbandonRemove,
    Waiting,
    Result,
}

/// What the form's primary button does.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeSubmit {
    /// Makes the branch and its worktrees.
    Create,
    /// Opens what exists.
    Open,
    /// Adds the ticked repositories, or those of the typed folder.
    Add,
}

impl Locale {
    const fn pick(self, english: &'static str, chinese: &'static str) -> &'static str {
        match self {
            Self::EnUs => english,
            Self::ZhCn => chinese,
        }
    }
    /// Closing a running or settled operation never stops it, so its cancel button reads Close.
    pub(crate) fn worktree_cancel_label(self, stage: WorktreeStage) -> &'static str {
        match stage {
            WorktreeStage::Waiting | WorktreeStage::Result => self.pick("Close", "关闭"),
            _ => self.pick("Cancel", "取消"),
        }
    }
    /// The secondary button while the keys are in a field that opened inside the form: it takes only
    /// that field away.
    pub(crate) fn worktree_back_label(self) -> &'static str {
        self.pick("Back", "返回")
    }
    pub(crate) fn worktree_submit_label(self, submit: WorktreeSubmit) -> &'static str {
        match submit {
            WorktreeSubmit::Create => self.pick("Create", "创建"),
            WorktreeSubmit::Open => self.pick("Open", "打开"),
            WorktreeSubmit::Add => self.pick("Add", "添加"),
        }
    }
    /// Goes to the worktree that has the branch already.
    pub(crate) fn worktree_open_it(self) -> &'static str {
        self.pick("Open It", "打开它")
    }
    pub(crate) fn worktree_title(self, subject: &WorktreeSubject) -> Cow<'static, str> {
        match (self, subject) {
            (_, WorktreeSubject::New { place: None }) => self.pick("New Branch", "开新分支").into(),
            (Self::EnUs, WorktreeSubject::New { place: Some(place) }) => {
                format!("New Branch in {place}").into()
            }
            (Self::ZhCn, WorktreeSubject::New { place: Some(place) }) => {
                format!("在 {place} 开新分支").into()
            }
            (_, WorktreeSubject::Existing) => {
                self.pick("Open Existing Branch", "打开已有分支").into()
            }
            (Self::EnUs, WorktreeSubject::Added { workspace }) => {
                format!("Add a Repository to {workspace}").into()
            }
            (Self::ZhCn, WorktreeSubject::Added { workspace }) => {
                format!("给 {workspace} 加一个仓库").into()
            }
            (Self::EnUs, WorktreeSubject::Removed { worktrees: 0 | 1 }) => "Remove Worktree".into(),
            (Self::EnUs, WorktreeSubject::Removed { .. }) => "Remove Worktrees".into(),
            (Self::ZhCn, WorktreeSubject::Removed { .. }) => "移除 worktree".into(),
            (Self::EnUs, WorktreeSubject::Deleted { workspace }) => {
                format!("Delete the Files of “{workspace}”").into()
            }
            (Self::ZhCn, WorktreeSubject::Deleted { workspace }) => {
                format!("删除“{workspace}”的文件").into()
            }
        }
    }
    pub(crate) fn worktree_name_label(self) -> &'static str {
        self.pick("Name", "名字")
    }
    /// What the name is for, under a field with nothing else to say.
    pub(crate) fn worktree_name_help(self) -> &'static str {
        self.pick(
            "Names the branch, its folder and the Workspace.",
            "分支、文件夹和工作区都用这个名字。",
        )
    }
    /// The branch that a typed name with spaces in it makes.
    pub(crate) fn worktree_name_becomes(self, branch: &str) -> String {
        match self {
            Self::EnUs => format!("Becomes {branch}, as a branch name has no spaces."),
            Self::ZhCn => format!("会用 {branch}，因为分支名里不能有空格。"),
        }
    }
    pub(crate) fn worktree_repositories_label(self) -> &'static str {
        self.pick("Repositories", "仓库")
    }
    pub(crate) fn worktree_base_label(self) -> &'static str {
        self.pick("Base", "起点")
    }
    /// The heading over the folder the worktrees take.
    pub(crate) fn worktree_location_label(self) -> &'static str {
        self.pick("Location", "位置")
    }
    /// The field that asks where another repository is.
    pub(crate) fn worktree_folder_label(self) -> &'static str {
        self.pick("Folder of the repository", "仓库所在的文件夹")
    }
    pub(crate) fn worktree_another_repository(self) -> &'static str {
        self.pick("Another Repository…", "其他仓库…")
    }
    /// What a blank base takes.
    pub(crate) fn worktree_base_placeholder(self, base: &WorktreeDefaultBase) -> Cow<'static, str> {
        match (self, base) {
            (_, WorktreeDefaultBase::Head) => "HEAD".into(),
            (_, WorktreeDefaultBase::Own(base)) => base.clone().into(),
            (Self::EnUs, WorktreeDefaultBase::Named(base)) => format!("{base} or HEAD").into(),
            (Self::ZhCn, WorktreeDefaultBase::Named(base)) => format!("{base} 或 HEAD").into(),
            (_, WorktreeDefaultBase::Unknown) => {
                self.say("Default base or HEAD", "默认起点或 HEAD").into()
            }
        }
    }
    /// Where the branch starts in one of several repositories.
    pub(crate) fn worktree_from(self, base: &str) -> String {
        match self {
            Self::EnUs => format!("from {base}"),
            Self::ZhCn => format!("从 {base} 开始"),
        }
    }
    /// Stands in place of the base of a repository that has the branch.
    pub(crate) fn worktree_has_branch(self) -> &'static str {
        self.pick("has this branch", "已有这个分支")
    }
    /// Stands in place of the base of a repository that the Workspace has.
    pub(crate) fn worktree_already_here(self) -> &'static str {
        self.pick("already here", "已经在里面")
    }
    pub(crate) fn worktree_branch_exists(self) -> &'static str {
        self.pick(
            "This branch exists. It opens as it is.",
            "这个分支已经有了，会直接打开它。",
        )
    }
    /// The box under the typed bases: ticked, they become their repositories' own defaults. `listed`
    /// says that the form has several repositories, whichever of them have a base typed.
    pub(crate) fn worktree_keep_bases(self, listed: bool) -> &'static str {
        if listed {
            self.pick(
                "Set as defaults for these repositories",
                "设为这些仓库的默认值",
            )
        } else {
            self.pick("Set as default for this repository", "设为此仓库的默认值")
        }
    }
    /// A location rule that this repository cannot resolve; Settings is where it changes.
    pub(crate) fn worktree_location_unavailable(self) -> &'static str {
        self.pick(
            "This repository can't use the worktree location. Change it in Settings.",
            "这个仓库用不了当前的 worktree 位置。请在设置中修改。",
        )
    }
    pub(crate) fn worktree_field_error(
        self,
        error: WorktreeFieldError,
        base: bool,
    ) -> &'static str {
        match (error, base) {
            (WorktreeFieldError::Invalid, false) => {
                self.pick("Use a valid branch name.", "请使用有效的分支名称。")
            }
            (WorktreeFieldError::Invalid, true) => self.pick(
                "Use a valid branch, tag or commit.",
                "请使用有效的分支、标签或提交。",
            ),
            (WorktreeFieldError::TooLong, _) => {
                self.pick("Use at most 1024 bytes.", "最多使用 1024 个字节。")
            }
        }
    }
    pub(crate) fn worktree_folder_refusal(self, refusal: &WorktreeFolderRefusal) -> PathText {
        use super::FieldError;
        match (self, refusal) {
            (_, WorktreeFolderRefusal::Invalid) => self.field_error(FieldError::PathInvalid).into(),
            (_, WorktreeFolderRefusal::TooLong) => self.field_error(FieldError::PathTooLong).into(),
            (Self::EnUs, WorktreeFolderRefusal::Empty(path)) => {
                PathText::new("No Git repository in ", path, ".")
            }
            (Self::ZhCn, WorktreeFolderRefusal::Empty(path)) => {
                PathText::new("", path, " 里没有 Git 仓库。")
            }
            (_, WorktreeFolderRefusal::Unread) => self
                .say("Couldn't read this folder.", "没能读取这个文件夹。")
                .into(),
        }
    }
    /// Under the folder while the Server looks for repositories in it.
    pub(crate) fn worktree_folder_reading(self) -> &'static str {
        self.pick("Looking for repositories…", "正在查找仓库…")
    }
    pub(crate) fn worktree_notice(self, notice: WorktreeNotice) -> &'static str {
        use WorktreeNotice as N;
        match (self, notice) {
            (_, N::PresentationUnavailable) => self.presentation_notice(false),
            (_, N::Unknown) => self.outcome_unknown(),
            (Self::EnUs, N::EntryDeferred) => "The Workspace is ready. Select it in the sidebar.",
            (Self::ZhCn, N::EntryDeferred) => "工作区已就绪。请在边栏中选择它。",
            (Self::EnUs, N::Preparing) => "Reading repository…",
            (Self::ZhCn, N::Preparing) => "正在读取仓库…",
            (Self::EnUs, N::InvalidInput) => "Use a valid branch and base.",
            (Self::ZhCn, N::InvalidInput) => "请使用有效的分支和起点。",
            (Self::EnUs, N::InputLimit) => "Each field allows at most 1024 UTF-8 bytes.",
            (Self::ZhCn, N::InputLimit) => "每个字段最多允许 1024 个 UTF-8 字节。",
            (Self::EnUs, N::SourceUnavailable) => {
                "Couldn't find a folder to start from. Use a Workspace that has a folder or a Main terminal."
            }
            (Self::ZhCn, N::SourceUnavailable) => {
                "没能找到起始目录。请使用有目录或主终端的工作区。"
            }
            (Self::EnUs, N::ListingUnavailable) => "Couldn't read the repository.",
            (Self::ZhCn, N::ListingUnavailable) => "没能读取仓库。",
            (Self::EnUs, N::NotRepository) => {
                "This directory is not in a Git repository, or Git does not trust its owner. Run git status there to see which."
            }
            (Self::ZhCn, N::NotRepository) => {
                "这个目录不在 Git 仓库中，或 Git 不信任其所有者。请在该目录运行 git status 查看原因。"
            }
            (Self::EnUs, N::Busy) => "Wait for the current switch to finish.",
            (Self::ZhCn, N::Busy) => "请等待当前切换完成。",
            (Self::EnUs, N::NotSubmitted) => "Couldn't start the worktree action.",
            (Self::ZhCn, N::NotSubmitted) => "没能开始 worktree 操作。",
            (_, N::Pending(work)) => match work {
                WorktreeWork::Creating => self.pick("Creating worktree…", "正在创建 worktree…"),
                WorktreeWork::Opening => self.pick("Opening worktree…", "正在打开 worktree…"),
                WorktreeWork::Removing => self.pick("Removing worktree…", "正在移除 worktree…"),
                WorktreeWork::Deleting => self.pick("Deleting worktree…", "正在删除 worktree…"),
            },
            (Self::EnUs, N::Failed | N::SourceChanged) => "Couldn't finish the worktree action.",
            (Self::ZhCn, N::Failed | N::SourceChanged) => "没能完成 worktree 操作。",
            (Self::EnUs, N::Opened) => "Workspace opened.",
            (Self::ZhCn, N::Opened) => "工作区已打开。",
            (Self::EnUs, N::Removed) => "Worktree removed and Workspace closed. Branch kept.",
            (Self::ZhCn, N::Removed) => "Worktree 已移除，工作区已关闭，分支已保留。",
            (Self::EnUs, N::EntryPending) => "Workspace opened; connecting its terminal…",
            (Self::ZhCn, N::EntryPending) => "工作区已打开，正在连接终端…",
            (Self::EnUs, N::EntryFailed) => {
                "Couldn't open the terminal. Select the Workspace in the sidebar."
            }
            (Self::ZhCn, N::EntryFailed) => "没能打开终端。请在边栏中选择工作区。",
            // A dialog gives each sentence at most two lines, so the remedy takes two sentences.
            (Self::EnUs, N::ClientInCheckout) => {
                "Orchbee was started inside this worktree, so Windows keeps it in use. Quit Orchbee and leave the folder in that shell. Then remove the worktree from elsewhere."
            }
            (Self::ZhCn, N::ClientInCheckout) => {
                "Orchbee 是在这个 worktree 里启动的，Windows 会一直占用它。请退出 Orchbee，并在那个 shell 里离开该目录。然后从其他位置移除 worktree。"
            }
            (Self::EnUs, N::PageUnsaved) => {
                "Couldn't remove the worktree: a page in its Workspace asks before you leave it. Close the page in Desktop, then try again."
            }
            (Self::ZhCn, N::PageUnsaved) => {
                "没能移除 worktree：它的工作区里有网页要求离开前确认。请在桌面端关闭该网页，然后重试。"
            }
        }
    }
    /// Where a branch is checked out, which keeps it from being checked out again.
    pub(crate) fn worktree_open_in(self, branch: Option<&str>, path: &str) -> PathText {
        match (self, branch.map(sanitize_terminal_text)) {
            (Self::EnUs, Some(branch)) => PathText::new(format!("{branch} is open in "), path, "."),
            (Self::EnUs, None) => PathText::new("The branch is open in ", path, "."),
            (Self::ZhCn, Some(branch)) => PathText::new(format!("{branch} 已在 "), path, " 打开。"),
            (Self::ZhCn, None) => PathText::new("这个分支已在 ", path, " 打开。"),
        }
    }
    /// Why `attempt` was refused, where the Server gave a reason; a refusal by Git ends with the
    /// first line of its output that names an error.
    pub(crate) fn worktree_refused(
        self,
        failure: &WorktreeOperationFailure,
        attempt: WorktreeAttempt<'_>,
    ) -> Option<PathText> {
        use WorktreeOperationFailure as F;
        match (self, failure) {
            (_, F::BranchCheckedOut { path }) => {
                Some(self.worktree_open_in(attempt.branch, path.as_str()))
            }
            (Self::EnUs, F::FolderTaken { path }) => {
                Some(PathText::new("", path.as_str(), " is not empty."))
            }
            (Self::ZhCn, F::FolderTaken { path }) => {
                Some(PathText::new("", path.as_str(), " 里已经有别的东西。"))
            }
            (_, F::Git { diagnostics, .. }) => {
                let failed = self.worktree_attempt_failed(attempt);
                let output = String::from_utf8_lossy(diagnostics);
                let reason = output.lines().find_map(|line| {
                    (line.strip_prefix("error: ")).or_else(|| line.strip_prefix("fatal: "))
                });
                let said = match (self, reason) {
                    (_, None) => failed,
                    (Self::EnUs, Some(reason)) => {
                        format!(
                            "{failed} Git: {}",
                            sanitize_terminal_text(reason.trim_end())
                        )
                    }
                    (Self::ZhCn, Some(reason)) => {
                        format!("{failed}Git：{}", sanitize_terminal_text(reason.trim_end()))
                    }
                };
                Some(said.into())
            }
            _ => None,
        }
    }
    fn worktree_attempt_failed(self, attempt: WorktreeAttempt<'_>) -> String {
        let repository = attempt.repository.map(sanitize_terminal_text);
        match (self, attempt.opening, repository) {
            (Self::EnUs, _, Some(name)) => format!("Couldn't create the worktree of {name}."),
            (Self::ZhCn, _, Some(name)) => format!("没能创建 {name} 的 worktree。"),
            (Self::EnUs, true, None) => "Couldn't open the worktree.".to_owned(),
            (Self::ZhCn, true, None) => "没能打开 worktree。".to_owned(),
            (Self::EnUs, false, None) => "Couldn't create the worktree.".to_owned(),
            (Self::ZhCn, false, None) => "没能创建 worktree。".to_owned(),
        }
    }
    /// How far a running operation has come with a worktree's files; 100% only once none is left.
    pub(crate) fn worktree_files(self, files: &WorktreeFiles<'_>) -> String {
        let percent = u64::from(files.count.done) * 100 / u64::from(files.count.total.max(1));
        let repository = files.repository.map(sanitize_terminal_text);
        match (self, files.removing, repository) {
            (Self::EnUs, false, None) => format!("Checking out files… {percent}%"),
            (Self::ZhCn, false, None) => format!("正在检出文件… {percent}%"),
            (Self::EnUs, true, None) => format!("Deleting files… {percent}%"),
            (Self::ZhCn, true, None) => format!("正在删除文件… {percent}%"),
            (Self::EnUs, false, Some(name)) => format!("{name}: checking out files… {percent}%"),
            (Self::ZhCn, false, Some(name)) => format!("{name}：正在检出文件… {percent}%"),
            (Self::EnUs, true, Some(name)) => format!("{name}: deleting files… {percent}%"),
            (Self::ZhCn, true, Some(name)) => format!("{name}：正在删除文件… {percent}%"),
        }
    }
}
