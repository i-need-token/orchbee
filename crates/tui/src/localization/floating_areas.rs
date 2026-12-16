//! Copy for floating windows: the strip of the one this window shows, its picture-in-picture
//! boxes, the menu rows that merge or close one, and the status mark that stands for them where
//! the window is too small for boxes. The words follow the GUI's.

use super::Locale;
use crate::client_view::PanelDirection;
use crate::terminal_text::sanitize_terminal_text;

/// A row of Move Tab To… that names no Area or Workspace of its own.
#[derive(Clone, Copy)]
pub(crate) enum TabMoveLabel {
    NewArea(PanelDirection),
    Float,
}

impl Locale {
    /// The words of a Move Tab To… row that names no Area or Workspace, as the GUI's list says.
    pub(crate) const fn tab_move_label(self, row: TabMoveLabel) -> &'static str {
        match (self, row) {
            (Self::EnUs, TabMoveLabel::NewArea(PanelDirection::Left)) => "New Area left",
            (Self::ZhCn, TabMoveLabel::NewArea(PanelDirection::Left)) => "新区域（左边）",
            (Self::EnUs, TabMoveLabel::NewArea(PanelDirection::Right)) => "New Area right",
            (Self::ZhCn, TabMoveLabel::NewArea(PanelDirection::Right)) => "新区域（右边）",
            (Self::EnUs, TabMoveLabel::NewArea(PanelDirection::Up)) => "New Area above",
            (Self::ZhCn, TabMoveLabel::NewArea(PanelDirection::Up)) => "新区域（上边）",
            (Self::EnUs, TabMoveLabel::NewArea(PanelDirection::Down)) => "New Area below",
            (Self::ZhCn, TabMoveLabel::NewArea(PanelDirection::Down)) => "新区域（下边）",
            (Self::EnUs, TabMoveLabel::Float) => "New floating window",
            (Self::ZhCn, TabMoveLabel::Float) => "新浮窗",
        }
    }

    /// What leads the strip of the floating window this window shows.
    pub(crate) const fn floating_label(self) -> &'static str {
        match self {
            Self::EnUs => "Floating window",
            Self::ZhCn => "浮窗",
        }
    }

    /// The name of the `[_]` control, which shrinks the floating window to picture-in-picture.
    pub(crate) const fn floating_shrink(self) -> &'static str {
        match self {
            Self::EnUs => "Shrink to Picture in Picture",
            Self::ZhCn => "缩成画中画",
        }
    }

    /// The name of the `[□]` control: it expands the floating window over the whole layout while
    /// `expand`, and returns the expanded window to its box otherwise.
    pub(crate) const fn floating_resize(self, expand: bool) -> &'static str {
        match (self, expand) {
            (Self::EnUs, true) => "Expand",
            (Self::ZhCn, true) => "展开",
            (Self::EnUs, false) => "Restore",
            (Self::ZhCn, false) => "还原",
        }
    }

    /// The close of a floating window holding `contents` contents, which says how many it closes
    /// when it closes more than one.
    pub(crate) fn floating_close(self, contents: usize) -> String {
        match (self, contents) {
            (Self::EnUs, 0 | 1) => "Close Floating Window".to_owned(),
            (Self::ZhCn, 0 | 1) => "关闭浮窗".to_owned(),
            (Self::EnUs, count) => format!("Close Floating Window ({count} Items)"),
            (Self::ZhCn, count) => format!("关闭浮窗（{count} 项）"),
        }
    }

    /// What follows a picture-in-picture's name while its floating window holds `contents`
    /// contents, more than one; it stays whole where the name gives way.
    pub(crate) fn picture_count(self, contents: usize) -> String {
        match self {
            Self::EnUs => format!(" · {contents} items"),
            Self::ZhCn => format!(" 等 {contents} 项"),
        }
    }

    /// The name of a picture-in-picture, which a press restores.
    pub(crate) fn picture_restore(self, name: &str) -> String {
        let name = sanitize_terminal_text(name);
        match self {
            Self::EnUs => format!("Restore {name}"),
            Self::ZhCn => format!("还原 {name}"),
        }
    }

    /// The merge row, which names the Tab the Area of Tabs the layout takes the focus back on
    /// shows; one without a Tab takes the floating window's Tabs as its own.
    pub(crate) fn floating_merge_row(self, area: Option<&str>) -> String {
        match (self, area.map(sanitize_terminal_text)) {
            (Self::EnUs, Some(name)) => format!("Merge into Area “{name}”"),
            (Self::ZhCn, Some(name)) => format!("并入“{name}”区域"),
            (Self::EnUs, None) => "Put back in layout".to_owned(),
            (Self::ZhCn, None) => "放回布局".to_owned(),
        }
    }

    /// The status mark that stands for `count` picture-in-picture floating windows where the
    /// window is too small to show their boxes.
    pub(crate) fn floating_mark(self, count: usize) -> String {
        match (self, count) {
            (Self::EnUs, 1) => "1 floating window".to_owned(),
            (Self::EnUs, count) => format!("{count} floating windows"),
            (Self::ZhCn, count) => format!("{count} 个浮窗"),
        }
    }
}
