//! Paints the line about the focused terminal's usage limit on the status row.

use super::{
    Frame, HitMapBuilder, Locale, Rect, Theme,
    action_line::{self, ActionLine},
};
use crate::localization::QuotaResumeLine;
use crate::tui_hit_map::GlobalChromeAction;
use orchbee_workbench_protocol::QuotaResumeChoice;
use ratatui::layout::Position;

/// Paints `line` at the end of `row` and returns the cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    line: QuotaResumeLine<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let forms = locale.quota_resume_forms(line, theme.glyphs.ellipsis);
    let mut words: Vec<&str> = forms.iter().map(String::as_str).collect();
    let choice = line.choice();
    // A line about what will be sent has no way out but its action: nobody hides that.
    let sends = choice == QuotaResumeChoice::Decline;
    let whole = ActionLine {
        words: &words,
        actions: [
            Some((
                locale.quota_resume_action(line.resume.state),
                GlobalChromeAction::QuotaResume(choice),
            )),
            None,
        ],
        close: (!sends).then_some(GlobalChromeAction::QuotaResume(QuotaResumeChoice::Hide)),
    };
    let painted = action_line::render(frame, row, caret, &whole, theme, hits);
    if painted.is_some() || !sends {
        return painted;
    }
    // On a short row it gives up its action, which the action menu has too, before what is sent.
    let lead = locale.quota_resume_lead(line);
    words.push(&lead);
    let told = ActionLine {
        words: &words,
        actions: [None; 2],
        close: None,
    };
    action_line::render(frame, row, caret, &told, theme, hits)
}

#[cfg(test)]
mod tests;
