//! What stands in the way of a create, an open or a removal by folder, and the command that leads on.

use super::{WorktreeSubject, git_diagnostics};
use crate::{
    cli_text::{CliText, escape::escape, orchbee_here},
    localization::Locale,
    native_path,
};
use orchbee_workbench_protocol::WorkbenchWorkspaceId;
use serde_json::Value;

/// Whether Git said that the source is in no repository. The Worker has it speak English.
fn outside_git(reason: &Value) -> bool {
    reason["stage"] == "probe"
        && git_diagnostics(reason).is_some_and(|said| said.contains("not a git repository"))
}

impl CliText {
    /// The lines after the fields of a failure that `subject` explains; empty for every other one.
    pub(super) fn worktree_refused(
        self,
        status: &Value,
        subject: Option<&WorktreeSubject>,
    ) -> String {
        let (reason, progress) = (&status["reason"], &status["progress"]);
        let path = || native_path::display(reason["path"].as_str().unwrap_or_default());
        match reason["kind"].as_str() {
            Some("branch-checked-out") => {
                let path = path();
                let branch = match subject {
                    Some(
                        WorktreeSubject::Create(branch)
                        | WorktreeSubject::Join(branch)
                        | WorktreeSubject::Open(branch),
                    ) => Some(escape(branch.as_str())),
                    Some(WorktreeSubject::Folder(_)) | None => None,
                };
                let said = match (self.locale, branch) {
                    (Locale::EnUs, Some(branch)) => {
                        format!("{branch} is open in {path}. To open it there:")
                    }
                    (Locale::EnUs, None) => {
                        format!("The branch is open in {path}. To open it there:")
                    }
                    (Locale::ZhCn, Some(branch)) => {
                        format!("{branch} 已在 {path} 打开。要在那里打开它：")
                    }
                    (Locale::ZhCn, None) => format!("该分支已在 {path} 打开。要在那里打开它："),
                };
                // An open looks only in its source's repository, and a person may paste this
                // line anywhere.
                let orchbee = orchbee_here();
                format!("{said}\n{orchbee} worktree open --cwd \"{path}\" --path \"{path}\"\n")
            }
            Some("folder-taken") => {
                let path = path();
                let elsewhere = matches!(subject, Some(WorktreeSubject::Create(_)));
                match (self.locale, elsewhere) {
                    (Locale::EnUs, true) => format!(
                        "{path} is not empty. Move away what is in it, or name another folder with --path.\n"
                    ),
                    (Locale::EnUs, false) => {
                        format!("{path} is not empty. Move away what is in it, then try again.\n")
                    }
                    (Locale::ZhCn, true) => {
                        format!("{path} 里已经有别的东西。请移走它，或用 --path 指定别的文件夹。\n")
                    }
                    (Locale::ZhCn, false) => {
                        format!("{path} 里已经有别的东西。请移走它，然后重试。\n")
                    }
                }
            }
            // Without `--repository` the folder itself has to be in the repository.
            Some("git")
                if matches!(subject, Some(WorktreeSubject::Create(_))) && outside_git(reason) =>
            {
                match self.locale {
                    Locale::EnUs => {
                        "This folder is in no Git repository. To start the branch in those it holds, name each with --repository; 'repository list' shows them.\n"
                    }
                    Locale::ZhCn => {
                        "这个文件夹不在任何 Git 仓库里。要在它里面的仓库中开分支，请用 --repository 逐个写上仓库；'repository list' 会列出它们。\n"
                    }
                }
                .to_owned()
            }
            // A Workspace is there only for its own removal, whose checkout Git does not know.
            Some("git")
                if reason["error"] == "checkout-not-found"
                    && progress["workspace"]["workspaceId"].is_null() =>
            {
                match subject {
                    Some(WorktreeSubject::Open(branch)) => self.no_checkout_of(branch.as_str()),
                    Some(WorktreeSubject::Folder(_)) => match self.locale {
                        Locale::EnUs => {
                            "Git knows no worktree at this path, so nothing was deleted.\n"
                        }
                        Locale::ZhCn => "Git 不认得这个路径上有 worktree，因此没有删除任何内容。\n",
                    }
                    .to_owned(),
                    _ => String::new(),
                }
            }
            Some("checkout-in-use") => match subject {
                Some(WorktreeSubject::Folder(Some(workspace))) => self.folder_has(workspace),
                _ => String::new(),
            },
            _ => String::new(),
        }
    }

    /// A removal by folder leaves every Workspace alone, so the one that has it is named instead.
    fn folder_has(self, workspace: &WorkbenchWorkspaceId) -> String {
        let workspace = crate::invocation::handles::workspace(workspace.as_str());
        let said = match self.locale {
            Locale::EnUs => "A Workspace has this folder. To remove it with its worktrees:",
            Locale::ZhCn => "有一个工作区正在使用这个文件夹。要把它和它的 worktree 一起移除：",
        };
        let orchbee = orchbee_here();
        format!("{said}\n{orchbee} worktree remove --workspace {workspace} --confirm\n")
    }

    /// `open` takes only what is checked out somewhere; `create` takes any branch. The source the
    /// command had is not known here, and without it a whole line to paste could make the branch in
    /// another repository.
    fn no_checkout_of(self, branch: &str) -> String {
        let branch = escape(branch);
        match self.locale {
            Locale::EnUs => format!(
                "No checkout has the branch {branch}. 'worktree create --branch' in place of 'worktree open --branch' opens it in a new worktree, as a new branch where there is none of that name.\n"
            ),
            Locale::ZhCn => format!(
                "没有检出目录使用分支 {branch}。把 'worktree open --branch' 换成 'worktree create --branch'，就会在新的 worktree 中打开它；没有这个名字的分支时会新建。\n"
            ),
        }
    }
}
