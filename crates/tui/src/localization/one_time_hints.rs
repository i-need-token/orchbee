//! The words of the one-time hints, which About's rows share.

use super::Locale;
use crate::one_time_hint::OneTimeHint;

impl Locale {
    /// What the hint says, longest first; every form says it whole.
    pub(crate) const fn one_time_hint(self, hint: OneTimeHint) -> &'static [&'static str] {
        match (self, hint) {
            (Self::EnUs, OneTimeHint::DesktopApp) => &[
                "Orchbee also has a desktop app: the same terminals and Agents, with files and Git beside them.",
                "Orchbee also has a desktop app, with files and Git.",
                "Orchbee also has a desktop app.",
            ],
            (Self::ZhCn, OneTimeHint::DesktopApp) => &[
                "Orchbee 还有桌面端：还是这些终端和 Agent，旁边多了文件和 Git。",
                "Orchbee 还有桌面端，多了文件和 Git。",
                "Orchbee 还有桌面端。",
            ],
            (Self::EnUs, OneTimeHint::Star) => &[
                "Enjoying Orchbee? A star on GitHub helps others find it.",
                "A star on GitHub helps others find Orchbee.",
                "Enjoying Orchbee?",
            ],
            (Self::ZhCn, OneTimeHint::Star) => &[
                "用得还顺手吗？在 GitHub 上点个 Star，能让更多人知道 Orchbee。",
                "在 GitHub 上点个 Star，能让更多人知道 Orchbee。",
                "用得还顺手吗？",
            ],
        }
    }

    /// The action that opens the page the hint leads to.
    pub(crate) const fn one_time_hint_action(self, hint: OneTimeHint) -> &'static str {
        match (self, hint) {
            (Self::EnUs, OneTimeHint::DesktopApp) => "Get it",
            (Self::ZhCn, OneTimeHint::DesktopApp) => "去下载",
            (Self::EnUs, OneTimeHint::Star) => "Star on GitHub",
            (Self::ZhCn, OneTimeHint::Star) => "点个 Star",
        }
    }
}
