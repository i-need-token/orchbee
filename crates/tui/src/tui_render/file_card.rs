//! The card a Panel shows in place of a file, which only the GUI's editors open: the file's path,
//! or its title when it names no single file, and the machine it reads from where that differs
//! from its Tab's, marked as every level marks its machine.
use super::machine_marks::Mark;
use super::{Role, Theme};
use crate::terminal_text::wrap_text;
use crate::workbench_projection::ClientFile;
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Span, Text},
    widgets::Paragraph,
};

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    file: &ClientFile,
    mark: Option<&Mark>,
    theme: &Theme,
) {
    let base = theme.style(Role::TextPrimary);
    let title = file
        .path()
        .map_or_else(|| file.label(), |path| path.as_str());
    let mut spans = vec![Span::styled(title.to_owned(), base)];
    if let Some(mark) = mark {
        spans.extend(mark.spans(mark.width(), base, None, theme));
    }
    frame.render_widget(
        Paragraph::new(wrap_text(&Text::from(Line::from(spans)), area.width)),
        area,
    );
}
