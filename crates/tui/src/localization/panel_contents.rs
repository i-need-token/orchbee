//! Copy for a Panel's contents: the buttons on a file's card, why Open in Desktop is disabled, the
//! places Move to… lists, and the row that closes one content.

use super::{Locale, PanelDirection};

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

impl Locale {
    /// The line a file's card shows while another window holds unsaved changes to the file.
    pub(crate) const fn content_card_unsaved(self) -> &'static str {
        match self {
            Self::EnUs => "Unsaved changes; edit in Desktop",
            Self::ZhCn => "有未保存的修改，在桌面端编辑",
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
    Split(PanelDirection),
    Float,
    /// The grey row Join Panel lists while the Tab holds no other Panel.
    NoOtherPanel,
    /// The grey row Into Tab lists while the Area holds no other Tab.
    NoOtherTab,
    /// The layout's Area of Tabs while it holds no Tab to name it by.
    Layout,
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

    /// The words of a Move to… row that names no Panel, Tab, Area or Workspace of its own.
    pub(crate) const fn content_move_label(self, row: ContentMoveLabel) -> &'static str {
        match (self, row) {
            (Self::EnUs, ContentMoveLabel::NewTab) => "Move to new Tab",
            (Self::ZhCn, ContentMoveLabel::NewTab) => "移到新标签页",
            (Self::EnUs, ContentMoveLabel::Split(direction)) => match direction {
                PanelDirection::Left => "Split left",
                PanelDirection::Right => "Split right",
                PanelDirection::Up => "Split up",
                PanelDirection::Down => "Split down",
            },
            (Self::ZhCn, ContentMoveLabel::Split(direction)) => match direction {
                PanelDirection::Left => "向左拆分",
                PanelDirection::Right => "向右拆分",
                PanelDirection::Up => "向上拆分",
                PanelDirection::Down => "向下拆分",
            },
            (Self::EnUs, ContentMoveLabel::Float) => "Move to new floating window",
            (Self::ZhCn, ContentMoveLabel::Float) => "移到新浮窗",
            (Self::EnUs, ContentMoveLabel::NoOtherPanel) => "No other Panel in this Tab",
            (Self::ZhCn, ContentMoveLabel::NoOtherPanel) => "这个标签页里没有别的面板",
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
