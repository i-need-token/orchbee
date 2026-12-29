//! The box a confirmation may hold above its buttons: a boolean control whose target is its marker
//! and whole label. The dialog reserves its row and paints it.

use super::pointer_presentation;
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{HitLayer, HitMapBuilder, HitTarget, InteractionAvailability};
use crate::tui_render::controls::{
    Availability, CheckedState, ControlSurface, CurrentState, FocusState, InteractionState,
    NavigationState, OperationState, RowContentBand, RowFocusCue, RowTracks, paint_row_interaction,
};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, layout::Rect};
use std::borrow::Cow;

/// The cells of the marker, `[ ]` and the blank after it, before the label.
const MARKER: u16 = 4;

/// One box: its label, whether it is ticked and holds the keys, and what a press on it means.
pub(in crate::tui_render) struct ChoiceBox<'a> {
    pub(in crate::tui_render) label: Cow<'a, str>,
    pub(in crate::tui_render) ticked: bool,
    pub(in crate::tui_render) focused: bool,
    pub(in crate::tui_render) target: HitTarget,
}

impl ChoiceBox<'_> {
    /// The cells of the marker and the whole label.
    pub(super) fn width(&self) -> usize {
        usize::from(MARKER) + display_width(&sanitize_terminal_text(&self.label))
    }

    /// Paints the box over its row `area` and records its target; a label too long for the row is
    /// cut. The cursor rests on the marker while the box holds the keys.
    pub(super) fn paint(
        &self,
        frame: &mut Frame<'_>,
        area: Rect,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let room = area.width.saturating_sub(MARKER);
        if area.height == 0 || room == 0 {
            return;
        }
        let label = truncate_display(
            &sanitize_terminal_text(&self.label),
            usize::from(room),
            theme.glyphs.ellipsis,
        );
        let width = u16::try_from(display_width(&label))
            .unwrap_or(room)
            .min(room);
        let rect = Rect::new(area.x, area.y, MARKER + width, 1);
        let availability = InteractionAvailability::Enabled;
        let pointer = pointer_presentation(hits.projected_modal_pointer(
            HitLayer::Overlay,
            rect,
            &self.target,
            availability,
        ));
        frame.buffer_mut().set_string(
            rect.x,
            rect.y,
            format!("[ ] {label}"),
            theme.style(Role::TextPrimary),
        );
        let tracks = RowTracks::new(
            RowFocusCue::EnclosingFrame,
            Rect::new(rect.x + MARKER, rect.y, width, 1),
        )
        .with_primary_role(Role::TextPrimary)
        .with_checked(Rect::new(rect.x + 1, rect.y, 1, 1), "x");
        let bands = [
            RowContentBand::semantic(Rect::new(rect.x, rect.y, 1, 1), Role::TextSecondary),
            RowContentBand::semantic(Rect::new(rect.x + 2, rect.y, 2, 1), Role::TextSecondary),
        ];
        let state = InteractionState::new(
            if self.focused {
                FocusState::Focused
            } else {
                FocusState::Unfocused
            },
            pointer,
            NavigationState::None,
            CurrentState::NotCurrent,
            if self.ticked {
                CheckedState::Checked
            } else {
                CheckedState::Unchecked
            },
            Availability::Enabled,
            OperationState::Idle,
        );
        let painted = paint_row_interaction(
            frame,
            rect,
            tracks,
            &bands,
            ControlSurface::Overlay,
            state,
            theme,
        );
        if painted != Some(rect) {
            return;
        }
        hits.record_modal_control(HitLayer::Overlay, rect, self.target.clone(), availability);
        if self.focused {
            frame.set_cursor_position((rect.x + 1, rect.y));
        }
    }
}
