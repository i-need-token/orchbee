//! The page's own keys, which act while its Panel holds the keyboard and no filter is typed. One
//! table serves dispatch, the hints on the page's last row and the keys a row's menu names.

use orchbee_workbench_protocol::ProcessesView;

use super::Page;
use super::values::{Act, Body, HintLabel, Row, offers};
use crate::terminal_events::keys::{Binding, KeyCode, KeyEvent, Modifiers};

/// What one key asks of the page.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Command {
    Previous,
    Next,
    PagePrevious,
    PageNext,
    First,
    Last,
    /// What a press on the row does.
    Activate,
    /// Opens the row's fold, or its actions when it has none.
    Expand,
    Collapse,
    Menu,
    Filter,
    /// The other category.
    Category,
    /// The next column to order by.
    Sort,
    /// The same column the other way round.
    Reverse,
    /// Connects the machine a notice below the list offers to.
    Connect,
    /// Clears the filter.
    Back,
    SystemBrowser,
    Copy,
    GoToTerminal,
    /// Forwards the service, or ends its forward.
    Forward,
    /// Stops the service, or ends the process.
    End,
}

const fn key(code: KeyCode) -> Binding {
    Binding::new(code, Modifiers::NONE)
}

const BINDINGS: &[(Binding, Command)] = &[
    (key(KeyCode::Up), Command::Previous),
    (key(KeyCode::Down), Command::Next),
    (key(KeyCode::PageUp), Command::PagePrevious),
    (key(KeyCode::PageDown), Command::PageNext),
    (key(KeyCode::Home), Command::First),
    (key(KeyCode::End), Command::Last),
    (key(KeyCode::Enter), Command::Activate),
    (key(KeyCode::Right), Command::Expand),
    (key(KeyCode::Left), Command::Collapse),
    (key(KeyCode::F(2)), Command::Menu),
    (filter_key(), Command::Filter),
    (key(KeyCode::Tab), Command::Category),
    (
        Binding::new(KeyCode::Tab, Modifiers::NONE.with_shift()),
        Command::Category,
    ),
    (key(KeyCode::Char('s')), Command::Sort),
    (
        Binding::new(KeyCode::Char('s'), Modifiers::NONE.with_shift()),
        Command::Reverse,
    ),
    (connect_key(), Command::Connect),
    (key(KeyCode::Esc), Command::Back),
    (key(KeyCode::Char('b')), Command::SystemBrowser),
    (key(KeyCode::Char('c')), Command::Copy),
    (key(KeyCode::Char('g')), Command::GoToTerminal),
    (key(KeyCode::Char('f')), Command::Forward),
    (key(KeyCode::Char('x')), Command::End),
];

/// What `event` asks of the page, if it is one of its keys.
pub(crate) fn command(event: KeyEvent) -> Option<Command> {
    BINDINGS
        .iter()
        .find(|(binding, _)| binding.matches(event))
        .map(|(_, command)| *command)
}

fn binding(command: Command) -> Option<Binding> {
    BINDINGS
        .iter()
        .find(|(_, candidate)| *candidate == command)
        .map(|(binding, _)| *binding)
}

/// The key that starts typing the filter.
pub(crate) const fn filter_key() -> Binding {
    key(KeyCode::Char('/'))
}

/// The key that connects the machine a notice offers to.
pub(crate) const fn connect_key() -> Binding {
    key(KeyCode::Char('r'))
}

/// The key of `act` on a row that offers it.
pub(crate) fn binding_for(act: Act) -> Option<Binding> {
    binding(match act {
        Act::Open => Command::Activate,
        Act::OpenInSystemBrowser => Command::SystemBrowser,
        Act::CopyAddress | Act::CopyCommand => Command::Copy,
        Act::GoToTerminal => Command::GoToTerminal,
        Act::Forward | Act::StopForwarding => Command::Forward,
        Act::Stop | Act::EndProcess => Command::End,
    })
}

impl Command {
    /// What it does to `row`, and whether that can be done now; `None` when the row offers no such
    /// action.
    pub(crate) fn act(self, row: &Row) -> Option<(Act, bool)> {
        offers(row).into_iter().find(|(act, _)| {
            matches!(
                (self, act),
                (Self::SystemBrowser, Act::OpenInSystemBrowser)
                    | (Self::Copy, Act::CopyAddress | Act::CopyCommand)
                    | (Self::GoToTerminal, Act::GoToTerminal)
                    | (Self::Forward, Act::Forward | Act::StopForwarding)
                    | (Self::End, Act::Stop | Act::EndProcess)
            )
        })
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Hint {
    pub(crate) binding: Binding,
    pub(crate) label: HintLabel,
}

/// The keys worth naming now, the ones a person needs first in front.
pub(crate) fn hints(page: &Page) -> Vec<Hint> {
    let hint = |command, label| binding(command).map(|binding| Hint { binding, label });
    if page.draft().is_some() {
        return [
            hint(Command::Activate, HintLabel::KeepFilter),
            hint(Command::Back, HintLabel::ClearFilter),
        ]
        .into_iter()
        .flatten()
        .collect();
    }
    let row = page.selected();
    let first = row.filter(|row| row.presses()).and_then(|row| {
        let label = match (&row.body, page.fold(&row.key)) {
            (_, Some(true)) => HintLabel::Collapse,
            (_, Some(false)) => HintLabel::Expand,
            (Body::Service(_), None) => HintLabel::Act(Act::Open),
            (Body::Other(_), None) => HintLabel::Act(Act::GoToTerminal),
            // The others show their actions, which the key beside them names.
            _ => return None,
        };
        hint(Command::Activate, label)
    });
    let end = row
        .and_then(|row| Command::End.act(row))
        .filter(|(_, available)| *available)
        .and_then(|(act, _)| hint(Command::End, HintLabel::Act(act)));
    let actions = row
        .filter(|row| page.fold(&row.key).is_none() && !offers(row).is_empty())
        .and_then(|_| hint(Command::Expand, HintLabel::Actions));
    let filter = if page.filter().is_empty() {
        hint(Command::Filter, HintLabel::Filter)
    } else {
        hint(Command::Back, HintLabel::ClearFilter)
    };
    let (sort, reverse, other) = match page.view() {
        ProcessesView::Ports => (None, None, ProcessesView::Processes),
        ProcessesView::Processes if page.listed().rows.is_empty() => {
            (None, None, ProcessesView::Ports)
        }
        ProcessesView::Processes => (
            hint(Command::Sort, HintLabel::Sort),
            hint(Command::Reverse, HintLabel::Reverse),
            ProcessesView::Ports,
        ),
    };
    [
        first,
        end,
        actions,
        filter,
        sort,
        hint(Command::Category, HintLabel::Category(other)),
        reverse,
    ]
    .into_iter()
    .flatten()
    .collect()
}
