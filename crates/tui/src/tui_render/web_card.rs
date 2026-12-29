//! The card a Panel shows in place of a web page, which only Desktop runs: the page's address
//! without its query and fragment, or the path of the file it shows, and the machine its requests
//! leave from unless both it and its Workspace are this computer, marked as every level marks its
//! machine; then the page's title, with the browser profile it uses unless that is the Default one,
//! as Desktop's address bar says it; then a line saying pages show only in Desktop. Below them sit
//! its buttons, as every card's do: Show in Desktop, and Copy URL, which copies the whole address,
//! while the page has one.
use super::content_card;
use super::machine_marks::Mark;
use super::{HitMapBuilder, Locale, Role, Theme};
use crate::localization::{ContentCardLabel, DesktopButton};
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::{ContentCardAction, DrawnContentTarget};
use crate::workbench_projection::ClientWebPage;
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Span},
};

/// What the card paints: the shown page, its machine mark, the name of the browser profile it uses
/// unless that is the Default one, its Show in Desktop button, and the content its buttons act on.
pub(super) struct Card<'a> {
    pub(super) page: &'a ClientWebPage,
    pub(super) mark: Option<&'a Mark>,
    pub(super) profile: Option<&'a str>,
    pub(super) desktop: DesktopButton,
    pub(super) target: DrawnContentTarget,
    pub(super) locale: Locale,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    card: Card<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let base = theme.style(Role::TextPrimary);
    let secondary = theme.style(Role::TextSecondary);
    let page = card.page;
    let address = sanitize_terminal_text(page.address()).into_owned();
    let mut spans = vec![Span::styled(address, base)];
    if let Some(mark) = card.mark {
        spans.extend(mark.spans(mark.width(), base, None, theme));
    }
    let mut lines = vec![Line::from(spans)];
    // The page names its own title, which reaches the screen only as plain text.
    let title = sanitize_terminal_text(page.title());
    let about = [
        Some(title.trim().to_owned()).filter(|title| !title.is_empty()),
        card.profile.map(|name| card.locale.web_card_profile(name)),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join(&format!(" {} ", theme.glyphs.middle_dot));
    if !about.is_empty() {
        lines.push(Line::styled(about, secondary));
    }
    lines.push(Line::styled(card.locale.web_card_desktop_only(), secondary));
    let show = (
        ContentCardAction::ShowInDesktop,
        ContentCardLabel::ShowInDesktop,
        card.desktop == DesktopButton::Enabled,
    );
    // A blank page has no address to copy.
    let copy = page
        .url()
        .map(|_| (ContentCardAction::CopyUrl, ContentCardLabel::CopyUrl, true));
    content_card::render(
        frame,
        area,
        content_card::Card {
            lines,
            buttons: std::iter::once(show).chain(copy).collect(),
            desktop: card.desktop,
            target: card.target,
            locale: card.locale,
        },
        theme,
        hits,
    );
}
