//! The page's own keys, which act while its Panel holds the keyboard. One table serves dispatch and
//! the hints on the page's last row.

// module-layer: values

use super::count::Split;
use crate::terminal_events::keys::{Binding, KeyCode, KeyEvent, Modifiers};

/// What one key asks of the page.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Command {
    Previous,
    Next,
    /// The list beside, or the point of the curve before.
    Left,
    Right,
    /// Over the curve, the point before or after beside those already pointed at.
    ExtendLeft,
    ExtendRight,
    PagePrevious,
    PageNext,
    First,
    Last,
    /// Narrows the page to what the cursor is at, or widens it again.
    Press,
    /// Takes back the last of what a person chose.
    Back,
    /// The next of the usual times.
    NextTime,
    PreviousTime,
    /// The time before the one shown, as long as it.
    Earlier,
    Later,
    /// The next number.
    Metric,
    /// The next list whose colors the curve has.
    Split,
    /// The next column to order the accounts by.
    Sort,
    /// The same column the other way round.
    Reverse,
    /// All rows of the list the cursor is in, or the first ones again.
    Fold,
    Menu,
}

/// What the page's menu offers.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Act {
    /// Divides the curve by this.
    Divide(Split),
    /// Shows the page in Desktop, where a picture of it can be made.
    ShowInDesktop,
}

/// What a hint says its key does.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum HintLabel {
    /// Counts what the cursor is at, or no longer does.
    Filter,
    Unfilter,
    /// Shows the time of a point, or of an allowance.
    ShowTime,
    /// Several points at once.
    Several,
    Back,
    Time,
    Earlier,
    Metric,
    Split,
    Sort,
    ShowAll,
    ShowFewer,
    Menu,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Hint {
    pub(crate) binding: Binding,
    pub(crate) label: HintLabel,
}

const fn key(code: KeyCode) -> Binding {
    Binding::new(code, Modifiers::NONE)
}

const fn shifted(code: KeyCode) -> Binding {
    Binding::new(code, Modifiers::NONE.with_shift())
}

const BINDINGS: &[(Binding, Command)] = &[
    (key(KeyCode::Up), Command::Previous),
    (key(KeyCode::Down), Command::Next),
    (key(KeyCode::Left), Command::Left),
    (key(KeyCode::Right), Command::Right),
    (shifted(KeyCode::Right), Command::ExtendRight),
    (shifted(KeyCode::Left), Command::ExtendLeft),
    (key(KeyCode::PageUp), Command::PagePrevious),
    (key(KeyCode::PageDown), Command::PageNext),
    (key(KeyCode::Home), Command::First),
    (key(KeyCode::End), Command::Last),
    (key(KeyCode::Enter), Command::Press),
    (key(KeyCode::Char(' ')), Command::Press),
    (key(KeyCode::Esc), Command::Back),
    (key(KeyCode::Tab), Command::NextTime),
    (shifted(KeyCode::Tab), Command::PreviousTime),
    (key(KeyCode::Char(',')), Command::Earlier),
    (key(KeyCode::Char('.')), Command::Later),
    (key(KeyCode::Char('m')), Command::Metric),
    (key(KeyCode::Char('d')), Command::Split),
    (key(KeyCode::Char('s')), Command::Sort),
    (shifted(KeyCode::Char('s')), Command::Reverse),
    (key(KeyCode::Char('a')), Command::Fold),
    (key(KeyCode::F(2)), Command::Menu),
];

/// What `event` asks of the page, if it is one of its keys.
pub(crate) fn command(event: KeyEvent) -> Option<Command> {
    BINDINGS
        .iter()
        .find(|(binding, _)| binding.matches(event))
        .map(|(_, command)| *command)
}

/// The first key of `command` with what it does now.
pub(super) fn hint(command: Command, label: HintLabel) -> Option<Hint> {
    BINDINGS
        .iter()
        .find(|(_, candidate)| *candidate == command)
        .map(|(binding, _)| Hint {
            binding: *binding,
            label,
        })
}
