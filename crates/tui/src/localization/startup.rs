//! Localized startup progress and typed failure feedback; does not launch or retry processes.

use super::Locale;

impl Locale {
    /// The startup diagnostic when a derived Session socket path cannot fit one
    /// socket address on this platform.
    pub const fn socket_path_too_long(self) -> &'static str {
        match self {
            Self::EnUs => {
                "A derived local session socket path is too long for this platform's socket address limit. Set ORCHBEE_RUNTIME_BASE to a shorter absolute directory.\n"
            }
            Self::ZhCn => {
                "派生出的本地会话套接字路径超出本平台的套接字地址长度限制。请将 ORCHBEE_RUNTIME_BASE 设为更短的绝对目录。\n"
            }
        }
    }

    pub const fn startup_progress(self) -> &'static str {
        match self {
            Self::EnUs => "Starting the local terminal…\n",
            Self::ZhCn => "正在启动本地终端…\n",
        }
    }

    /// What a start says while it installs the version that waited for it.
    pub fn startup_update(self, version: &str) -> String {
        match self {
            Self::EnUs => format!("Updating to Orchbee {version}…\n"),
            Self::ZhCn => format!("正在更新到 Orchbee {version}…\n"),
        }
    }

    pub const fn startup_wait_notice(self) -> &'static str {
        match self {
            Self::EnUs => "The terminal window is too small. Resize it to continue.\n",
            Self::ZhCn => "终端窗口太小。请调整大小后继续。\n",
        }
    }

    /// The question a start asks about a Session too old to join, `session` being the version that
    /// runs it and `client` this one, worded as the Update's Host replacement asks. Typing the
    /// Session's name at the prompt that follows answers it.
    pub fn older_session_question(self, session: &str, client: &str) -> String {
        match self {
            Self::EnUs => format!(
                "Restart terminals to update?\nOrchbee {session} runs this Session, and Orchbee {client} can't join it or keep its terminals running. Once you type the Session's name below, Orchbee {session} stops it and Orchbee {client} starts it again: each terminal restarts in its folder, and the programs running in them end. Anything else leaves the Session running.\n"
            ),
            Self::ZhCn => format!(
                "重启终端以完成更新？\n此会话由 Orchbee {session} 运行，Orchbee {client} 无法加入它，也无法让其中的终端继续运行。在下方输入会话名称后，Orchbee {session} 会停止此会话，再由 Orchbee {client} 重新启动：每个终端会在原来的文件夹中重新启动，其中运行的程序会结束。输入其他内容则会话继续运行。\n"
            ),
        }
    }

    /// The startup wait's exit line, naming `exit`, the key that leaves the wait.
    pub(crate) fn startup_wait_hint(self, exit: &str) -> String {
        match self {
            Self::EnUs => format!("Press {exit} to exit.\n"),
            Self::ZhCn => format!("按 {exit} 退出。\n"),
        }
    }
}
