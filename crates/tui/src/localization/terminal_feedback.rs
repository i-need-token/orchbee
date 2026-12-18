use super::Locale;

/// Already-admitted completion facts; reminder timing and notification policy remain outside text.
pub(crate) struct CompletionReminder {
    pub(crate) title: String,
    pub(crate) duration_milliseconds: u64,
    pub(crate) exit_code: u8,
}

/// Host-reported settlement, independent of the retained terminal frame.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TerminalEnd {
    Exited(orchbee_terminal_protocol::ExitResult),
    Failed,
}

/// One action of a Panel a restore held: Retry and Start in home folder where its saved directory
/// was unavailable, Reopen where its terminal had ended before the restart, with Start in home folder
/// once a Reopen found its folder gone, and Close for both.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum HeldRestoreAction {
    Retry,
    StartInHome,
    Reopen,
    Close,
}

impl Locale {
    pub(crate) const fn held_restore_title(self) -> &'static str {
        match self {
            Self::EnUs => "Directory unavailable",
            Self::ZhCn => "目录不可用",
        }
    }
    /// What the placeholder of a Panel that holds an Agent's start and the status line say first.
    pub(crate) fn agent_draft_heading(self, agent: &str) -> String {
        match self {
            Self::EnUs => format!("New conversation with {agent}"),
            Self::ZhCn => format!("与 {agent} 的新对话"),
        }
    }
    /// What that placeholder says below its folder: the windows that start a held start, every
    /// GUI window, a browser's on a phone included.
    pub(crate) const fn agent_draft_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Start this conversation in a Desktop or browser window.",
            Self::ZhCn => "在桌面端或浏览器窗口里开始这个对话。",
        }
    }
    /// What a held restore's placeholder and the status line say first: that the saved directory
    /// is unavailable, or how the terminal had ended before the restart.
    pub(crate) fn held_restore_heading(
        self,
        hold: orchbee_workbench_protocol::PresentationHold<'_>,
    ) -> String {
        use orchbee_workbench_protocol::{PresentationHold, PresentationTerminalEnd as End};
        let end = match hold {
            PresentationHold::DirectoryUnavailable { .. } => {
                return self.held_restore_title().to_owned();
            }
            PresentationHold::EndedBeforeRestart { end, .. } => end,
        };
        match (self, end) {
            (Self::EnUs, End::Exited { code }) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("Terminal exited before the restart · code {code}")
            }
            (Self::ZhCn, End::Exited { code }) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("终端在重启前已退出 · 退出码 {code}")
            }
            (Self::EnUs, End::Signaled { signal }) => {
                format!("Terminal ended before the restart · signal {signal}")
            }
            (Self::ZhCn, End::Signaled { signal }) => format!("终端在重启前已结束 · 信号 {signal}"),
            (Self::EnUs, End::Unknown) => {
                "Terminal ended before the restart · exit code unavailable".into()
            }
            (Self::ZhCn, End::Unknown) => "终端在重启前已结束 · 退出码未知".into(),
            (Self::EnUs, End::Failed) => {
                "Terminal stopped before the restart after a runtime failure".into()
            }
            (Self::ZhCn, End::Failed) => "终端在重启前因运行故障停止".into(),
        }
    }
    pub(crate) const fn held_restore_action(self, action: HeldRestoreAction) -> &'static str {
        match (self, action) {
            (Self::EnUs, HeldRestoreAction::Retry) => "Retry",
            (Self::ZhCn, HeldRestoreAction::Retry) => "重试",
            (Self::EnUs, HeldRestoreAction::StartInHome) => "Start in home folder",
            (Self::ZhCn, HeldRestoreAction::StartInHome) => "改在主目录启动",
            (Self::EnUs, HeldRestoreAction::Reopen) => "Reopen",
            (Self::ZhCn, HeldRestoreAction::Reopen) => "重新打开",
            (Self::EnUs, HeldRestoreAction::Close) => "Close",
            (Self::ZhCn, HeldRestoreAction::Close) => "关闭",
        }
    }
    /// The keys a failed launch offers: Settings only while its guidance sends the person there.
    pub(crate) fn launch_failure_actions(self, settings: Option<&str>, copy: &str) -> String {
        match (self, settings) {
            (Self::EnUs, Some(settings)) => {
                format!("Settings: {settings}\nCopy diagnostics: {copy}")
            }
            (Self::ZhCn, Some(settings)) => format!("设置：{settings}\n复制诊断：{copy}"),
            (Self::EnUs, None) => format!("Copy diagnostics: {copy}"),
            (Self::ZhCn, None) => format!("复制诊断：{copy}"),
        }
    }
    pub(crate) fn terminal_end(self, end: crate::localization::TerminalEnd) -> String {
        use crate::localization::TerminalEnd;
        use orchbee_terminal_protocol::ExitResult;
        match (self, end) {
            (Self::EnUs, TerminalEnd::Exited(ExitResult::ExitCode(code))) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("Shell exited · code {code} · output retained")
            }
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::ExitCode(code))) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("Shell 已结束 · 退出码 {code} · 输出已保留")
            }
            (Self::EnUs, TerminalEnd::Exited(ExitResult::Signal(signal))) => {
                format!("Shell ended · signal {signal} · output retained")
            }
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::Signal(signal))) => {
                format!("Shell 已结束 · 信号 {signal} · 输出已保留")
            }
            (Self::EnUs, TerminalEnd::Exited(ExitResult::Unknown(_))) => {
                "Shell ended · exit code unavailable · output retained".into()
            }
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::Unknown(_))) => {
                "Shell 已结束 · 退出码未知 · 输出已保留".into()
            }
            (Self::EnUs, TerminalEnd::Failed) => {
                "Terminal stopped after a runtime failure · output retained".into()
            }
            (Self::ZhCn, TerminalEnd::Failed) => "终端因运行故障停止 · 输出已保留".into(),
        }
    }

    /// Keeps the exit result intact when the retained-output detail cannot fit.
    pub(crate) fn terminal_end_compact(self, end: crate::localization::TerminalEnd) -> String {
        use crate::localization::TerminalEnd;
        use orchbee_terminal_protocol::ExitResult;
        match (self, end) {
            (Self::EnUs, TerminalEnd::Exited(ExitResult::ExitCode(code))) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("Exited {code}")
            }
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::ExitCode(code))) => {
                let code = orchbee_terminal_protocol::format_exit_code(code);
                format!("已退出 {code}")
            }
            (Self::EnUs, TerminalEnd::Exited(ExitResult::Signal(signal))) => {
                format!("Signal {signal}")
            }
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::Signal(signal))) => {
                format!("信号 {signal}")
            }
            (Self::EnUs, TerminalEnd::Exited(ExitResult::Unknown(_))) => "Exit code unknown".into(),
            (Self::ZhCn, TerminalEnd::Exited(ExitResult::Unknown(_))) => "退出码未知".into(),
            (Self::EnUs, TerminalEnd::Failed) => "Terminal failed".into(),
            (Self::ZhCn, TerminalEnd::Failed) => "终端运行故障".into(),
        }
    }

    pub(crate) fn terminal_launch_failure(
        self,
        failure: crate::localization::LaunchFailure<'_>,
    ) -> String {
        use crate::localization::{FailedMember, LaunchProfile};
        if let Some(directory) = &failure.directory {
            return self.terminal_directory_failure(directory, failure.member);
        }
        let name = match (self, failure.profile) {
            (_, LaunchProfile::Saved(profile)) => self.launch_profile_label(profile),
            (Self::EnUs, LaunchProfile::Unknown) => "Unknown".into(),
            (Self::ZhCn, LaunchProfile::Unknown) => "未知".into(),
        };
        let reason = match (self, failure.executable) {
            (Self::EnUs, Some(path)) => format!("The executable path could not be started. Check that the file exists and is accessible.\n{}", crate::terminal_text::sanitize_terminal_text(path)),
            (Self::ZhCn, Some(path)) => format!("可执行文件路径不可用，无法启动。请检查文件是否存在且可访问。\n{}", crate::terminal_text::sanitize_terminal_text(path)),
            (Self::EnUs, None) => "The configured shell could not be started. Check its launch profile and working directory.".into(),
            (Self::ZhCn, None) => "无法启动所配置的 Shell。请检查启动配置和工作目录。".into(),
        };
        // A child terminal is replaced and closed on its own; closing its Tab would end the main
        // terminal with it.
        let next = match (self, failure.member) {
            (Self::EnUs, FailedMember::Main) => {
                "Create a new tab with that profile, or close this failed tab."
            }
            (Self::ZhCn, FailedMember::Main) => "再用该配置新建标签页。也可以关闭此失败标签页。",
            (Self::EnUs, FailedMember::Child { closes_alone: true }) => {
                "Start a new child terminal with that profile, or close this failed child terminal."
            }
            (Self::ZhCn, FailedMember::Child { closes_alone: true }) => {
                "再用该配置新建子终端。也可以关闭此失败子终端。"
            }
            (
                Self::EnUs,
                FailedMember::Child {
                    closes_alone: false,
                },
            ) => "Start a new child terminal with that profile.",
            (
                Self::ZhCn,
                FailedMember::Child {
                    closes_alone: false,
                },
            ) => "再用该配置新建子终端。",
        };
        match self {
            Self::EnUs => format!(
                "Terminal creation failed\nLaunch profile: {name}\n\n{reason}\n\nOpen Settings → Launch profiles to repair or choose a profile. {next}"
            ),
            Self::ZhCn => format!(
                "终端创建失败\n启动配置：{name}\n\n{reason}\n\n打开设置 → 启动配置，修复或选择要使用的配置，{next}"
            ),
        }
    }
    /// A creation the folder it was to start in kept from starting: what the terminal's machine
    /// found there, and the folder. The launch profile played no part, so neither it nor its
    /// repair is named.
    fn terminal_directory_failure(
        self,
        directory: &crate::localization::FailedDirectory<'_>,
        member: crate::localization::FailedMember,
    ) -> String {
        use crate::localization::{FailedMachine as Machine, FailedMember};
        use orchbee_workbench_protocol::PresentationLaunchFailureCause as Cause;
        let cause = match (self, directory.cause, &directory.machine) {
            (Self::EnUs, Cause::DirectoryMissing, Machine::Local) => {
                "This folder does not exist.".to_owned()
            }
            (Self::EnUs, Cause::DirectoryMissing, Machine::Named(machine)) => {
                format!("This folder does not exist on {machine}.")
            }
            (Self::EnUs, Cause::DirectoryMissing, Machine::Unnamed) => {
                "This folder does not exist on this terminal's machine.".to_owned()
            }
            (Self::ZhCn, Cause::DirectoryMissing, Machine::Local) => "此文件夹不存在。".to_owned(),
            (Self::ZhCn, Cause::DirectoryMissing, Machine::Named(machine)) => {
                format!("{machine} 上不存在此文件夹。")
            }
            (Self::ZhCn, Cause::DirectoryMissing, Machine::Unnamed) => {
                "此终端所在的机器上不存在此文件夹。".to_owned()
            }
            (Self::EnUs, Cause::NotADirectory, Machine::Local) => {
                "This path is not a folder.".to_owned()
            }
            (Self::EnUs, Cause::NotADirectory, Machine::Named(machine)) => {
                format!("This path is not a folder on {machine}.")
            }
            (Self::EnUs, Cause::NotADirectory, Machine::Unnamed) => {
                "This path is not a folder on this terminal's machine.".to_owned()
            }
            (Self::ZhCn, Cause::NotADirectory, Machine::Local) => "此路径不是文件夹。".to_owned(),
            (Self::ZhCn, Cause::NotADirectory, Machine::Named(machine)) => {
                format!("在 {machine} 上，此路径不是文件夹。")
            }
            (Self::ZhCn, Cause::NotADirectory, Machine::Unnamed) => {
                "在此终端所在的机器上，此路径不是文件夹。".to_owned()
            }
            (Self::EnUs, Cause::DirectoryInaccessible, Machine::Local) => {
                "This folder cannot be accessed.".to_owned()
            }
            (Self::EnUs, Cause::DirectoryInaccessible, Machine::Named(machine)) => {
                format!("This folder cannot be accessed on {machine}.")
            }
            (Self::EnUs, Cause::DirectoryInaccessible, Machine::Unnamed) => {
                "This folder cannot be accessed on this terminal's machine.".to_owned()
            }
            (Self::ZhCn, Cause::DirectoryInaccessible, Machine::Local) => {
                "无法访问此文件夹。".to_owned()
            }
            (Self::ZhCn, Cause::DirectoryInaccessible, Machine::Named(machine)) => {
                format!("在 {machine} 上无法访问此文件夹。")
            }
            (Self::ZhCn, Cause::DirectoryInaccessible, Machine::Unnamed) => {
                "在此终端所在的机器上无法访问此文件夹。".to_owned()
            }
        };
        let next = match (self, member) {
            (Self::EnUs, FailedMember::Main) => "Create a new tab, or close this failed tab.",
            (Self::ZhCn, FailedMember::Main) => "新建标签页，或关闭此失败标签页。",
            (Self::EnUs, FailedMember::Child { closes_alone: true }) => {
                "Start a new child terminal, or close this failed child terminal."
            }
            (Self::ZhCn, FailedMember::Child { closes_alone: true }) => {
                "新建子终端，或关闭此失败子终端。"
            }
            (
                Self::EnUs,
                FailedMember::Child {
                    closes_alone: false,
                },
            ) => "Start a new child terminal.",
            (
                Self::ZhCn,
                FailedMember::Child {
                    closes_alone: false,
                },
            ) => "新建子终端。",
        };
        let path = crate::terminal_text::sanitize_terminal_text(directory.path);
        match self {
            Self::EnUs => format!("Terminal creation failed\n\n{cause}\n{path}\n\n{next}"),
            Self::ZhCn => format!("终端创建失败\n\n{cause}\n{path}\n\n{next}"),
        }
    }
    pub(crate) fn command_completion_reminder(self, reminder: &CompletionReminder) -> String {
        let seconds = reminder.duration_milliseconds / 1000;
        let milliseconds = reminder.duration_milliseconds % 1000;
        let title = &reminder.title;
        let exit = reminder.exit_code;
        match self {
            Self::EnUs => {
                format!("{title}: command finished · {seconds}.{milliseconds:03} s · exit {exit}")
            }
            Self::ZhCn => {
                format!("{title}：命令已完成 · {seconds}.{milliseconds:03} 秒 · 退出码 {exit}")
            }
        }
    }
}
