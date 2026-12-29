//! Copy for a Panel's contents: the lines and buttons on a file's or page's card, why its Desktop
//! button is disabled, the places Move to… lists, and the row that closes one content.

use super::Locale;

#[derive(Clone, Copy)]
pub(crate) enum ContentCardLabel {
    /// A file card's Desktop button.
    OpenInDesktop,
    CopyPath,
    /// A page card's Desktop button.
    ShowInDesktop,
    CopyUrl,
}

/// A file or page card's Desktop button: Open in Desktop on a file's, Show in Desktop on a page's.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DesktopButton {
    Enabled,
    /// Disabled while the window learns whether a Desktop window is open; it says nothing yet.
    Checking,
    /// Disabled, for the reason the card says.
    Disabled(DesktopUnavailable),
}

impl Locale {
    /// The line a file's card shows while another window holds unsaved changes to the file.
    pub(crate) const fn content_card_unsaved(self) -> &'static str {
        match self {
            Self::EnUs => "Unsaved changes; edit in Desktop",
            Self::ZhCn => "有未保存的修改，在桌面端编辑",
        }
    }
    /// The name of the page of ports and processes.
    pub(crate) const fn processes_page_name(self) -> &'static str {
        match self {
            Self::EnUs => "Ports & Processes",
            Self::ZhCn => "端口与进程",
        }
    }
    /// The name of the usage page.
    pub(crate) const fn usage_page_name(self) -> &'static str {
        match self {
            Self::EnUs => "Usage",
            Self::ZhCn => "用量",
        }
    }
    /// The line every page's card ends its text with.
    pub(crate) const fn web_card_desktop_only(self) -> &'static str {
        match self {
            Self::EnUs => "Pages show only in Desktop.",
            Self::ZhCn => "网页只在桌面端显示。",
        }
    }
    /// What a page's card says of the browser profile `name` it uses, when that is not the Default
    /// one.
    pub(crate) fn web_card_profile(self, name: &str) -> String {
        let name = crate::terminal_text::sanitize_terminal_text(name);
        match self {
            Self::EnUs => format!("Profile: {name}"),
            Self::ZhCn => format!("身份：{name}"),
        }
    }
    /// The name of a Temporary browser profile, which a page's card says it uses.
    pub(crate) const fn temporary_browser_profile(self) -> &'static str {
        match self {
            Self::EnUs => "Temporary",
            Self::ZhCn => "临时",
        }
    }
    /// The row that closes one content of a Panel, which it names as its tab does.
    pub(crate) fn content_close_row(self, name: &str) -> String {
        let name = crate::terminal_text::sanitize_terminal_text(name);
        match self {
            Self::EnUs => format!("Close {name}…"),
            Self::ZhCn => format!("关闭 {name}…"),
        }
    }
}

/// A row of Move to…, by the place it takes the content; a name is the label that place shows.
#[derive(Clone, Copy)]
pub(crate) enum ContentMoveLabel {
    NewTab,
    Float,
    /// The grey row Into Tab lists while the Area holds no other Tab.
    NoOtherTab,
    /// The layout's Area of Tabs while it holds no Tab to name it by.
    Layout,
}

/// Why a file or page card's Desktop button is disabled, which the card says below its buttons, or
/// that row of a usage page's menu.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DesktopUnavailable {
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
            (Self::EnUs, ContentCardLabel::ShowInDesktop) => "Show in Desktop",
            (Self::ZhCn, ContentCardLabel::ShowInDesktop) => "在桌面端显示",
            (Self::EnUs, ContentCardLabel::CopyUrl) => "Copy URL",
            (Self::ZhCn, ContentCardLabel::CopyUrl) => "复制网址",
        }
    }

    /// The words of a Move to… row that names no Panel, Tab, Area or Workspace of its own.
    pub(crate) const fn content_move_label(self, row: ContentMoveLabel) -> &'static str {
        match (self, row) {
            (Self::EnUs, ContentMoveLabel::NewTab) => "Move to new Tab",
            (Self::ZhCn, ContentMoveLabel::NewTab) => "移到新标签页",
            (Self::EnUs, ContentMoveLabel::Float) => "Move to new floating window",
            (Self::ZhCn, ContentMoveLabel::Float) => "移到新浮窗",
            (Self::EnUs, ContentMoveLabel::NoOtherTab) => "No other Tab in this Area",
            (Self::ZhCn, ContentMoveLabel::NoOtherTab) => "这个区域里没有别的标签页",
            (Self::EnUs, ContentMoveLabel::Layout) => "Layout",
            (Self::ZhCn, ContentMoveLabel::Layout) => "布局",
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
