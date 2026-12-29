//! What the pages that draw their Panel themselves have in common: where one stands, which of them a
//! frame painted, how their area is cut up, their keys, one of several choices, and a line that is
//! written part by part.

use super::controls::{
    Availability, CheckedState, ControlSurface, CurrentState, FocusState, InteractionState,
    KeyHint, NavigationState, OperationState, PointerPresentation, RowContentBand, RowFocusCue,
    RowTracks, paint_row_interaction, render_key_hints,
};
use super::{HitLayer, HitMapBuilder, Role, Theme};
use crate::terminal_events::keys::Binding;
use crate::terminal_scrollbar::ScrollbarRange;
use crate::terminal_text::{display_width, truncate_display, wrap_text};
use crate::tui_hit_map::{
    DrawnContentTarget, InteractionSpec, InteractionTarget, PrimaryContract, ProjectedPointer,
};
use crate::{processes_page, usage_page};
use orchbee_workbench_protocol::{
    WorkbenchContentId, WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId,
};
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Text},
};

/// The blank column before a row's marker and before the text above the list.
pub(super) const MARGIN: u16 = 1;

/// The cursor's marker and the blank after it.
pub(super) const MARKER: u16 = 2;

/// The blanks between two columns.
pub(super) const GAP: u16 = 2;

/// The fewest rows of a page that names its keys.
pub(super) const KEYS_FROM: u16 = 10;

const PRESS: InteractionSpec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);

/// Where a page stands, and how far a person's input reaches it.
#[derive(Clone, Copy)]
pub(super) struct Place<'a> {
    pub(super) tab: &'a WorkbenchTabId,
    pub(super) panel: &'a WorkbenchPanelId,
    /// The Area of Tabs that holds it, while this window draws that Area without the focus.
    pub(super) area: Option<&'a WorkbenchTerminalContextId>,
    /// Whether its Panel is the one its Area works in.
    pub(super) active: bool,
    /// Whether its Panel holds the keyboard.
    pub(super) focused: bool,
    /// Whether the next key reaches it.
    pub(super) input: bool,
}

impl Place<'_> {
    /// Names the page `content` that stands here for the pointer.
    pub(super) fn page(&self, content: &WorkbenchContentId) -> DrawnContentTarget {
        DrawnContentTarget {
            tab: self.tab.clone(),
            panel: self.panel.clone(),
            content: content.as_str().to_owned(),
        }
    }
}

/// The pages a frame painted so far, each with the cells it took.
#[derive(Default)]
pub(super) struct Painted {
    pub(super) processes: Vec<(Rect, processes_page::Drawn)>,
    pub(super) usage: Vec<(Rect, usage_page::Drawn)>,
}

/// The pages of one kind without the cells they took.
pub(super) fn drawn<Drawn>(pages: Vec<(Rect, Drawn)>) -> Vec<Drawn> {
    pages.into_iter().map(|(_, drawn)| drawn).collect()
}

impl Painted {
    /// Leaves out the pages that a box painted over them covers whole, which nobody sees.
    pub(super) fn cover(&mut self, over: Rect) {
        let seen = |area: Rect| over.intersection(area) != area;
        self.processes.retain(|(area, _)| seen(*area));
        self.usage.retain(|(area, _)| seen(*area));
    }
}

/// Takes the last `height` rows of `area`.
pub(super) fn take_last(area: &mut Rect, height: u16) -> Rect {
    let height = height.min(area.height);
    area.height -= height;
    Rect::new(area.x, area.bottom(), area.width, height)
}

/// Takes the first `height` rows of `area`.
pub(super) fn take(area: &mut Rect, height: u16) -> Rect {
    let height = height.min(area.height);
    let taken = Rect::new(area.x, area.y, area.width, height);
    area.y += height;
    area.height -= height;
    taken
}

pub(super) fn cells(text: &str) -> u16 {
    u16::try_from(display_width(text)).unwrap_or(u16::MAX)
}

/// `text` in `role`, wrapped to `width`.
pub(super) fn wrapped(text: String, role: Role, width: u16, theme: &Theme) -> Vec<Line<'static>> {
    let style = theme.style(role);
    wrap_text(&Text::styled(text, style), width)
        .lines
        .into_iter()
        .map(|line| line.style(style))
        .collect()
}

