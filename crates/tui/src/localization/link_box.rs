//! Copy for the Open Link box a clicked web address opens: its title, its keys' labels, why the
//! system browser is not offered for an address local to a remote machine, and what a key that left
//! the box open says.

use super::Locale;
use crate::link_box::LinkBoxStatus;

/// A key the Open Link box's hint row names.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum LinkBoxHint {
    Close,
    /// Puts the page in the Panel beside the clicked terminal.
    Beside,
    /// Puts the page in a floating window.
    Float,
    /// Puts the page in a new Tab after the clicked terminal's.
    NewTab,
    /// Opens the address in the system browser instead.
    Browser,
}

impl Locale {
    pub(crate) const fn link_box_title(self) -> &'static str {
        match self {
            Self::EnUs => "Open Link",
            Self::ZhCn => "打开链接",
        }
    }

    pub(crate) const fn link_box_hint(self, hint: LinkBoxHint) -> &'static str {
        match (self, hint) {
            (Self::EnUs, LinkBoxHint::Close) => "close",
            (Self::ZhCn, LinkBoxHint::Close) => "关闭",
            (Self::EnUs, LinkBoxHint::Beside) => "put beside",
            (Self::ZhCn, LinkBoxHint::Beside) => "放进旁边的面板",
            (Self::EnUs, LinkBoxHint::Float) => "float",
            (Self::ZhCn, LinkBoxHint::Float) => "转为浮窗",
            (Self::EnUs, LinkBoxHint::NewTab) => "new Tab",
            (Self::ZhCn, LinkBoxHint::NewTab) => "新标签页",
            (Self::EnUs, LinkBoxHint::Browser) => "system browser",
            (Self::ZhCn, LinkBoxHint::Browser) => "系统浏览器",
        }
    }

    /// Why the box offers no system browser for an address local to the remote machine `machine`.
    pub(crate) fn link_box_remote_address(self, machine: &str) -> String {
        let machine = crate::terminal_text::sanitize_terminal_text(machine);
        match self {
            Self::EnUs => format!("The address is on {machine}, so it opens only in Orchbee."),
            Self::ZhCn => format!("网址在 {machine} 上，只能在 Orchbee 中打开。"),
        }
    }

    pub(crate) const fn link_box_status(self, status: LinkBoxStatus) -> &'static str {
        match (self, status) {
            (Self::EnUs, LinkBoxStatus::Busy) => {
                "Another page is still opening. Try again shortly."
            }
            (Self::ZhCn, LinkBoxStatus::Busy) => "另一个网页还在打开，请稍后再试。",
            (Self::EnUs, LinkBoxStatus::NoBrowser) => "There's no system browser here.",
            (Self::ZhCn, LinkBoxStatus::NoBrowser) => "这里没有可用的系统浏览器。",
        }
    }
}
