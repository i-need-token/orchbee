//! A folded Workspace shows one line per Panel. Its child glyphs wrap under their first cell. Where
//! no Panel has a child Agent, its main glyphs share one line instead, and a lone main row is named
//! there as its own row names it. None of it is a target: the line belongs to its row.

use crate::machine_picker::{PanelAgents, SidebarRow, urgency};

pub(super) struct Status<'a> {
    pub(super) rows: u16,
    pub(super) glyphs: Vec<(u16, u16, SidebarRow<'a>)>,
    pub(super) dividers: Vec<(u16, u16)>,
    /// The one glyph is a lone main row's, which the line names after it.
    pub(super) named: bool,
}

pub(super) fn layout<'a>(
    groups: Vec<PanelAgents<'a>>,
    include_main: bool,
    width: u16,
) -> Status<'a> {
    let mut status = Status {
        rows: 0,
        glyphs: Vec::new(),
        dividers: Vec::new(),
        named: false,
    };
    if width == 0 || groups.is_empty() {
        return status;
    }
    if include_main
        && let [group] = groups.as_slice()
        && group.children.is_empty()
    {
        status.glyphs.push((0, 0, group.main()));
        status.rows = 1;
        status.named = true;
        return status;
    }
    if include_main && groups.iter().all(|group| group.children.is_empty()) {
        let mut column = 0;
        let mut row: u16 = 0;
        for group in &groups {
            if column >= width {
                column = 0;
                row = row.saturating_add(1);
            }
            status.glyphs.push((column, row, group.main()));
            column = column.saturating_add(2);
        }
        status.rows = row.saturating_add(1);
        return status;
    }
    for mut group in groups {
        let mut start = 0;
        let mut row = status.rows;
        if include_main {
            status.glyphs.push((0, row, group.main()));
            if !group.children.is_empty() {
                if width >= 3 {
                    status.dividers.push((1, row));
                    start = 2;
                } else {
                    row = row.saturating_add(1);
                }
            }
        }
        group
            .children
            .sort_by_key(|child| urgency(child.display_state()));
        let mut column = start;
        for child in group.child_rows() {
            if column >= width {
                column = start;
                row = row.saturating_add(1);
            }
            status.glyphs.push((column, row, child));
            column = column.saturating_add(2);
        }
        status.rows = row.saturating_add(1);
    }
    status
}
