//! Paints the line about the worktrees that a closed Workspace left on the status row.

use super::{
    Frame, HitMapBuilder, Locale, Rect, Theme,
    action_line::{self, ActionLine},
};
use crate::localization::LeftWorktreesAnswer;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::GlobalChromeAction;
use ratatui::layout::Position;

/// Paints the line about what the Workspace of this `name` left at the end of `row` and returns the
/// cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    name: &str,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let forms = locale.left_worktrees_forms(&sanitize_terminal_text(name), theme.glyphs.ellipsis);
    let words: Vec<&str> = forms.iter().map(String::as_str).collect();
    let line = ActionLine {
        words: &words,
        actions: locale
            .left_worktrees_actions()
            .map(|(label, answer)| Some((label, GlobalChromeAction::LeftWorktrees(answer)))),
        close: Some(GlobalChromeAction::LeftWorktrees(LeftWorktreesAnswer::Keep)),
    };
    action_line::render(frame, row, caret, &line, theme, hits)
}
