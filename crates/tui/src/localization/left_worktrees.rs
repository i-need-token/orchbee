//! Words about the worktrees that a closed Workspace left on disk. The window Client says the same
//! in its `workbench.worktrees.left*` messages; a change here changes those too.

use super::Locale;
use crate::terminal_text::truncate_display;

/// How many cells of the Workspace's name the shorter line shows, longest first.
const NAME_CELLS: [usize; 2] = [24, 12];

/// What a person has done with what a closed Workspace left.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LeftWorktreesAnswer {
    /// Their folder opens as a Workspace again.
    Reopen,
    /// Their files are deleted, once a question about them is answered.
    Delete,
    /// They stay, and the line about them goes.
    Keep,
}

impl Locale {
    /// What the status line says of them, longest first. `ellipsis` ends a name that is cut.
    pub(crate) fn left_worktrees_forms(self, name: &str, ellipsis: &str) -> Vec<String> {
        let short = |name: &str| match self {
            Self::EnUs => format!("{name}: files still on disk."),
            Self::ZhCn => format!("{name}：文件还在磁盘上。"),
        };
        let mut forms = vec![
            match self {
                Self::EnUs => format!("{name} is closed. Its files are still on disk."),
                Self::ZhCn => format!("已关闭 {name}，文件还在磁盘上。"),
            },
            short(name),
        ];
        forms.extend(NAME_CELLS.map(|cells| short(&truncate_display(name, cells, ellipsis))));
        forms.push(self.say("Files still on disk.", "文件还在磁盘上。"));
        forms.dedup();
        forms
    }

    /// The controls beside the line, in their order.
    pub(crate) const fn left_worktrees_actions(self) -> [(&'static str, LeftWorktreesAnswer); 2] {
        let [reopen, delete] = match self {
            Self::EnUs => ["Reopen", "Delete…"],
            Self::ZhCn => ["重新打开", "删除…"],
        };
        [
            (reopen, LeftWorktreesAnswer::Reopen),
            (delete, LeftWorktreesAnswer::Delete),
        ]
    }
}
