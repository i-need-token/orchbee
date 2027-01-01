//! Paints the one-time hint on the status line.

use super::{
    Frame, HitMapBuilder, Locale, Rect, Theme,
    closable_line::{self, ClosableLine},
};
use crate::one_time_hint::OneTimeHint;
use crate::tui_hit_map::GlobalChromeAction;
use ratatui::layout::Position;

fn line(hint: OneTimeHint, locale: Locale) -> ClosableLine<'static> {
    ClosableLine {
        words: locale.one_time_hint(hint),
        action: Some((
            locale.one_time_hint_action(hint),
            GlobalChromeAction::OpenHintPage(hint),
        )),
        close: GlobalChromeAction::CloseHint,
    }
}

/// Whether either hint would fit on `row` now, so that one can show at once.
pub(super) fn fits(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    locale: Locale,
    theme: &Theme,
) -> bool {
    [OneTimeHint::DesktopApp, OneTimeHint::Star]
        .into_iter()
        .all(|hint| closable_line::fits(bounds, row, caret, &line(hint, locale), theme))
}

/// Paints `hint` at the end of `row` and returns the cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    hint: OneTimeHint,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    closable_line::render(frame, row, caret, &line(hint, locale), theme, hits)
}
