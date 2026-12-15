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
pub(crate) enum ContentMoveLabel<'a> {
    NewTab,
    Split(PanelDirection),
    IntoPanel(&'a str),
    IntoTab(&'a str),
    Workspace(&'a str),
    Float,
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

    pub(crate) fn content_move_label(self, row: ContentMoveLabel<'_>) -> String {
        let name = |name: &str| crate::terminal_text::sanitize_terminal_text(name).into_owned();
        match (self, row) {
            (Self::EnUs, ContentMoveLabel::NewTab) => "Move to new Tab".to_owned(),
            (Self::ZhCn, ContentMoveLabel::NewTab) => "移到新标签页".to_owned(),
            (Self::EnUs, ContentMoveLabel::Split(direction)) => match direction {
                PanelDirection::Left => "Split left",
                PanelDirection::Right => "Split right",
                PanelDirection::Up => "Split up",
                PanelDirection::Down => "Split down",
            }
            .to_owned(),
            (Self::ZhCn, ContentMoveLabel::Split(direction)) => match direction {
                PanelDirection::Left => "向左拆分",
                PanelDirection::Right => "向右拆分",
                PanelDirection::Up => "向上拆分",
                PanelDirection::Down => "向下拆分",
            }
            .to_owned(),
            (Self::EnUs, ContentMoveLabel::IntoPanel(label)) => {
                format!("Move into panel {}", name(label))
            }
            (Self::ZhCn, ContentMoveLabel::IntoPanel(label)) => format!("并入面板 {}", name(label)),
            (Self::EnUs, ContentMoveLabel::IntoTab(label)) => {
                format!("Move into Tab {}", name(label))
            }
            (Self::ZhCn, ContentMoveLabel::IntoTab(label)) => {
                format!("放进标签页 {}", name(label))
            }
            (Self::EnUs, ContentMoveLabel::Workspace(label)) => {
                format!("Move to Workspace {}", name(label))
            }
            (Self::ZhCn, ContentMoveLabel::Workspace(label)) => {
                format!("移到工作区 {}", name(label))
            }
            (Self::EnUs, ContentMoveLabel::Float) => "Move to new floating window".to_owned(),
            (Self::ZhCn, ContentMoveLabel::Float) => "移到新浮窗".to_owned(),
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
