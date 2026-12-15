//! Copy for a Panel's contents: the buttons on a file's card.

use super::Locale;

#[derive(Clone, Copy)]
pub(crate) enum ContentCardLabel {
    OpenInDesktop,
    CopyPath,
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
}