/// What the pointer does over `rect`, which takes a press for `target`.
pub(super) fn pointer(
    hits: &HitMapBuilder,
    rect: Rect,
    target: &InteractionTarget,
) -> PointerPresentation {
    match hits.projected_pointer(HitLayer::Foreground, rect, rect, target, PRESS) {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}

/// Takes presses on `rect` for `target`.
pub(super) fn record_press(hits: &mut HitMapBuilder, rect: Rect, target: InteractionTarget) {
    hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
}

/// The keys worth naming now, on the page's last row, as many of them as fit whole. The row stays
/// the page's own while the keyboard is elsewhere, so that the list keeps its size as the focus
/// comes and goes.
pub(super) fn key_hints(
    frame: &mut Frame<'_>,
    row: Rect,
    hints: impl Iterator<Item = (Binding, &'static str)>,
    theme: &Theme,
) {
    let labels = theme.glyphs.key_labels();
    let hints: Vec<_> = hints
        .map(|(binding, label)| (labels.label(&binding), label))
        .collect();
    let hints: Vec<_> = hints
        .iter()
        .map(|(key, label)| KeyHint::new(key, label))
        .collect();
    let width = row.width.saturating_sub(2 * MARGIN);
    let _painted = render_key_hints(
        frame,
        Rect::new(row.x + MARGIN, row.y, width, row.height),
        &hints,
        theme,
    );
}

/// The scrollbar of `rows` rows, which `area` shows from `offset` on, in the last column of `panel`.
pub(super) fn scrollbar(
    frame: &mut Frame<'_>,
    (panel, area): (Rect, Rect),
    (rows, offset): (usize, usize),
    focused: bool,
    theme: &Theme,
) {
    let track = Rect::new(panel.right() - 1, area.y, 1, area.height);
    if track.is_empty() {
        return;
    }
    let range = u32::try_from(rows.saturating_sub(usize::from(area.height)))
        .ok()
        .and_then(|maximum| {
            ScrollbarRange::new(u32::from(area.height), maximum, u32::try_from(offset).ok()?)
        });
    super::scrollbar::paint(frame, track, Role::SurfaceCanvas, range, focused, theme);
}

/// One of several choices that stand side by side: its name with a blank on either side in `rect`,
/// the current one standing out.
pub(super) fn choice(
    frame: &mut Frame<'_>,
    rect: Rect,
    (name, current): (&str, bool),
    target: InteractionTarget,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let pointer = if current {
        PointerPresentation::Rest
    } else {
        pointer(hits, rect, &target)
    };
    let role = if current || pointer != PointerPresentation::Rest {
        Role::TextPrimary
    } else {
        Role::TextSecondary
    };
    let label = Rect::new(rect.x + 1, rect.y, rect.width.saturating_sub(2), 1);
    frame
        .buffer_mut()
        .set_string(label.x, label.y, name, theme.style(role));
    let state = InteractionState::new(
        FocusState::Unfocused,
        pointer,
        NavigationState::None,
        if current {
            CurrentState::Current
        } else {
            CurrentState::NotCurrent
        },
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    );
    if paint_row_interaction(
        frame,
        rect,
        RowTracks::new(RowFocusCue::EnclosingFrame, label).with_primary_role(role),
        &[],
        ControlSurface::Canvas,
        state,
        theme,
    )
    .is_some()
    {
        record_press(hits, rect, target);
    }
}

/// A part of a row: its first cell and its width; no width leaves it out.
#[derive(Clone, Copy, Debug, Default)]
pub(super) struct Column {
    pub(super) x: u16,
    pub(super) width: u16,
}

impl Column {
    /// From `x` up to `end`.
    pub(super) const fn between(x: u16, end: u16) -> Self {
        Self {
            x,
            width: end.saturating_sub(x),
        }
    }

    pub(super) const fn right(self) -> u16 {
        self.x + self.width
    }
}

/// One line while its cells are written, with the ink each part keeps under the pointer and the
/// cursor.
pub(super) struct Cells<'a, 'f> {
    pub(super) frame: &'a mut Frame<'f>,
    pub(super) row: Rect,
    /// The surface the line will lie on, which a machine's color has to stand out from.
    pub(super) surface: Option<Role>,
    /// Where the parts end, short of what stands at the line's end.
    pub(super) end: u16,
    pub(super) bands: Vec<RowContentBand>,
    /// The first part, which the row is found by.
    pub(super) primary: Option<(Rect, Role)>,
    pub(super) theme: &'a Theme,
}

impl<'a, 'f> Cells<'a, 'f> {
    /// Writes in `row`, up to `end` cells from its start.
    pub(super) fn new(
        frame: &'a mut Frame<'f>,
        row: Rect,
        end: u16,
        surface: Option<Role>,
        theme: &'a Theme,
    ) -> Self {
        Self {
            frame,
            row,
            surface,
            end,
            bands: Vec::new(),
            primary: None,
            theme,
        }
    }

    /// Writes `text` within `column` and returns the cell after it.
    pub(super) fn write(&mut self, column: Column, text: &str, role: Role) -> u16 {
        let width = column.width.min(self.end.saturating_sub(column.x));
        let shown = truncate_display(text, usize::from(width), self.theme.glyphs.ellipsis);
        let rect = Rect::new(self.row.x + column.x, self.row.y, cells(&shown), 1);
        if rect.width == 0 || self.row.intersection(rect) != rect {
            return column.x;
        }
        self.frame
            .buffer_mut()
            .set_string(rect.x, rect.y, shown, self.theme.style(role));
        if self.primary.is_none() {
            self.primary = Some((rect, role));
        } else {
            self.bands.push(RowContentBand::semantic(rect, role));
        }
        column.x + rect.width
    }

    /// Writes `text` whole at the column's end, or not at all.
    pub(super) fn write_right(&mut self, column: Column, text: &str, role: Role) {
        let width = cells(text);
        if width <= column.width && column.right() <= self.end {
            let x = column.right() - width;
            self.write(Column { x, width }, text, role);
        }
    }

    /// Writes `line` from `x` on, whose colors say something of their own, and returns the cell
    /// after it.
    pub(super) fn write_colored(&mut self, x: u16, line: &Line<'_>) -> u16 {
        let taken = u16::try_from(line.width()).unwrap_or(u16::MAX);
        let rect = Rect::new(self.row.x + x, self.row.y, taken, 1);
        if taken == 0 || self.row.intersection(rect) != rect {
            return x;
        }
        self.frame
            .buffer_mut()
            .set_line(rect.x, rect.y, line, rect.width);
        self.bands.push(RowContentBand::explicit(rect));
        x + taken
    }
}
