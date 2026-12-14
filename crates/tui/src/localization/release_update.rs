use super::Locale;
use crate::environment_marker::MarkedEnvironment;
use crate::update_status::{CheckUnavailable, UpdateCheck, UpdatePhase, moves_session};

impl Locale {
    /// The Update control's label on the Settings row.
    pub(crate) const fn update_control(self) -> &'static str {
        match self {
            Self::EnUs => "Update",
            Self::ZhCn => "更新",
        }
    }

    /// The Update control's effect line: its tooltip, and the sentence its action menu row carries,
    /// for an update of this Client, which installs the ready version or switches to the store's
    /// active one, or, by [`moves_session`], the move of an older Session.
    pub(crate) fn update_tooltip(self, version: &str) -> String {
        match (self, moves_session(version)) {
            (Self::EnUs, false) => format!("Update to Orchbee {version}. Terminals keep running."),
            (Self::EnUs, true) => {
                format!("Update the Session to Orchbee {version}. Terminals keep running.")
            }
            (Self::ZhCn, false) => format!("更新到 Orchbee {version}，终端继续运行。"),
            (Self::ZhCn, true) => format!("将会话更新到 Orchbee {version}，终端继续运行。"),
        }
    }

    /// What kind of build About's Version row names: a release build, or the environment of one
    /// that is not.
    pub(crate) const fn about_build(self, environment: Option<MarkedEnvironment>) -> &'static str {
        match (self, environment) {
            (Self::EnUs, None) => "Release build",
            (Self::EnUs, Some(MarkedEnvironment::Test)) => "Test build",
            (Self::EnUs, Some(MarkedEnvironment::Development)) => "Development build",
            (Self::ZhCn, None) => "正式版",
            (Self::ZhCn, Some(MarkedEnvironment::Test)) => "测试版",
            (Self::ZhCn, Some(MarkedEnvironment::Development)) => "开发版",
        }
    }

    /// About's action that asks the Session to check now.
    pub(crate) const fn about_check(self) -> &'static str {
        match self {
            Self::EnUs => "Check for updates",
            Self::ZhCn => "检查更新",
        }
    }

    /// What About's Updates row shows in place of its action while a run is under way, its
    /// check, its download of `version` with the share that has arrived, or its install, in the
    /// row's degradation order: a download's shorter forms drop the version and then the verb, so
    /// a narrow row never cuts the share or the version.
    pub(crate) fn about_running(self, check: &UpdateCheck) -> Vec<String> {
        match (self, check) {
            (Self::EnUs, UpdateCheck::Downloading { version, percent }) => vec![
                format!("Downloading {version}… {percent}%"),
                format!("Downloading… {percent}%"),
                format!("{percent}%"),
            ],
            (Self::ZhCn, UpdateCheck::Downloading { version, percent }) => vec![
                format!("正在下载 {version}… {percent}%"),
                format!("正在下载… {percent}%"),
                format!("{percent}%"),
            ],
            (Self::EnUs, UpdateCheck::Installing) => vec!["Installing…".to_owned()],
            (Self::ZhCn, UpdateCheck::Installing) => vec!["正在安装…".to_owned()],
            (Self::EnUs, _) => vec!["Checking…".to_owned()],
            (Self::ZhCn, _) => vec!["正在检查…".to_owned()],
        }
    }

    /// The Updates row's description: the offered version's switch while the Update control
    /// shows, else what the check came to, a failure named by the phase it ended in.
    pub(crate) fn about_updates(self, update: Option<&str>, check: &UpdateCheck) -> String {
        if let Some(version) = update {
            return self.update_tooltip(version);
        }
        let (en, zh) = match check {
            UpdateCheck::Idle
            | UpdateCheck::Checking
            | UpdateCheck::Downloading { .. }
            | UpdateCheck::Installing => (
                "Orchbee also checks every hour while automatic updates are on.",
                "自动更新开启时，Orchbee 也会每小时检查一次。",
            ),
            UpdateCheck::UpToDate => ("Orchbee is up to date.", "Orchbee 已是最新版本。"),
            UpdateCheck::Failed(UpdatePhase::Check) => (
                "Couldn't check: orchbee update or orchbee.com; terminals/Agents stay.",
                "无法检查。运行 orchbee update 或去 orchbee.com，终端和 Agent 不断。",
            ),
            UpdateCheck::Failed(UpdatePhase::Download) => (
                "Download failed: orchbee update or orchbee.com; terminals/Agents run.",
                "下载失败。运行 orchbee update 或去 orchbee.com，终端和 Agent 不断。",
            ),
            UpdateCheck::Failed(UpdatePhase::Install) => (
                "Downloaded but couldn't install. Install from orchbee.com.",
                "已下载，但无法安装。请从 orchbee.com 安装。",
            ),
            UpdateCheck::Unavailable(CheckUnavailable::Development) => {
                ("Development builds don't update.", "开发版不会更新。")
            }
            UpdateCheck::Unavailable(CheckUnavailable::Session) => (
                "Available once the Session updates. Or orchbee update; terminals run.",
                "会话更新后可用。也可运行 orchbee update，终端和 Agent 不断。",
            ),
            UpdateCheck::Unavailable(CheckUnavailable::Installation) => (
                "Not available for this installation.",
                "此安装不支持检查更新。",
            ),
        };
        match self {
            Self::EnUs => en.to_owned(),
            Self::ZhCn => zh.to_owned(),
        }
    }

    /// The title of the question asked before a Host replacement restarts every terminal.
    pub(crate) const fn host_replacement_title(self) -> &'static str {
        match self {
            Self::EnUs => "Restart terminals to update?",
            Self::ZhCn => "重启终端以完成更新？",
        }
    }

    pub(crate) const fn host_replacement_sentence(self) -> &'static str {
        match self {
            Self::EnUs => {
                "This update can't keep the terminals running. Each terminal restarts in its folder, and the programs running in them end."
            }
            Self::ZhCn => {
                "此更新无法让终端继续运行。每个终端会在原来的文件夹中重新启动，其中运行的程序会结束。"
            }
        }
    }

    /// The notice while the Session's moves left terminals on older Hosts: the first of them, by
    /// the name the sidebar shows and its Workspace's, and how many `others` there are besides.
    pub(crate) fn terminals_left(self, name: &str, workspace: &str, others: u32) -> String {
        match (self, others) {
            (Self::EnUs, 0) => format!(
                "“{name}” ({workspace}) couldn't move to the new version. It keeps running on the old one."
            ),
            (Self::EnUs, 1) => format!(
                "“{name}” ({workspace}) and 1 other terminal couldn't move to the new version. They keep running on the old one."
            ),
            (Self::EnUs, _) => format!(
                "“{name}” ({workspace}) and {others} other terminals couldn't move to the new version. They keep running on the old one."
            ),
            (Self::ZhCn, 0) => {
                format!("“{name}”（{workspace}）没能迁到新版本，会继续在旧版本上运行。")
            }
            (Self::ZhCn, _) => format!(
                "“{name}”（{workspace}）等 {} 个终端没能迁到新版本，会继续在旧版本上运行。",
                others.saturating_add(1)
            ),
        }
    }

    /// The notice's shorter form, which keeps who couldn't move and drops what happens to them.
    pub(crate) fn terminals_left_shorter(self, name: &str, workspace: &str, others: u32) -> String {
        match (self, others) {
            (Self::EnUs, 0) => {
                format!("“{name}” ({workspace}) couldn't move to the new version.")
            }
            (Self::EnUs, 1) => format!(
                "“{name}” ({workspace}) and 1 other terminal couldn't move to the new version."
            ),
            (Self::EnUs, _) => format!(
                "“{name}” ({workspace}) and {others} other terminals couldn't move to the new version."
            ),
            (Self::ZhCn, 0) => {
                format!("“{name}”（{workspace}）没能迁到新版本。")
            }
            (Self::ZhCn, _) => format!(
                "“{name}”（{workspace}）等 {} 个终端没能迁到新版本。",
                others.saturating_add(1)
            ),
        }
    }

    /// The notice's shortest form, which only counts the `count` terminals.
    pub(crate) fn terminals_left_counted(self, count: u32) -> String {
        match (self, count) {
            (Self::EnUs, 1) => "1 terminal couldn't move to the new version.".to_owned(),
            (Self::EnUs, _) => format!("{count} terminals couldn't move to the new version."),
            (Self::ZhCn, _) => format!("有 {count} 个终端没能迁到新版本。"),
        }
    }

    /// The title of the list of the terminals left on older Hosts.
    pub(crate) const fn left_list_title(self) -> &'static str {
        match self {
            Self::EnUs => "Terminals on the Old Version",
            Self::ZhCn => "仍在旧版本上的终端",
        }
    }

    /// What the list says before its rows: what happens to a terminal left, what a restart does,
    /// and what it restores while Restore terminals after restart is on, in sentences that each fit
    /// the list's two lines of prose.
    pub(crate) const fn left_list_description(self) -> &'static str {
        match self {
            Self::EnUs => {
                "They keep running as they are. Restarting one ends the program in it. A new terminal starts in its place, in its folder, on the new version. With Restore terminals after restart on, it shows the earlier output. A supported Agent continues its conversation instead."
            }
            Self::ZhCn => {
                "它们会照常运行。重启会结束其中正在运行的程序，在原位置、原文件夹中用新版本启动一个新终端。开启“重启后恢复终端”时，支持的 Agent 会接着之前的对话，其他终端会显示之前的输出。"
            }
        }
    }

    /// A row's control that closes the list and shows its terminal.
    pub(crate) const fn left_list_go_to(self) -> &'static str {
        match self {
            Self::EnUs => "Go to",
            Self::ZhCn => "前往",
        }
    }

    /// A row's control that restarts its terminal at once.
    pub(crate) const fn left_list_restart(self) -> &'static str {
        match self {
            Self::EnUs => "Restart",
            Self::ZhCn => "重启",
        }
    }

    /// What a row says while its terminal restarts or waits its turn.
    pub(crate) const fn left_list_restarting(self) -> &'static str {
        match self {
            Self::EnUs => "Restarting…",
            Self::ZhCn => "正在重启…",
        }
    }

    /// What a row says once its terminal's restart failed.
    pub(crate) const fn left_list_restart_failed(self) -> &'static str {
        match self {
            Self::EnUs => "Couldn't restart. It keeps running on the old version.",
            Self::ZhCn => "未能重启，仍在旧版本上运行。",
        }
    }

    /// The list's control that restarts every terminal it shows, one at a time.
    pub(crate) const fn left_list_restart_all(self) -> &'static str {
        match self {
            Self::EnUs => "Restart All",
            Self::ZhCn => "全部重启",
        }
    }

    /// The list's control that closes it.
    pub(crate) const fn left_list_close(self) -> &'static str {
        match self {
            Self::EnUs => "Close",
            Self::ZhCn => "关闭",
        }
    }

    pub(crate) const fn host_replacement_confirm(self) -> &'static str {
        match self {
            Self::EnUs => "Restart",
            Self::ZhCn => "重启",
        }
    }

    /// The one line a TUI started without the launcher prints when it leaves for `version`.
    pub fn update_without_launcher(self, version: &str) -> String {
        match self {
            Self::EnUs => format!("Run orchbee to open version {version}.\n"),
            Self::ZhCn => format!("运行 orchbee 打开 {version} 版本。\n"),
        }
    }
}
