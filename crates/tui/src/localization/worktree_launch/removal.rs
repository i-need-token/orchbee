//! Localized consequences, canonical failures and retained recovery facts of a removal, and of the
//! deletion of what a closed Workspace left.
use super::{Locale, WorktreeDiscarded, WorktreeNotice, WorktreeStage};
use crate::terminal_text::{PathText, display_width, truncate_display};
use orchbee_workbench_protocol::{
    WorktreeBranchOutcome, WorktreeGitError, WorktreeOperationFailure, WorktreeShellRestoration,
    WorktreeWorkspaceDisposition,
};
use std::borrow::Cow;

impl Locale {
    pub(crate) fn worktree_remove_title(self, worktrees: usize) -> String {
        match (self, worktrees) {
            (Self::EnUs, 0 | 1) => "Remove Worktree?".to_owned(),
            (Self::EnUs, worktrees) => format!("Remove {worktrees} Worktrees?"),
            (Self::ZhCn, 0 | 1) => "移除 worktree？".to_owned(),
            (Self::ZhCn, worktrees) => format!("移除 {worktrees} 个 worktree？"),
        }
    }
    /// The question before the files that a closed Workspace left are deleted, in `cells`: of a long
    /// name its end gives way, and not that of the question.
    pub(crate) fn worktree_delete_title(
        self,
        workspace: &str,
        cells: usize,
        ellipsis: &str,
    ) -> String {
        let (before, after) = match self {
            Self::EnUs => ("Delete the Files of “", "”?"),
            Self::ZhCn => ("删除“", "”的文件？"),
        };
        let room = cells.saturating_sub(display_width(before) + display_width(after));
        format!(
            "{before}{}{after}",
            truncate_display(workspace, room, ellipsis)
        )
    }
    /// What such a deletion takes, as [`Self::worktree_remove_scope`] says it of a removal.
    pub(crate) fn worktree_delete_scope(self, together: bool) -> &'static str {
        if together {
            self.pick("Deletes these worktrees.", "将删除这些 worktree。")
        } else {
            self.pick("Deletes the checkout.", "将删除检出目录。")
        }
    }
    /// Its primary, also once Git refused the worktree's changes.
    pub(crate) fn worktree_delete_submit(self, again: bool) -> &'static str {
        if again {
            self.pick("Delete Anyway", "仍然删除")
        } else {
            self.pick("Delete", "删除")
        }
    }
    /// What ends and what is deleted, with counts. `together` says that the worktrees are listed
    /// below.
    pub(crate) fn worktree_remove_scope(self, terminals: usize, together: bool) -> String {
        if together {
            return match (self, terminals) {
                (Self::EnUs, 0) => "Closes its Workspace and deletes these worktrees.".to_owned(),
                (Self::EnUs, 1) => {
                    "Ends 1 terminal, closes its Workspace and deletes these worktrees.".to_owned()
                }
                (Self::EnUs, terminals) => format!(
                    "Ends {terminals} terminals, closes its Workspace and deletes these worktrees."
                ),
                (Self::ZhCn, 0) => "将关闭其工作区，并删除这些 worktree。".to_owned(),
                (Self::ZhCn, terminals) => {
                    format!("将结束 {terminals} 个终端，关闭其工作区，并删除这些 worktree。")
                }
            };
        }
        match (self, terminals) {
            (Self::EnUs, 0) => "Closes its Workspace and deletes the checkout.".to_owned(),
            (Self::ZhCn, 0) => "将关闭其工作区，并删除检出目录。".to_owned(),
            (Self::EnUs, 1) => {
                "Ends 1 terminal, closes its Workspace and deletes the checkout.".to_owned()
            }
            (Self::EnUs, terminals) => format!(
                "Ends {terminals} terminals, closes its Workspace and deletes the checkout."
            ),
            (Self::ZhCn, terminals) => {
                format!("将结束 {terminals} 个终端，关闭其工作区，并删除检出目录。")
            }
        }
    }
    /// What is kept, said before the branch name, so a dialog that cuts a long name keeps it.
    pub(crate) fn worktree_remove_branch(self, branch: Option<&str>) -> String {
        let branch = branch.map(|branch| branch.strip_prefix("refs/heads/").unwrap_or(branch));
        match (self, branch) {
            (Self::EnUs, Some(branch)) => format!("Keeps branch {branch}."),
            (Self::ZhCn, Some(branch)) => format!("保留分支 {branch}。"),
            (Self::EnUs, None) => "Keeps existing branches.".to_owned(),
            (Self::ZhCn, None) => "保留已有分支。".to_owned(),
        }
    }
    /// The status row while Git is asked what the removal would discard.
    pub(crate) fn worktree_remove_reading(self, together: bool) -> &'static str {
        if together {
            self.pick(
                "Checking the worktrees and their branches…",
                "正在检查这些 worktree 和分支…",
            )
        } else {
            self.pick(
                "Checking the checkout and its branch…",
                "正在检查检出目录和分支…",
            )
        }
    }
    /// The same warning under the name of one of several worktrees.
    pub(crate) fn worktree_part_uncommitted(self, discarded: WorktreeDiscarded) -> String {
        use WorktreeDiscarded as D;
        let changed = |count: u32| match count {
            1 => "1 changed file".to_owned(),
            count => format!("{count} changed files"),
        };
        let untracked = |count: u32| match count {
            1 => "1 untracked file".to_owned(),
            count => format!("{count} untracked files"),
        };
        match (self, discarded) {
            (
                Self::EnUs,
                D::Counted {
                    changed: count,
                    untracked: 0,
                },
            ) => {
                format!("{} will be lost.", changed(count))
            }
            (
                Self::EnUs,
                D::Counted {
                    changed: 0,
                    untracked: count,
                },
            ) => {
                format!("{} will be lost.", untracked(count))
            }
            (
                Self::EnUs,
                D::Counted {
                    changed: one,
                    untracked: other,
                },
            ) => {
                format!("{} and {} will be lost.", changed(one), untracked(other))
            }
            (
                Self::ZhCn,
                D::Counted {
                    changed,
                    untracked: 0,
                },
            ) => {
                format!("有 {changed} 个已修改文件，移除后无法恢复。")
            }
            (
                Self::ZhCn,
                D::Counted {
                    changed: 0,
                    untracked,
                },
            ) => {
                format!("有 {untracked} 个未跟踪文件，移除后无法恢复。")
            }
            (Self::ZhCn, D::Counted { changed, untracked }) => {
                format!("有 {changed} 个已修改文件、{untracked} 个未跟踪文件，移除后无法恢复。")
            }
            (_, D::Many) => self.say(
                "Many uncommitted files will be lost.",
                "有大量未提交的文件，移除后无法恢复。",
            ),
            (_, D::Uncounted) => self.say(
                "Uncommitted changes will be lost.",
                "有未提交的改动，移除后无法恢复。",
            ),
        }
    }
    /// The warning that names the uncommitted files the removal deletes for good.
    pub(crate) fn worktree_remove_uncommitted(self, discarded: WorktreeDiscarded) -> String {
        use WorktreeDiscarded as D;
        let files = |count: u32, one: &str, other: &str| {
            if count == 1 {
                format!("1 {one}")
            } else {
                format!("{count} {other}")
            }
        };
        let changed = |count| files(count, "changed file", "changed files");
        let untracked = |count| files(count, "untracked file", "untracked files");
        match (self, discarded) {
            (
                Self::EnUs,
                D::Counted {
                    changed: count,
                    untracked: 0,
                },
            ) => {
                format!("The checkout has {}, which will be lost.", changed(count))
            }
            (
                Self::EnUs,
                D::Counted {
                    changed: 0,
                    untracked: count,
                },
            ) => {
                format!("The checkout has {}, which will be lost.", untracked(count))
            }
            (
                Self::EnUs,
                D::Counted {
                    changed: one,
                    untracked: other,
                },
            ) => format!(
                "The checkout has {} and {}, which will be lost.",
                changed(one),
                untracked(other)
            ),
            (
                Self::ZhCn,
                D::Counted {
                    changed,
                    untracked: 0,
                },
            ) => {
                format!("检出目录有 {changed} 个已修改文件，移除后无法恢复。")
            }
            (
                Self::ZhCn,
                D::Counted {
                    changed: 0,
                    untracked,
                },
            ) => {
                format!("检出目录有 {untracked} 个未跟踪文件，移除后无法恢复。")
            }
            (Self::ZhCn, D::Counted { changed, untracked }) => {
                format!(
                    "检出目录有 {changed} 个已修改文件、{untracked} 个未跟踪文件，移除后无法恢复。"
                )
            }
            (_, D::Many) => self.say(
                "The checkout has many uncommitted files, which will be lost.",
                "检出目录有大量未提交的文件，移除后无法恢复。",
            ),
            (_, D::Uncounted) => self.say(
                "The checkout has uncommitted changes, which will be lost.",
                "检出目录有未提交的改动，移除后无法恢复。",
            ),
        }
    }
    /// The box that also deletes the checkout's branch.
    pub(crate) fn worktree_remove_delete_branch(self, branch: &str) -> String {
        match self {
            Self::EnUs => format!("Also delete branch {branch}"),
            Self::ZhCn => format!("同时删除分支 {branch}"),
        }
    }
    /// What deleting the branch would lose, under its box: whether `target` holds its work, and
    /// how many of its commits nothing else reaches, when Git could count them.
    pub(crate) fn worktree_remove_branch_state(
        self,
        merged: bool,
        target: Option<&str>,
        unique: Option<u32>,
    ) -> String {
        match (self, merged, target, unique) {
            (Self::EnUs, true, Some(target), _) => format!("Merged into {target}."),
            (Self::ZhCn, true, Some(target), _) => format!("已合入 {target}。"),
            (_, true, None, _) => self.say("Merged.", "已合入。"),
            (Self::EnUs, false, Some(target), Some(1)) => {
                format!("1 commit isn't in {target} and will be lost if the branch is deleted.")
            }
            (Self::EnUs, false, None, Some(1)) => {
                "1 commit is only on this branch and will be lost if it is deleted.".to_owned()
            }
            (Self::EnUs, false, Some(target), Some(0)) => format!(
                "Not merged into {target}, but its commits are also on other branches or tags."
            ),
            (Self::EnUs, false, Some(target), Some(count)) => format!(
                "{count} commits aren't in {target} and will be lost if the branch is deleted."
            ),
            (Self::ZhCn, false, Some(target), Some(0)) => {
                format!("未合入 {target}，但其他分支或标签上也有它的提交。")
            }
            (Self::ZhCn, false, Some(target), Some(count)) => {
                format!("有 {count} 个提交未合入 {target}，删除分支后无法恢复。")
            }
            (_, false, None, Some(0)) => self.say(
                "Its commits are also on other branches or tags.",
                "其他分支或标签上也有它的提交。",
            ),
            (Self::EnUs, false, None, Some(count)) => {
                format!(
                    "{count} commits are only on this branch and will be lost if it is deleted."
                )
            }
            (Self::ZhCn, false, None, Some(count)) => {
                format!("有 {count} 个提交只在这个分支上，删除分支后无法恢复。")
            }
            (Self::EnUs, false, Some(target), None) => {
                format!("Not merged into {target}. Its commits may be lost if it is deleted.")
            }
            (Self::ZhCn, false, Some(target), None) => {
                format!("未合入 {target}，删除分支后其中的提交可能无法恢复。")
            }
            (_, false, None, None) => self.say(
                "Its commits may be lost if it is deleted.",
                "删除分支后其中的提交可能无法恢复。",
            ),
        }
    }
    /// The primary of a decision asked again after Git refused the checkout's changes.
    pub(crate) fn worktree_remove_anyway(self) -> &'static str {
        match self {
            Self::EnUs => "Remove Anyway",
            Self::ZhCn => "仍然移除",
        }
    }
    /// A finished removal of one worktree or `several`, with what became of a branch it was asked to
    /// delete. `closed` says that a Workspace closed with them.
    pub(crate) fn worktree_removed(
        self,
        closed: bool,
        several: bool,
        branch: Option<(&str, &WorktreeBranchOutcome)>,
    ) -> String {
        use WorktreeBranchOutcome as B;
        let removed = match (self, closed, several) {
            (Self::EnUs, true, false) => "Worktree removed and Workspace closed",
            (Self::EnUs, true, true) => "Worktrees removed and Workspace closed",
            (Self::EnUs, false, false) => "Worktree deleted",
            (Self::EnUs, false, true) => "Worktrees deleted",
            (Self::ZhCn, true, _) => "Worktree 已移除，工作区已关闭",
            (Self::ZhCn, false, _) => "Worktree 已删除",
        };
        match (self, branch) {
            (_, None) if closed && !several => {
                self.worktree_notice(WorktreeNotice::Removed).to_owned()
            }
            (Self::EnUs, None) if several => format!("{removed}. Branches kept."),
            (Self::EnUs, None) => format!("{removed}. Branch kept."),
            (Self::ZhCn, None) => format!("{removed}，分支已保留。"),
            (Self::EnUs, Some((branch, B::Deleted {}))) => match (closed, several) {
                (true, true) => {
                    "Worktrees removed, Workspace closed and branches deleted.".to_owned()
                }
                (true, false) => {
                    format!("Worktree removed, Workspace closed and branch {branch} deleted.")
                }
                (false, true) => "Worktrees and branches deleted.".to_owned(),
                (false, false) => format!("Worktree and branch {branch} deleted."),
            },
            (Self::ZhCn, Some((branch, B::Deleted {}))) => match (closed, several) {
                (true, true) => format!("{removed}，分支已删除。"),
                (true, false) => format!("{removed}，分支 {branch} 已删除。"),
                (false, true) => "Worktree 和分支已删除。".to_owned(),
                (false, false) => format!("Worktree 和分支 {branch} 已删除。"),
            },
            (Self::EnUs, Some((branch, B::Moved {}))) => {
                format!("{removed}. Branch {branch} changed after you confirmed, so it was kept.")
            }
            (Self::ZhCn, Some((branch, B::Moved {}))) => {
                format!("{removed}。分支 {branch} 在你确认后有了变化，因此已保留。")
            }
            (Self::EnUs, Some((branch, B::Failed { .. }))) => {
                format!("{removed}, but Git couldn't delete branch {branch}.")
            }
            (Self::ZhCn, Some((branch, B::Failed { .. }))) => {
                format!("{removed}，但 Git 没能删除分支 {branch}。")
            }
            (Self::EnUs, Some((branch, B::Unknown {}))) => {
                format!("{removed}. Not sure branch {branch} was deleted; check it.")
            }
            (Self::ZhCn, Some((branch, B::Unknown {}))) => {
                format!("{removed}，但不确定分支 {branch} 是否已删除，请检查一下。")
            }
        }
    }
    /// The same of one that left the folder of the worktrees, as something else is in it.
    pub(crate) fn worktree_folder_kept(self, closed: bool, path: &str) -> PathText {
        let before = match (self, closed) {
            (Self::EnUs, true) => "Worktrees removed. ",
            (Self::EnUs, false) => "Worktrees deleted. ",
            (Self::ZhCn, true) => "Worktree 已移除。",
            (Self::ZhCn, false) => "Worktree 已删除。",
        };
        let after = self.pick(
            " holds something else, so it was kept.",
            " 里还有别的东西，因此保留了它。",
        );
        PathText::new(before, path, after)
    }
    /// The primary of a removal decision; a retained failure first offers its resume step.
    pub(crate) fn worktree_remove_submit(self, stage: WorktreeStage) -> &'static str {
        match (self, stage) {
            (Self::EnUs, WorktreeStage::Remove | WorktreeStage::ResumeRemove) => "Remove",
            (Self::ZhCn, WorktreeStage::Remove | WorktreeStage::ResumeRemove) => "移除",
            (Self::EnUs, WorktreeStage::AbandonRemove) => "Stop Tracking",
            (Self::ZhCn, WorktreeStage::AbandonRemove) => "停止跟踪",
            // Worded as the menu's removal row.
            (Self::EnUs, _) => "Close and Remove Worktree…",
            (Self::ZhCn, _) => "关闭并移除 worktree…",
        }
    }
    /// What keeps a checkout from being deleted: a file in it, or the folder itself, which is all
    /// the system says about a terminal or an editor that stands there.
    fn worktree_in_use(self, file: bool, program: Option<&str>) -> Cow<'static, str> {
        match (self, file, program) {
            (Self::EnUs, true, Some(program)) => {
                format!("{program} is using a file in this worktree. Close it, then try again.").into()
            }
            (Self::ZhCn, true, Some(program)) => {
                format!("{program} 正在使用这个 worktree 中的文件。请先关闭它，然后重试。").into()
            }
            (Self::EnUs, true, None) => {
                "A program is using a file in this worktree. Close it, then try again.".into()
            }
            (Self::ZhCn, true, None) => {
                "有程序正在使用这个 worktree 中的文件。请先关闭它，然后重试。".into()
            }
            (Self::EnUs, false, Some(program)) => {
                format!("{program} is using this worktree's folder. Close it, then try again.").into()
            }
            (Self::ZhCn, false, Some(program)) => {
                format!("{program} 正在使用这个 worktree 的目录。请先关闭它，然后重试。").into()
            }
            (Self::EnUs, false, None) => {
                "This worktree's folder is in use, for example by a terminal or an editor opened in it. Close it, then try again.".into()
            }
            (Self::ZhCn, false, None) => {
                "这个 worktree 的目录正在使用中，例如有终端或编辑器在其中打开。请先关闭它，然后重试。".into()
            }
        }
    }
    /// Why a removal failed. `closes` says that a Workspace was to close with the worktrees.
    pub(crate) fn worktree_remove_failure(
        self,
        reason: &WorktreeOperationFailure,
        closes: bool,
    ) -> Cow<'static, str> {
        use WorktreeOperationFailure as F;
        let text = match (self, reason) {
            (_, F::FileInUse { path, program }) => {
                return self.worktree_in_use(path.is_some(), program.as_deref());
            }
            (_, F::LaunchRequestTooLarge {}) => self.launch_request_too_large(),
            (
                Self::EnUs,
                F::Git {
                    error: WorktreeGitError::Dirty,
                    ..
                },
            ) => "Checkout has changes or untracked files. Commit, stash or clean them.",
            (
                Self::ZhCn,
                F::Git {
                    error: WorktreeGitError::Dirty,
                    ..
                },
            ) => "检出目录含修改或未跟踪文件。请先提交、贮藏或清理。",
            (
                Self::EnUs,
                F::Git {
                    error: WorktreeGitError::MainCheckout,
                    ..
                },
            ) => "The main checkout is protected and cannot be removed.",
            (
                Self::ZhCn,
                F::Git {
                    error: WorktreeGitError::MainCheckout,
                    ..
                },
            ) => "主检出受保护，无法移除。",
            (Self::EnUs, F::CheckoutInUse { .. }) => {
                "Another Workspace uses this checkout. Close that Workspace first."
            }
            (Self::ZhCn, F::CheckoutInUse { .. }) => {
                "其他工作区仍在使用此检出目录。请先关闭对应工作区。"
            }
            (Self::EnUs, F::CloseIncomplete { .. }) => {
                "Couldn't close every terminal. Check its terminals, pinned Tabs and Tab groups."
            }
            (Self::ZhCn, F::CloseIncomplete { .. }) => {
                "没能关闭所有终端。请检查其中的终端、固定标签页和标签页组。"
            }
            (Self::EnUs, F::SourceChanged { .. }) => {
                "The checkout or Workspace changed. Check it before you continue."
            }
            (Self::ZhCn, F::SourceChanged { .. }) => "检出目录或工作区已变化。请检查后再继续。",
            (_, F::PhysicalUnknown { .. } | F::TransportUnknown { .. }) => self.outcome_unknown(),
            (
                Self::EnUs,
                F::WorkerUnavailable { .. } | F::WorkerBusy { .. } | F::WorkerCapacity { .. },
            ) => "Orchbee is unavailable or busy. Try again later.",
            (
                Self::ZhCn,
                F::WorkerUnavailable { .. } | F::WorkerBusy { .. } | F::WorkerCapacity { .. },
            ) => "Orchbee 不可用或正忙。请稍后再试。",
            (Self::EnUs, F::Unsupported { .. }) => {
                "Orchbee on this machine doesn't support removing worktrees."
            }
            (Self::ZhCn, F::Unsupported { .. }) => "这台机器上的 Orchbee 不支持移除 worktree。",
            (Self::EnUs, F::SessionStopping { .. }) => {
                "The Session is stopping. Continue after it restarts."
            }
            (Self::ZhCn, F::SessionStopping { .. }) => "会话正在停止。请在它重新启动后继续。",
            (
                _,
                F::Git {
                    error: WorktreeGitError::CheckoutNotFound,
                    ..
                },
            ) if !closes => self.pick(
                "Git doesn't recognize this folder as a worktree, so it was kept.",
                "Git 不认得这个目录是 worktree，因此保留了它。",
            ),
            (
                Self::EnUs,
                F::Git {
                    error: WorktreeGitError::CheckoutNotFound,
                    ..
                },
            ) => {
                "Git doesn't recognize this folder as a worktree, so it was kept. You can still close the Workspace."
            }
            (
                Self::ZhCn,
                F::Git {
                    error: WorktreeGitError::CheckoutNotFound,
                    ..
                },
            ) => "Git 不认得这个目录是 worktree，因此保留了它。你仍然可以关闭工作区。",
            (
                Self::EnUs,
                F::Git {
                    error: WorktreeGitError::Io,
                    ..
                },
            ) => "The checkout directory is in use or cannot be deleted. Close programs using it.",
            (
                Self::ZhCn,
                F::Git {
                    error: WorktreeGitError::Io,
                    ..
                },
            ) => "检出目录正被占用或无法删除。请关闭占用它的程序。",
            (
                Self::EnUs,
                F::Git {
                    error: WorktreeGitError::GitFailed,
                    ..
                },
            ) => {
                "Git could not remove the checkout. If a program is using its directory, close it."
            }
            (
                Self::ZhCn,
                F::Git {
                    error: WorktreeGitError::GitFailed,
                    ..
                },
            ) => "Git 未能移除检出目录。如有程序正在使用该目录，请先关闭。",
            (
                _,
                F::Git { .. }
                | F::BranchCheckedOut { .. }
                | F::FolderTaken { .. }
                | F::AssociationFailed { .. }
                | F::Internal { .. },
            ) => {
                if closes {
                    self.pick("Couldn't remove the worktree.", "没能移除 worktree。")
                } else {
                    self.pick("Couldn't delete the worktree.", "没能删除 worktree。")
                }
            }
        };
        text.into()
    }
    /// The button and confirmation for forgetting a retained removal in this Client only.
    pub(crate) fn worktree_remove_abandon_label(self) -> &'static str {
        match self {
            Self::EnUs => "Stop Tracking…",
            Self::ZhCn => "停止跟踪…",
        }
    }
    pub(crate) fn worktree_remove_abandon_title(self) -> &'static str {
        match self {
            Self::EnUs => "Stop Tracking Removal?",
            Self::ZhCn => "停止跟踪移除？",
        }
    }
    pub(crate) fn worktree_remove_abandon_notice(self) -> &'static str {
        match self {
            Self::EnUs => "The removal continues; only this window stops tracking it.",
            Self::ZhCn => "移除会继续进行，只是此窗口不再跟踪。",
        }
    }
    /// A failed removal can still hold its Workspace closing, whether it can resume or not.
    pub(crate) fn worktree_remove_held_close(self) -> &'static str {
        match self {
            Self::EnUs => "The Workspace is still closing. Close it from its menu in the sidebar.",
            Self::ZhCn => "工作区仍在关闭中。请在边栏中通过它的菜单关闭。",
        }
    }
    pub(crate) fn worktree_remove_workspace_state(
        self,
        state: &WorktreeWorkspaceDisposition,
    ) -> &'static str {
        match (self, state) {
            (Self::EnUs, WorktreeWorkspaceDisposition::Open { .. }) => "Workspace is retained.",
            (Self::ZhCn, WorktreeWorkspaceDisposition::Open { .. }) => "工作区已保留。",
            (Self::EnUs, WorktreeWorkspaceDisposition::Closing { .. }) => {
                "Workspace closure is held until removal settles."
            }
            (Self::ZhCn, WorktreeWorkspaceDisposition::Closing { .. }) => {
                "工作区关闭正在等待移除结果。"
            }
            (Self::EnUs, WorktreeWorkspaceDisposition::Closed { .. }) => "Workspace is closed.",
            (Self::ZhCn, WorktreeWorkspaceDisposition::Closed { .. }) => "工作区已关闭。",
            (Self::EnUs, WorktreeWorkspaceDisposition::Unassociated { .. }) => {
                "Workspace state has not been observed."
            }
            (Self::ZhCn, WorktreeWorkspaceDisposition::Unassociated { .. }) => {
                "尚未观测到工作区状态。"
            }
        }
    }
    /// How restarting the checkout's shells went: said only when some did not start; counts stay
    /// out of the copy.
    pub(crate) fn worktree_remove_restoration(
        self,
        receipt: &WorktreeShellRestoration,
    ) -> Option<String> {
        let mut text = if receipt.unknown > 0 {
            self.outcome_unknown().to_owned()
        } else if receipt.failed > 0 || receipt.started < receipt.total {
            self.say("Couldn't restart every shell.", "没能重新启动所有 Shell。")
        } else {
            return None;
        };
        if matches!(
            receipt.failure,
            Some(WorktreeOperationFailure::LaunchRequestTooLarge {})
        ) {
            text.push(' ');
            text.push_str(self.launch_request_too_large());
        }
        Some(text)
    }
}
