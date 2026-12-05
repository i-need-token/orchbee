//! Text a search matched: the characters its query matched bold and underlined in the text's own
//! style, as every search's results show them.

use crate::search_match::MatchRange;
use crate::terminal_text::display_width;
use ratatui::style::{Modifier, Style};
use ratatui::text::Span;

/// A piece of a line: its text, the characters a query matched in it, and its style.
pub(super) type Piece<'a> = (&'a str, &'a [MatchRange], Style);

/// A text in `style` within `width` cells with its matched characters bold and underlined, cut
/// with the ellipsis where it does not fit; and the cells it takes.
pub(super) fn highlighted(
    text: &str,
    ranges: &[MatchRange],
    width: usize,
    style: Style,
    ellipsis: &str,
) -> (Vec<Span<'static>>, usize) {
    highlighted_pieces(&[(text, ranges, style)], width, ellipsis)
}

/// Pieces of a line one after another, each as `highlighted` shows a text; the ellipsis that cuts
/// them takes the style of the piece it cuts.
pub(super) fn highlighted_pieces(
    pieces: &[Piece<'_>],
    width: usize,
    ellipsis: &str,
) -> (Vec<Span<'static>>, usize) {
    let whole: usize = pieces.iter().map(|(text, _, _)| display_width(text)).sum();
    let cut = whole > width;
    let limit = if cut {
        width.saturating_sub(display_width(ellipsis))
    } else {
        width
    };
    let mut spans = Vec::new();
    let mut used = 0;
    let mut cut_style = Style::default();
    for &(text, ranges, style) in pieces {
        cut_style = style;
        let marked = style.add_modifier(Modifier::BOLD | Modifier::UNDERLINED);
        let mut run = String::new();
        let mut run_marked = false;
        let mut full = false;
        for (index, character) in text.chars().enumerate() {
            let cells = display_width(character.encode_utf8(&mut [0; 4]));
            if used + cells > limit {
                full = true;
                break;
            }
            let on = ranges.iter().any(|range| range.contains(&index));
            if on != run_marked && !run.is_empty() {
                let style = if run_marked { marked } else { style };
                spans.push(Span::styled(std::mem::take(&mut run), style));
            }
            run_marked = on;
            run.push(character);
            used += cells;
        }
        if !run.is_empty() {
            spans.push(Span::styled(run, if run_marked { marked } else { style }));
        }
        if full {
            break;
        }
    }
    if cut && width >= display_width(ellipsis) {
        spans.push(Span::styled(ellipsis.to_owned(), cut_style));
        used += display_width(ellipsis);
    }
    (spans, used)
}
