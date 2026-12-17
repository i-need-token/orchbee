//! Copy for the Peek box a clicked web address opens: its title, its keys' labels, why the system
//! browser is not offered for an address local to a remote machine, and what a key that left the
//! box open says.

use super::Locale;
use crate::peek_box::PeekStatus;

/// A key the Peek box's hint row names.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PeekHint {
    Close,
    /// Puts the page in the Panel beside the clicked terminal.
    Beside,
    /// Puts the page in a floating window.
    Float,
    /// Puts the page in a new Tab after the clicked terminal's.
    NewTab,
    /// Opens the page in a Desktop window's Peek.
    Desktop,
    /// Opens the address in the system browser instead.
    Browser,
}

impl Locale {
    pub(crate) const fn peek_title(self) -> &'static str {
        match self {
            Self::EnUs => "Open Link",
            Self::ZhCn => "打开链接",
        }
    }

    pub(crate) const fn peek_hint(self, hint: PeekHint) -> &'static str {
        match (self, hint) {
            (Self::EnUs, PeekHint::Close) => "close",
            (Self::ZhCn, PeekHint::Close) => "关闭",
            (Self::EnUs, PeekHint::Beside) => "put beside",
            (Self::ZhCn, PeekHint::Beside) => "放进旁边的面板",
            (Self::EnUs, PeekHint::Float) => "float",
            (Self::ZhCn, PeekHint::Float) => "转为浮窗",
            (Self::EnUs, PeekHint::NewTab) => "new Tab",
            (Self::ZhCn, PeekHint::NewTab) => "新标签页",
            (Self::EnUs, PeekHint::Desktop) => "Peek in Desktop",
            (Self::ZhCn, PeekHint::Desktop) => "在桌面端预览",
            (Self::EnUs, PeekHint::Browser) => "system browser",
            (Self::ZhCn, PeekHint::Browser) => "系统浏览器",
        }
    }

    /// Why the box offers no system browser for an address local to the remote machine `machine`.
    pub(crate) fn peek_remote_address(self, machine: &str) -> String {
        let machine = crate::terminal_text::sanitize_terminal_text(machine);
        match self {
            Self::EnUs => format!("The address is on {machine}, so it opens only in Orchbee."),
            Self::ZhCn => format!("网址在 {machine} 上，只能在 Orchbee 中打开。"),
        }
    }

    pub(crate) const fn peek_status(self, status: PeekStatus) -> &'static str {
        match (self, status) {
            (Self::EnUs, PeekStatus::Busy) => "Another page is still opening. Try again shortly.",
            (Self::ZhCn, PeekStatus::Busy) => "另一个网页还在打开，请稍后再试。",
            (Self::EnUs, PeekStatus::NoBrowser) => "There's no system browser here.",
            (Self::ZhCn, PeekStatus::NoBrowser) => "这里没有可用的系统浏览器。",
            (Self::EnUs, PeekStatus::DesktopOpening) => "Opening in Desktop…",
            (Self::ZhCn, PeekStatus::DesktopOpening) => "正在桌面端打开…",
            (Self::EnUs, PeekStatus::DesktopBusy) => {
                "Desktop's Peek is in use. Close it there to try again."
            }
            (Self::ZhCn, PeekStatus::DesktopBusy) => "桌面端的弹出预览正在使用，关掉后可以再试。",
            (Self::EnUs, PeekStatus::NoDesktop) => "No Desktop window is open.",
            (Self::ZhCn, PeekStatus::NoDesktop) => "没有打开的桌面端窗口。",
            (Self::EnUs, PeekStatus::DesktopFailed) => "Couldn't open it in Desktop. Try again.",
            (Self::ZhCn, PeekStatus::DesktopFailed) => "没能在桌面端打开，请再试一次。",
        }
    }
}
