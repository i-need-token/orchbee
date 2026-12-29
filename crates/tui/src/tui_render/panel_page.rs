//! The pages that draw their Panel themselves, in place of a terminal or a card, wherever the Panel
//! stands.

use super::page_parts::Painted;
use super::{HitMapBuilder, Theme, processes_page, usage_page};
use ratatui::{Frame, layout::Rect};

pub(super) enum PanelPage<'a> {
    Processes(processes_page::Shows<'a>),
    Usage(usage_page::Shows<'a>),
}

impl PanelPage<'_> {
    /// Paints the page over `area`, whose last column is its scrollbar's.
    pub(super) fn render(
        &self,
        frame: &mut Frame<'_>,
        area: Rect,
        theme: &Theme,
        hits: &mut HitMapBuilder,
        painted: &mut Painted,
    ) {
        match self {
            Self::Processes(shows) => {
                processes_page::render(frame, area, shows, theme, hits, painted);
            }
            Self::Usage(shows) => usage_page::render(frame, area, shows, theme, hits, painted),
        }
    }
}
