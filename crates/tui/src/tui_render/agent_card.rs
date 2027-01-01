//! Paints the card of an Agent's row: all that names the Agent, its state in words with how long it
//! has lasted, and its product's whole name. An eye stands beside each part that rows can show at
//! their end, and its words on the card's lower edge while the pointer is on it. The card stands
//! beside its row, level with it, so the pointer reaches it in one short move.

use super::{
    Frame, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget, Locale, PrimaryContract,
    Rect, Role, Theme, action_menu,
    controls::{
        Availability, ControlSurface, IconActionGlyph, IconActionSpec, PointerPresentation,
        icon_action_rect, render_icon_action,
    },
    sidebar_text,
    tabs::pointer_presentation,
    tooltip,
};
use crate::client_actions::{MenuAction, RowEndPart};
use crate::terminal_text::{display_width, line_display_width, truncate_display};
use crate::tui_hit_map::{AgentCard, GlobalChromeAction, OpenTooltip};
use ratatui::{
    style::Style,
    text::{Line, Span},
    widgets::{Clear, Padding},
};

/// The title never takes more than this many lines.
const TITLE_LINES: usize = 4;
/// Blank cells between a line's words and its eye.
const EYE_GAP: usize = 2;
const EYE_WIDTH: usize = 3;
/// Blank cells between what a line is about and what it says.
const LABEL_GAP: &str = "  ";
/// A rule cell and a blank stand at each end of the words on the lower edge, one cell of each
/// beyond the card's text.
const EDGE_COLUMNS: usize = 2;

/// One line under the title, and the part it can show at the end of every row.
struct Said {
    line: Line<'static>,
    part: Option<RowEndPart>,
}

fn words(part: RowEndPart, card: &AgentCard, locale: Locale) -> &'static str {
    MenuAction::SidebarRowEnd {
        part,
        shown: card.end.shows(part),
    }
    .title(locale)
}

fn said(
    card: &AgentCard,
    working_frame: usize,
    room: usize,
    locale: Locale,
    theme: &Theme,
) -> [Said; 2] {
    let on_card = |role: Role, style: Style| {
        theme.content_on_surface(Role::SurfaceOverlay, None, Some(role), style)
    };
    let text = |role: Role| on_card(role, theme.style(role));
    let ellipsis = theme.glyphs.ellipsis;
    let (state_role, state_style) = if card.connected {
        (
            Theme::agent_role(card.state),
            theme.agent_style(card.state, working_frame),
        )
    } else {
        (Role::TextMuted, theme.style(Role::TextMuted))
    };
    let glyph = sidebar_text::state_glyph(card.state, theme, working_frame);
    let lasted = card.lasted.as_ref().map_or_else(String::new, |lasted| {
        format!(" {} {lasted}", theme.glyphs.middle_dot)
    });
    let word_room = room
        .saturating_sub(EYE_GAP + EYE_WIDTH + display_width(glyph) + 1 + display_width(&lasted));
    let label = locale.agent_card_product();
    let product_room =
        room.saturating_sub(EYE_GAP + EYE_WIDTH + display_width(label) + display_width(LABEL_GAP));
    [
        Said {
            line: Line::from(vec![
                Span::styled(glyph, on_card(state_role, state_style)),
                Span::raw(" "),
                Span::styled(
                    truncate_display(&card.state_word, word_room, ellipsis),
                    text(Role::TextSecondary),
                ),
                Span::styled(lasted, text(Role::TextSecondary)),
            ]),
            part: card.timed.then_some(RowEndPart::Time),
        },
        Said {
            line: Line::from(vec![
                Span::styled(label, text(Role::TextMuted)),
                Span::raw(LABEL_GAP),
                Span::styled(
                    truncate_display(&card.product, product_room, ellipsis),
                    text(Role::TextSecondary),
                ),
            ]),
            part: Some(RowEndPart::Agent),
        },
    ]
}

