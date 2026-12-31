//! Paints the line about the focused terminal's usage-limit notice on the status row. Where the
//! row has no room for the line beside its action, the line stands alone: the menu has the action.

use super::{
    Frame, HitMapBuilder, Locale, Rect, Theme,
    closable_line::{self, ClosableLine},
};
use crate::client_actions::SeenQuotaNotice;
use crate::localization::QuotaResumeLine;
use crate::tui_hit_map::GlobalChromeAction;
use ratatui::layout::Position;

pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    (seen, shown): (&SeenQuotaNotice, QuotaResumeLine<'_>),
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let forms = locale.quota_resume_forms(shown, theme.glyphs.ellipsis);
    let words: Vec<&str> = forms.iter().map(String::as_str).collect();
    let action = shown.choice.map(|ask| {
        (
            locale.quota_resume_action(shown, ask),
            GlobalChromeAction::QuotaResume(seen.clone(), ask),
        )
    });
    let mut line = ClosableLine {
        words: &words,
        action: (action.as_ref()).map(|(label, act)| (label.as_str(), act.clone())),
        close: GlobalChromeAction::CloseQuotaResume(seen.clone()),
    };
    closable_line::render(frame, row, caret, &line, theme, hits).or_else(|| {
        line.action.take()?;
        closable_line::render(frame, row, caret, &line, theme, hits)
    })
}

#[cfg(test)]
mod tests;
