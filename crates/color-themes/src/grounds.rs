//! What each part of the GUI's window lies on: the grounds a theme names, and for each one it leaves out
//! the rule that derives it. The README's table of grounds is the authority for each rule. The TUI has
//! one chrome for all of them and reads none of this.

use crate::{Rgb, Roles, Theme, contrast, roles};

/// A fill of more contrast than this to what it lies on is no quiet one.
const QUIET: f64 = 1.3;
/// The share of the body text in a quiet fill that no color of the theme's own serves as.
const QUIET_WASH: u8 = 5;

/// What a part of the window is filled with.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Fill {
    /// One color, whatever lies below it.
    Solid(Rgb),
    /// So many percent of the body text over what lies below it.
    Wash(u8),
}

/// The grounds of a window under one theme.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Grounds {
    /// What the panels lie on, with the rows of Tabs above them.
    pub ground: Rgb,
    /// The narrow bar at the window's edge.
    pub rail: Rgb,
    /// The list beside the narrow bar.
    pub sidebar: Rgb,
    /// What is current on any of the three: a row of the list, the Tab in front.
    pub current: Rgb,
    /// A quiet fill set into a panel, a card or a menu.
    pub subtle: Fill,
    /// The sheet a conversation lies on.
    pub conversation: Rgb,
    /// The bubble of what the person wrote, on the conversation's sheet.
    pub message: Fill,
    /// The box the person writes in.
    pub composer: Rgb,
    /// Blocks of code, output and changed files inside an answer, on the conversation's sheet.
    pub code: Fill,
    /// Whether the narrow bar and the list beside it are told apart by their colors, without a line.
    pub rail_apart: bool,
    /// Whether the panels lie on a ground of nearly their own color, so that their edges part them.
    pub flat: bool,
}

impl Grounds {
    /// The grounds of `theme`, whose colors resolve to `roles`.
    #[must_use]
    pub fn resolve(theme: &Theme, roles: &Roles) -> Self {
        let ink = roles.text_primary;
        let shell = theme.shell();
        let canvas = roles.surface_canvas;
        // A port paints its panels in its chrome and its ground as a wash over them.
        let ground = shell.map_or_else(
            || roles::srgb_composite(ink, roles.surface_chrome, QUIET_WASH),
            |shell| shell.ground,
        );
        // The ground also fills quietly where it is told from a panel and from the raised place, and
        // stays close to both.
        let quiet = shell.is_some()
            && [canvas, roles.surface_overlay].into_iter().all(|surface| {
                let step = contrast::ratio(ground, surface);
                (contrast::APART..=QUIET).contains(&step)
            });
        let subtle = if quiet {
            Fill::Solid(ground)
        } else {
            Fill::Wash(QUIET_WASH)
        };
        let rail = shell.and_then(|shell| shell.rail).unwrap_or(ground);
        let sidebar = shell.and_then(|shell| shell.sidebar).unwrap_or(ground);
        let conversation = theme.conversation();
        Self {
            ground,
            rail,
            sidebar,
            current: roles::current_place(theme, ink).unwrap_or(roles.surface_overlay),
            subtle,
            conversation: conversation.background.unwrap_or(canvas),
            message: conversation.message.map_or(subtle, Fill::Solid),
            composer: conversation.composer.unwrap_or(roles.surface_overlay),
            code: conversation.code.map_or(subtle, Fill::Solid),
            rail_apart: contrast::ratio(rail, sidebar) >= contrast::APART,
            flat: shell.is_some() && contrast::ratio(ground, canvas) < contrast::APART,
        }
    }
}
