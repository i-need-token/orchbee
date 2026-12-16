//! The card a Panel shows in place of a file, which only the GUI's editors open: the file's path,
//! after its title where that says more than the file's name, as a change's does, or its title
//! alone when it names no single file, and the machine it reads from where that differs
//! from its Tab's, marked as every level marks its machine, then a line while another window holds
//! unsaved changes to it. Below them sit its buttons, as every card's do: Open in Desktop, and Copy
//! path while the file names one.
use super::content_card;
use super::machine_marks::Mark;
use super::{HitMapBuilder, Locale, Role, Theme};
use crate::localization::{ContentCardLabel, DesktopButton};
use crate::tui_hit_map::{ContentCardAction, DrawnContentTarget};
use crate::workbench_projection::ClientFile;
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Span},
};

/// What the card paints: the shown file, its machine mark, its Open in Desktop button, whether
/// another window holds unsaved changes to it, and the content its buttons act on.
pub(super) struct Card<'a> {
    pub(super) file: &'a ClientFile,
    pub(super) mark: Option<&'a Mark>,
    pub(super) desktop: DesktopButton,
    pub(super) unsaved: bool,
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
    let file = card.file;
    // A title that says more than the file's name, as a change's or a preview's does, leads its
    // path.
    let title = match file.path() {
        Some(path) if file.label() == file_name(path.as_str()) => path.as_str(),
        Some(_) | None => file.label(),
    };
    let mut spans = vec![Span::styled(title.to_owned(), base)];
    if let Some(mark) = card.mark {
        spans.extend(mark.spans(mark.width(), base, None, theme));
    }
    let mut lines = vec![Line::from(spans)];
    if let Some(path) = file.path().filter(|path| path.as_str() != title) {
        lines.push(Line::styled(
            path.as_str().to_owned(),
            theme.style(Role::TextSecondary),
        ));
    }
    if card.unsaved {
        lines.push(Line::styled(
            card.locale.content_card_unsaved(),
            theme.style(Role::StatusWarning),
        ));
    }
    let open = (
        ContentCardAction::ShowInDesktop,
        ContentCardLabel::OpenInDesktop,
        card.desktop == DesktopButton::Enabled,
    );
    // A file that names no single path has none to copy.
    let copy = file.path().map(|_| {
        (
            ContentCardAction::CopyPath,
            ContentCardLabel::CopyPath,
            true,
        )
    });
    content_card::render(
        frame,
        area,
        content_card::Card {
            lines,
            buttons: std::iter::once(open).chain(copy).collect(),
            desktop: card.desktop,
            target: card.target,
            locale: card.locale,
        },
        theme,
        hits,
    );
}

/// The last component of `path`, under either separator.
fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}
