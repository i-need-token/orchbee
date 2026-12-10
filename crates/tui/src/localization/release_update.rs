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

    /// The notice once the Session's moves left `count` terminals on Hosts as old as `version`
    /// while the Session runs the store's active version.
    pub(crate) fn terminals_left(self, count: u32, version: &str) -> String {
        match (self, count) {
            (Self::EnUs, 1) => format!(
                "1 terminal still runs on Orchbee {version}. It keeps running; restart it to use this version."
            ),
            (Self::EnUs, _) => format!(
                "{count} terminals still run on Orchbee {version}. They keep running; restart them to use this version."
            ),
            (Self::ZhCn, _) => format!(
                "有 {count} 个终端仍在 Orchbee {version} 上运行。它们会继续运行；重启后即可使用当前版本。"
            ),
        }
    }

    /// The notice's shorter form, which keeps the outcome; without the Hosts' version it names an
    /// older Orchbee.
    pub(crate) fn terminals_left_shorter(self, count: u32, version: Option<&str>) -> String {
        let hosts = match (self, version) {
            (_, Some(version)) => format!("Orchbee {version}"),
            (Self::EnUs, None) => "an older Orchbee".to_owned(),
            (Self::ZhCn, None) => "旧版 Orchbee".to_owned(),
        };
        match (self, count) {
            (Self::EnUs, 1) => format!("1 terminal still runs on {hosts}."),
            (Self::EnUs, _) => format!("{count} terminals still run on {hosts}."),
            (Self::ZhCn, _) => format!("有 {count} 个终端仍在 {hosts} 上运行。"),
        }
    }

    /// The title of the question Restart terminals… asks before `count` terminals left on older
    /// Hosts restart.
    pub(crate) fn left_restart_title(self, count: usize) -> String {
        match (self, count) {
            (Self::EnUs, 1) => "Restart this terminal?".to_owned(),
            (Self::EnUs, _) => format!("Restart these {count} terminals?"),
            (Self::ZhCn, _) => format!("重启这 {count} 个终端？"),
        }
    }

    /// What that restart does, a sentence a line: each terminal starts again on `version`, the
    /// Session's.
    pub(crate) fn left_restart_sentences(self, version: &str) -> Vec<String> {
        match self {
            Self::EnUs => vec![
                format!("Each one starts again in its folder on Orchbee {version}."),
                "The program running in it ends.".to_owned(),
            ],
            Self::ZhCn => vec![format!(
                "每个终端会在原来的文件夹中以 Orchbee {version} 重新启动，其中正在运行的程序会结束。"
            )],
        }
    }

    /// The row after the names that question lists, counting the `count` it does not.
    pub(crate) fn left_restart_more(self, count: usize) -> String {
        match self {
            Self::EnUs => format!("and {count} more"),
            Self::ZhCn => format!("还有 {count} 个"),
        }
    }

    /// The notice once `count` of those restarts failed, so those terminals keep running on
    /// Orchbee `version`.
    pub(crate) fn terminals_not_restarted(self, count: u32, version: &str) -> String {
        match (self, count) {
            (Self::EnUs, 1) => {
                format!("1 terminal couldn't restart. It keeps running on Orchbee {version}.")
            }
            (Self::EnUs, _) => format!(
                "{count} terminals couldn't restart. They keep running on Orchbee {version}."
            ),
            (Self::ZhCn, _) => {
                format!("有 {count} 个终端未能重启，它们仍在 Orchbee {version} 上运行。")
            }
        }
    }

    /// That notice's shorter form, which keeps the outcome.
    pub(crate) fn terminals_not_restarted_shorter(self, count: u32) -> String {
        match (self, count) {
            (Self::EnUs, 1) => "1 terminal couldn't restart.".to_owned(),
            (Self::EnUs, _) => format!("{count} terminals couldn't restart."),
            (Self::ZhCn, _) => format!("有 {count} 个终端未能重启。"),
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
