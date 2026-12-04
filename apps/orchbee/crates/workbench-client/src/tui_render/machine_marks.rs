//! The `@machine` mark a level writes one blank cell after its title: the machine's name in its
//! color at regular weight, this computer as `@local`. Where a level shows one, and what it is
//! measured against, belongs to `crate::machine_marks`, which also holds the mark's text; this
//! module only words and paints it.

use super::{ClientView, Frame, Locale, Rect, Role, Span, Theme, sidebar_text};
pub(crate) use crate::machine_marks::Mark;
use crate::machine_picker::Choice;
use crate::terminal_text::display_width;
use crate::tui_hit_map::ProjectedPointer;
use orchbee_workbench_protocol::WorkbenchPlacement;
use ratatui::style::{Modifier, Style};

impl Mark {
    /// The mark of `placement`: a saved machine by the name its Workspace rows give it, this
    /// computer as `local` in every language, as the command line names it, and a machine no
    /// longer saved by the start of its identity.
    pub(crate) fn of(view: &ClientView, placement: &WorkbenchPlacement, locale: Locale) -> Self {
        let Some(machine) = placement.machine() else {
            return Self {
                name: WorkbenchPlacement::LOCAL.to_owned(),
                color: None,
            };
        };
        let row = crate::machines::ProfileId::parse(machine.as_str()).and_then(|id| {
            let choice = Choice::Remote(id);
            view.machines.rows.iter().find(|row| row.choice == choice)
        });
        match row {
            Some(row) => Self {
                name: sidebar_text::machine_label(view, row, locale),
                color: view.machines.machine_color(&row.choice),
            },
            None => Self {
                name: machine.as_str().chars().take(8).collect(),
                color: None,
            },
        }
    }

    /// The mark painted in `cells` cells after a title painted in `base`: the blank cell and `@`
    /// stay plain, the name takes its machine's color, and neither is bold. A shorter budget
    /// shortens the name in its middle; under three cells nothing is painted.
    pub(crate) fn spans(
        &self,
        cells: usize,
        base: Style,
        interaction: Option<Role>,
        theme: &Theme,
    ) -> Vec<Span<'static>> {
        let Some(budget) = Self::name_cells(cells) else {
            return Vec::new();
        };
        let plain = base.remove_modifier(Modifier::BOLD);
        let name = sidebar_text::truncate_machine_name(&self.name, budget, theme.glyphs.ellipsis);
        let named = match self.color {
            Some(color) => theme.machine_name_style(color, interaction, plain),
            None => plain,
        };
        vec![Span::styled(" @", plain), Span::styled(name, named)]
    }
}

/// Where a mark painted from `x` on line `y` as `spans` takes a press: its `@` and name, past the
/// blank cell before them; `None` where nothing of the mark is painted.
pub(super) fn clickable(x: u16, y: u16, spans: &[Span<'_>]) -> Option<Rect> {
    let width: usize = spans.iter().map(|span| display_width(&span.content)).sum();
    let width = u16::try_from(width.checked_sub(1)?).ok()?;
    (width > 0).then(|| Rect::new(x.saturating_add(1), y, width, 1))
}

/// A clickable mark's own feedback on `surface`: its cells keep their colors over the pointer's
/// hover or press fill.
pub(super) fn paint_pointer(
    frame: &mut Frame<'_>,
    cells: Rect,
    surface: Role,
    pointer: ProjectedPointer,
    theme: &Theme,
) {
    let fill = match pointer {
        ProjectedPointer::Rest => return,
        ProjectedPointer::Hovered => Role::SurfaceHover,
        ProjectedPointer::Pressed => Role::SurfacePressed,
    };
    let cells = frame.area().intersection(cells);
    for x in cells.x..cells.right() {
        let cell = &mut frame.buffer_mut()[(x, cells.y)];
        cell.set_style(theme.content_on_surface(surface, Some(fill), None, cell.style()));
    }
}
