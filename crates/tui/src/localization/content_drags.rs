//! Copy for a drag of a content tab or a Panel's title: what a release does where the pointer is,
//! inside the place it outlines, on the place that floats what the drag carries, and on the status
//! line with the way to cancel. The words follow the GUI's.

use super::{Locale, PanelDirection};
use crate::terminal_text::sanitize_terminal_text;

/// What a release of a dragged content or whole Panel does where the pointer is.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ContentDropLabel {
    /// It joins the Panel beneath, named by the title of the content it shows.
    Join(String),
    /// It moves to another place among its own Panel's tabs.
    Reorder,
    /// It becomes a new Panel on that side of the Panel beneath.
    Split(PanelDirection),
    /// It becomes a new Tab of the Area.
    NewTab,
    /// It becomes a new floating window.
    Float,
}

/// What the status line says while such a drag runs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ContentDropHint {
    /// A release lands what the drag carries as the label says.
    Lands(ContentDropLabel),
    /// The pointer is between pinned Tabs, where no new Tab can go.
    Pinned,
    /// A release here changes nothing.
    Nowhere,
}

impl Locale {
    pub(crate) fn content_drop_label(self, label: &ContentDropLabel) -> String {
        let text = match (self, label) {
            (Self::EnUs, ContentDropLabel::Join(name)) => {
                return format!("Join Panel “{}”", sanitize_terminal_text(name));
            }
            (Self::ZhCn, ContentDropLabel::Join(name)) => {
                return format!("并入“{}”面板", sanitize_terminal_text(name));
            }
            (Self::EnUs, ContentDropLabel::Reorder) => "Move here",
            (Self::ZhCn, ContentDropLabel::Reorder) => "移到这里",
            (Self::EnUs, ContentDropLabel::Split(PanelDirection::Left)) => "Split Panel left",
            (Self::EnUs, ContentDropLabel::Split(PanelDirection::Right)) => "Split Panel right",
            (Self::EnUs, ContentDropLabel::Split(PanelDirection::Up)) => "Split Panel up",
            (Self::EnUs, ContentDropLabel::Split(PanelDirection::Down)) => "Split Panel down",
            (Self::ZhCn, ContentDropLabel::Split(PanelDirection::Left)) => "向左拆分面板",
            (Self::ZhCn, ContentDropLabel::Split(PanelDirection::Right)) => "向右拆分面板",
            (Self::ZhCn, ContentDropLabel::Split(PanelDirection::Up)) => "向上拆分面板",
            (Self::ZhCn, ContentDropLabel::Split(PanelDirection::Down)) => "向下拆分面板",
            (Self::EnUs, ContentDropLabel::NewTab) => "Move to a new Tab",
            (Self::ZhCn, ContentDropLabel::NewTab) => "移到新标签页",
            (Self::EnUs, ContentDropLabel::Float) => "Make a floating window",
            (Self::ZhCn, ContentDropLabel::Float) => "放成浮窗",
        };
        text.to_owned()
    }

    pub(crate) fn content_drop_hint(self, hint: &ContentDropHint) -> String {
        match (self, hint) {
            (Self::EnUs, ContentDropHint::Lands(label)) => {
                format!("Release: {} · Esc cancel", self.content_drop_label(label))
            }
            (Self::ZhCn, ContentDropHint::Lands(label)) => {
                format!("松开：{} · Esc 取消", self.content_drop_label(label))
            }
            (Self::EnUs, ContentDropHint::Pinned) => {
                "Can't go between pinned Tabs · Esc cancel".to_owned()
            }
            (Self::ZhCn, ContentDropHint::Pinned) => {
                "不能放在固定的标签页之间 · Esc 取消".to_owned()
            }
            (Self::EnUs, ContentDropHint::Nowhere) => {
                "Release here to cancel · Esc cancel".to_owned()
            }
            (Self::ZhCn, ContentDropHint::Nowhere) => "此处松手取消 · Esc 取消".to_owned(),
        }
    }
}
