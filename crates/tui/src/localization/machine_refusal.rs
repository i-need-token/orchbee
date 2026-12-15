//! The notice a task refused for a disconnected machine shows: the task as its title, which machine
//! is disconnected and how to connect it, in the words the desktop window and the CLI use. Names
//! arrive sanitized.

use super::Locale;
use crate::machine_refusal::Refused;

impl Locale {
    pub(crate) const fn machine_refusal_title(self, refused: Refused) -> &'static str {
        match (self, refused) {
            (Self::EnUs, Refused::NewWorkspace) => "New Workspace",
            (Self::ZhCn, Refused::NewWorkspace) => "新建工作区",
            (Self::EnUs, Refused::NewTab) => "New Tab",
            (Self::ZhCn, Refused::NewTab) => "新建标签页",
            (Self::EnUs, Refused::SplitPanel) => "Split Panel",
            (Self::ZhCn, Refused::SplitPanel) => "拆分面板",
            (Self::EnUs, Refused::NewChildTerminal) => "New Child Terminal",
            (Self::ZhCn, Refused::NewChildTerminal) => "新建子终端",
            (Self::EnUs, Refused::NewTerminal) => "New Terminal",
            (Self::ZhCn, Refused::NewTerminal) => "新建终端",
            (Self::EnUs, Refused::ChangeMachine { .. }) => "Change Machine",
            (Self::ZhCn, Refused::ChangeMachine { .. }) => "更换机器",
        }
    }

    /// Why nothing happened: `machine` is disconnected, and a Workspace's change also needs a
    /// folder it used there before. `None` names the Workspace's machine.
    pub(crate) fn machine_refusal_sentence(
        self,
        refused: Refused,
        machine: Option<&str>,
    ) -> String {
        let workspace = refused == Refused::ChangeMachine { workspace: true };
        match (self, machine, workspace) {
            (Self::EnUs, Some(name), false) => format!("{name} is disconnected."),
            (Self::EnUs, Some(name), true) => {
                format!("{name} is disconnected, and this Workspace has no folder there yet.")
            }
            (Self::EnUs, None, false) => "This Workspace's machine is disconnected.".to_owned(),
            (Self::EnUs, None, true) => {
                "That machine is disconnected, and this Workspace has no folder there yet."
                    .to_owned()
            }
            (Self::ZhCn, Some(name), false) => format!("{name} 已断开。"),
            (Self::ZhCn, Some(name), true) => {
                format!("{name} 已断开，且此工作区在那里还没有文件夹。")
            }
            (Self::ZhCn, None, false) => "此工作区所在的机器已断开。".to_owned(),
            (Self::ZhCn, None, true) => "那台机器已断开，且此工作区在那里还没有文件夹。".to_owned(),
        }
    }

    /// Where a person connects the machine, as the CLI's own refusal says.
    pub(crate) const fn machine_refusal_connect(self) -> &'static str {
        match self {
            Self::EnUs => {
                "To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'."
            }
            Self::ZhCn => {
                "要连接它，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。"
            }
        }
    }

    pub(crate) const fn machine_refusal_close(self) -> &'static str {
        match self {
            Self::EnUs => "Close",
            Self::ZhCn => "关闭",
        }
    }
}
