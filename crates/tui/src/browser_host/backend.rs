//! The browser host's terminal: a screen of cells in memory that follows the page's window, which
//! the shell draws on and the page reads as a cell frame.

use crate::frame::{self, CellFrame};
use crate::graphics_surface_port::NoGraphics;
use crate::host_graphics::WindowDimensions;
use crate::shell_step::ResizableBackend;
use ratatui::backend::{Backend, ClearType, WindowSize};
use ratatui::buffer::{Buffer, Cell};
use ratatui::layout::{Position, Rect, Size};
use std::convert::Infallible;

/// A terminal whose screen is a buffer of cells. Writing to it cannot fail, and it places no
/// image.
pub(super) struct CellBackend {
    screen: Buffer,
    pixels: Size,
    cursor: Position,
    cursor_shown: bool,
    /// A draw flushed since the page last read the screen.
    flushed: bool,
}

impl CellBackend {
    /// A blank screen the size of `dimensions`.
    pub(super) fn new(dimensions: WindowDimensions) -> Self {
        Self {
            screen: Buffer::empty(Rect::new(0, 0, dimensions.columns, dimensions.rows)),
            pixels: Size::new(dimensions.pixel_width, dimensions.pixel_height),
            cursor: Position::ORIGIN,
            cursor_shown: true,
            flushed: false,
        }
    }

    /// Whether a draw flushed since the last call.
    pub(super) fn take_flushed(&mut self) -> bool {
        std::mem::take(&mut self.flushed)
    }

    /// The cells on the screen, with the cursor while it shows.
    pub(super) fn frame(&self) -> CellFrame {
        frame::cells(&self.screen, self.cursor_shown.then_some(self.cursor))
    }

    /// Clears the cells from `start` to `end` in reading order, both included; nothing when either
    /// lies outside the screen.
    fn clear_cells(&mut self, start: Position, end: Position) {
        let area = self.screen.area;
        if !area.contains(start) || !area.contains(end) {
            return;
        }
        let index = |position: Position| {
            usize::from(position.y) * usize::from(area.width) + usize::from(position.x)
        };
        if let Some(cells) = self.screen.content.get_mut(index(start)..=index(end)) {
            cells.iter_mut().for_each(Cell::reset);
        }
    }
}

impl Backend for CellBackend {
    type Error = Infallible;

    fn draw<'a, I>(&mut self, content: I) -> Result<(), Infallible>
    where
        I: Iterator<Item = (u16, u16, &'a Cell)>,
    {
        for (x, y, cell) in content {
            if let Some(target) = self.screen.cell_mut((x, y)) {
                target.clone_from(cell);
            }
        }
        Ok(())
    }

    fn hide_cursor(&mut self) -> Result<(), Infallible> {
        self.cursor_shown = false;
        Ok(())
    }

    fn show_cursor(&mut self) -> Result<(), Infallible> {
        self.cursor_shown = true;
        Ok(())
    }

    fn get_cursor_position(&mut self) -> Result<Position, Infallible> {
        Ok(self.cursor)
    }

    fn set_cursor_position<P: Into<Position>>(&mut self, position: P) -> Result<(), Infallible> {
        self.cursor = position.into();
        Ok(())
    }

    fn clear(&mut self) -> Result<(), Infallible> {
        self.screen.reset();
        Ok(())
    }

    /// Clears as a terminal does, from or to the cursor; a cursor outside the screen clears
    /// nothing but a whole-screen clear.
    fn clear_region(&mut self, clear_type: ClearType) -> Result<(), Infallible> {
        let area = self.screen.area;
        let last_column = area.width.saturating_sub(1);
        let last = Position::new(last_column, area.height.saturating_sub(1));
        let cursor = self.cursor;
        match clear_type {
            ClearType::All => self.screen.reset(),
            ClearType::AfterCursor => self.clear_cells(cursor, last),
            ClearType::BeforeCursor => self.clear_cells(Position::ORIGIN, cursor),
            ClearType::CurrentLine => self.clear_cells(
                Position::new(0, cursor.y),
                Position::new(last_column, cursor.y),
            ),
            ClearType::UntilNewLine => {
                self.clear_cells(cursor, Position::new(last_column, cursor.y));
            }
        }
        Ok(())
    }

    fn size(&self) -> Result<Size, Infallible> {
        Ok(self.screen.area.as_size())
    }

    fn window_size(&mut self) -> Result<WindowSize, Infallible> {
        Ok(WindowSize {
            columns_rows: self.screen.area.as_size(),
            pixels: self.pixels,
        })
    }

    fn flush(&mut self) -> Result<(), Infallible> {
        self.flushed = true;
        Ok(())
    }
}

impl ResizableBackend for CellBackend {
    type Graphics = NoGraphics;

    fn set_window_dimensions(&mut self, dimensions: WindowDimensions) {
        self.screen
            .resize(Rect::new(0, 0, dimensions.columns, dimensions.rows));
        self.pixels = Size::new(dimensions.pixel_width, dimensions.pixel_height);
    }
}
