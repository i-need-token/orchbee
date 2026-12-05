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

    pub const fn startup_wait_notice(self) -> &'static str {
        match self {
            Self::EnUs => "The terminal window is too small. Resize it to continue.\n",
            Self::ZhCn => "终端窗口太小。请调整大小后继续。\n",
        }
    }

    /// The startup wait's exit line. The wait runs before any configuration loads, so the key is
    /// the default exit binding, formatted as every other key label is.
    pub fn startup_wait_hint(self) -> String {
        let exit = crate::client_view::Bindings::default()
            .labels(crate::client_view::PrefixDesc::Exit)
            .into_iter()
            .next()
            .unwrap_or_default();
        match self {
            Self::EnUs => format!("Press {exit} to exit.\n"),
            Self::ZhCn => format!("按 {exit} 退出。\n"),
        }
    }
}
