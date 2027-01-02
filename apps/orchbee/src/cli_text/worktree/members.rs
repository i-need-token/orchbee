//! What became of each of several worktrees that one operation made or removed.

use super::git_diagnostics;
use crate::{
    cli_text::{CliText, escape::escape},
    localization::Locale,
    native_path,
};
use serde_json::Value;

impl CliText {
    /// One line for each of the `members` of `status`, with its branch's deletion where one was
    /// asked for, then what was kept; empty for an operation on one worktree.
    pub(super) fn worktree_members(self, status: &Value, kept: &Value) -> String {
        let mut text = String::new();
        for member in status["members"].as_array().into_iter().flatten() {
            let path = member["path"].as_str().unwrap_or_default();
            text.push_str(&format!("Worktree: {}\n", native_path::display(path)));
            if let Some(deletion) = member["branch"]["kind"].as_str() {
                text.push_str(&match self.locale {
                    Locale::EnUs => format!("  Branch deletion: {}\n", escape(deletion)),
                    Locale::ZhCn => format!("  分支删除: {}\n", escape(deletion)),
                });
            }
            if let Some(said) = git_diagnostics(&member["branch"]) {
                text.push_str(&format!("  {said}\n"));
            }
        }
        for branch in kept.as_array().into_iter().flatten() {
            text.push_str(&self.branch_kept(branch));
        }
        if status["folderKept"] == true {
            let folder = native_path::display(status["path"].as_str().unwrap_or_default());
            text.push_str(&match self.locale {
                Locale::EnUs => format!("{folder} holds something else, so it was kept.\n"),
                Locale::ZhCn => format!("{folder} 里还有别的东西，因此保留了它。\n"),
            });
        }
        text
    }

    /// Why the branch of one of them stays although all were to go.
    fn branch_kept(self, kept: &Value) -> String {
        let path = native_path::display(kept["path"].as_str().unwrap_or_default());
        match (self.locale, kept["branch"].as_str().map(escape)) {
            (Locale::EnUs, Some(branch)) => format!(
                "{path}: branch {branch} stays. It is the base or default branch, or another checkout has it.\n"
            ),
            (Locale::ZhCn, Some(branch)) => format!(
                "{path}：分支 {branch} 会保留。它是基准分支或默认分支，或者另一个检出目录正在使用它。\n"
            ),
            (Locale::EnUs, None) => format!("{path}: no branch checked out, so none to delete.\n"),
            (Locale::ZhCn, None) => format!("{path}：没有检出任何分支，没有可删除的分支。\n"),
        }
    }
}
