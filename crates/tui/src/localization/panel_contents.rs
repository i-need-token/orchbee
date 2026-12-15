//! Copy for a Panel's contents: the buttons on a file's card, and why Open in Desktop is disabled.

use super::Locale;

#[derive(Clone, Copy)]
pub(crate) enum ContentCardLabel {
    OpenInDesktop,
    CopyPath,
}

/// A file card's Open in Desktop button.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DesktopButton {
    Enabled,
    /// Disabled while the window learns whether a Desktop window is open; it says nothing yet.
    Checking,
    /// Disabled, for the reason the card says.
    Disabled(DesktopUnavailable),
}

/// Why a file card's Open in Desktop button is disabled, which the card says below its buttons.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DesktopUnavailable {
    /// The Session lists no current Desktop window.
    NoDesktop,
    /// The Session does not serve the Area commands a Desktop window is asked through.
    SessionTooOld,
}

impl Locale {
    pub(crate) const fn content_card_label(self, label: ContentCardLabel) -> &'static str {
        match (self, label) {
            (Self::EnUs, ContentCardLabel::OpenInDesktop) => "Open in Desktop",
            (Self::ZhCn, ContentCardLabel::OpenInDesktop) => "在桌面端打开",
            (Self::EnUs, ContentCardLabel::CopyPath) => "Copy path",
            (Self::ZhCn, ContentCardLabel::CopyPath) => "复制路径",
        }
    }

    pub(crate) const fn desktop_unavailable(self, reason: DesktopUnavailable) -> &'static str {
        match (self, reason) {
            (Self::EnUs, DesktopUnavailable::NoDesktop) => "No Desktop window is open.",
            (Self::ZhCn, DesktopUnavailable::NoDesktop) => "没有打开的桌面端窗口。",
            (Self::EnUs, DesktopUnavailable::SessionTooOld) => {
                "This Session is too old to open it in Desktop."
            }
            (Self::ZhCn, DesktopUnavailable::SessionTooOld) => {
                "这个会话版本太旧，无法在桌面端打开。"
            }
        }
    }
}