/// Beside the row, its title level with the row's first line, moved up where the screen or a
/// floating status ends below it; with no room there, where a tooltip of the row would stand.
fn place(
    screen: Rect,
    row: Rect,
    pointer: (u16, u16),
    size: (u16, u16),
    avoid: &[Rect],
) -> Option<Rect> {
    let (width, height) = size;
    let x = row.right().saturating_add(1);
    let level = row
        .y
        .saturating_sub(1)
        .min(screen.bottom().checked_sub(height)?);
    let highest = (row.y + 1).saturating_sub(height).max(screen.y);
    (highest..=level)
        .rev()
        .map(|y| Rect::new(x, y, width, height))
        .find(|card| {
            screen.intersection(*card) == *card && !avoid.iter().any(|kept| kept.intersects(*card))
        })
        .or_else(|| tooltip::place(screen, row, pointer, size, avoid))
}

/// Paints the card on the whole screen, records its eyes and returns the box it covers, or nothing
/// where it fits nowhere clear of `avoid`.
#[expect(
    clippy::too_many_arguments,
    reason = "the card takes its row's content, its surroundings and the frame it paints"
)]
pub(super) fn paint(
    frame: &mut Frame<'_>,
    open: &OpenTooltip,
    card: &AgentCard,
    working_frame: usize,
    avoid: &[Rect],
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let screen = frame.area();
    let room = tooltip::room(screen)?;
    let title = tooltip::text_lines(&card.title, room, TITLE_LINES, theme);
    let said = said(card, working_frame, room, locale, theme);
    // The words of an eye take their room from the start, so the card keeps its width as they come
    // and go.
    let edge = RowEndPart::ALL
        .into_iter()
        .map(|part| display_width(words(part, card, locale)) + EDGE_COLUMNS);
    let text_width = title
        .iter()
        .map(|line| display_width(line))
        .chain(
            said.iter()
                .map(|said| line_display_width(&said.line) + EYE_GAP + EYE_WIDTH),
        )
        .chain(edge)
        .max()?
        .min(room);
    let size = (
        u16::try_from(text_width + tooltip::FRAME_COLUMNS).ok()?,
        u16::try_from(title.len() + said.len() + tooltip::FRAME_ROWS).ok()?,
    );
    let area = place(screen, open.target, open.pointer, size, avoid)?;
    super::clear_crossing_wide_cells(frame, area);
    frame.render_widget(Clear, area);
    frame.render_widget(super::overlay_surface(theme, Padding::horizontal(1)), area);
    hits.start_card(area);
    let text = Rect::new(area.x + 2, area.y + 1, area.width - 4, area.height - 2);
    let title_style = theme.content_on_surface(
        Role::SurfaceOverlay,
        None,
        Some(Role::TextPrimary),
        theme.style(Role::TextPrimary),
    );
    let rows = title
        .into_iter()
        .map(|line| Said {
            line: Line::styled(line, title_style),
            part: None,
        })
        .chain(said);
    let mut pointed = None;
    for (y, said) in (text.y..text.bottom()).zip(rows) {
        frame
            .buffer_mut()
            .set_line(text.x, y, &said.line, text.width);
        let Some(part) = said.part else {
            continue;
        };
        let offered = Rect::new(text.right().saturating_sub(EYE_WIDTH as u16), y, 3, 1);
        let Some(eye) = icon_action_rect(screen, offered) else {
            continue;
        };
        let target = InteractionTarget::GlobalChrome(GlobalChromeAction::SidebarRowEnd(part));
        let interaction = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
        let pointer = pointer_presentation(hits.projected_pointer(
            HitLayer::Status,
            eye,
            eye,
            &target,
            interaction,
        ));
        if pointer != PointerPresentation::Rest {
            pointed = Some(part);
        }
        let glyph = if card.end.shows(part) {
            IconActionGlyph::Shown
        } else {
            IconActionGlyph::Hidden
        };
        let spec = IconActionSpec::new(
            glyph,
            ControlSurface::Overlay,
            Availability::Enabled,
            pointer,
        );
        if render_icon_action(frame, eye, spec, theme) == Some(eye) {
            hits.record_interaction(HitLayer::Status, eye, eye, target, interaction);
        }
    }
    if let Some(part) = pointed {
        action_menu::paint_edge_reason(frame, area, words(part, card, locale), theme);
    }
    Some(area)
}
