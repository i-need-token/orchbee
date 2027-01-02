//! The controls that a dialog's own rows may hold: a box, a boolean control that a confirmation
//! shows above its buttons and a form among its fields, and the quiet action that gives a form one
//! more value. The target of each is its marker and whole label.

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
pub(in crate::tui_render) const MARKER: u16 = 4;

/// One box: its label, whether it is ticked and holds the keys, and what a press on it means.
pub(in crate::tui_render) struct ChoiceBox<'a> {
    pub(in crate::tui_render) label: Cow<'a, str>,
    pub(in crate::tui_render) ticked: bool,
    pub(in crate::tui_render) focused: bool,
    /// Whether a person can turn it over.
    pub(in crate::tui_render) offered: bool,
    pub(in crate::tui_render) target: HitTarget,
}

impl ChoiceBox<'_> {
    /// The cells of the marker and the whole label.
    pub(super) fn width(&self) -> usize {
        marked_width(&self.label)
    }

    /// Paints the box over its row `area` and records its target; a label too long for the row is
    /// cut. The cursor rests on the marker while the box holds the keys.
    pub(in crate::tui_render) fn paint(
        &self,
        frame: &mut Frame<'_>,
        area: Rect,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let marked = Marked {
            glyph: "x",
            shown: self.ticked,
            label: &self.label,
            role: Role::TextPrimary,
            focused: self.focused,
            offered: self.offered,
            target: &self.target,
        };
        marked.paint(frame, area, theme, hits);
    }
}

/// A quiet action on a row of its own, `[+] Label`, its glyph where a box has its tick.
pub(in crate::tui_render) struct AddRow<'a> {
    pub(in crate::tui_render) label: Cow<'a, str>,
    pub(in crate::tui_render) focused: bool,
    pub(in crate::tui_render) target: HitTarget,
}

impl AddRow<'_> {
    pub(super) fn width(&self) -> usize {
        marked_width(&self.label)
    }

    pub(super) fn paint(
        &self,
        frame: &mut Frame<'_>,
        area: Rect,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let marked = Marked {
            glyph: "+",
            shown: true,
            label: &self.label,
            role: Role::TextSecondary,
            focused: self.focused,
            offered: true,
            target: &self.target,
        };
        marked.paint(frame, area, theme, hits);
    }
}

fn marked_width(label: &str) -> usize {
    usize::from(MARKER) + display_width(&sanitize_terminal_text(label))
}

/// A label behind a glyph in brackets.
struct Marked<'a> {
    glyph: &'a str,
    shown: bool,
    label: &'a str,
    role: Role,
    focused: bool,
    offered: bool,
    target: &'a HitTarget,
}

impl Marked<'_> {
    fn paint(&self, frame: &mut Frame<'_>, area: Rect, theme: &Theme, hits: &mut HitMapBuilder) {
        let room = area.width.saturating_sub(MARKER);
        if area.height == 0 || room == 0 {
            return;
        }
        let label = truncate_display(
            &sanitize_terminal_text(self.label),
            usize::from(room),
            theme.glyphs.ellipsis,
        );
        let width = u16::try_from(display_width(&label))
            .unwrap_or(room)
            .min(room);
        let rect = Rect::new(area.x, area.y, MARKER + width, 1);
        let availability = if self.offered {
            InteractionAvailability::Enabled
        } else {
            InteractionAvailability::Disabled
        };
        let pointer = pointer_presentation(hits.projected_modal_pointer(
            HitLayer::Overlay,
            rect,
            self.target,
            availability,
        ));
        frame.buffer_mut().set_string(
            rect.x,
            rect.y,
            format!("[ ] {label}"),
            theme.style(self.role),
        );
        let tracks = RowTracks::new(
            RowFocusCue::EnclosingFrame,
            Rect::new(rect.x + MARKER, rect.y, width, 1),
        )
        .with_primary_role(self.role)
        .with_checked(Rect::new(rect.x + 1, rect.y, 1, 1), self.glyph);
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
            if self.shown {
                CheckedState::Checked
            } else {
                CheckedState::Unchecked
            },
            if self.offered {
                Availability::Enabled
            } else {
                Availability::Disabled
            },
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
