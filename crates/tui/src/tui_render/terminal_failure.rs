//! Failed launch guidance wraps independently of terminal bytes and retains effective action hints.
use crate::client_view::ClientView;
use crate::localization::{LaunchFailure, Locale};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, layout::Rect, text::Line, widgets::Paragraph};

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    failure: LaunchFailure<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
) {
    let mut lines = Vec::new();
    {
        use crate::client_view::PrefixDesc;
        let style = theme.glyphs.key_labels().style;
        let binding = |desc| view.bindings().labels(desc, style).join(" / ");
        // A folder that kept the terminal from starting is no launch profile's to repair.
        let settings = failure
            .directory
            .is_none()
            .then(|| binding(PrefixDesc::Settings));
        let copy = binding(PrefixDesc::CopyMode);
        lines.extend(
            locale
                .launch_failure_actions(settings.as_deref(), &copy)
                .lines()
                .map(|line| Line::styled(line.to_owned(), theme.style(Role::AccentFocus))),
        );
    }

    lines.extend(
        locale
            .terminal_launch_failure(failure)
            .lines()
            .map(|line| Line::styled(line.to_owned(), theme.style(Role::TextPrimary))),
    );
    frame.render_widget(
        Paragraph::new(crate::terminal_text::wrap_text(
            &ratatui::text::Text::from(lines),
            area.width,
        )),
        area,
    );
}
