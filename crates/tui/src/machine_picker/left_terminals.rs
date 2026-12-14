//! The list of the terminals the Session's moves left on older Terminal Hosts, as the picker shows
//! it: each terminal by the name the sidebar shows, with Go to and Restart on its row, then
//! Restart All and Close. The Client hands the rows over through the machine manager, which hands
//! back what the person chose; this module keeps only what is shown and where the keyboard is.
//!
//! It opens with the focus on Close, so Enter restarts nothing by accident. `Tab` and `Shift+Tab`
//! move through every enabled button in reading order, `↑` and `↓` to the same button of the row
//! above or below, Enter takes the focused button's action, `a` is Restart All, and Esc, Close,
//! `[x]` and a press outside close the list: a restart already asked for goes on. Rows that do not
//! fit scroll: the wheel moves them without moving the focus, and the focus brings its row into
//! view.
//! `apps/orchbee/docs/native-action-menus.md#interaction` owns the rules.

use super::Picker;
use crate::client_view::{Binding, KeyCode, KeyEvent, KeyKind, Modifiers};
use crate::machine_change::{LeftIntent, LeftList, LeftRestart, LeftRow};
use orchbee_workbench_protocol::TerminalId;
use std::collections::VecDeque;

const ACTIVATE: Binding = Binding::new(KeyCode::Enter, Modifiers::NONE);
const CLOSE: Binding = Binding::new(KeyCode::Esc, Modifiers::NONE);
const RESTART_ALL: Binding = Binding::new(KeyCode::Char('a'), Modifiers::NONE);
const NEXT: Binding = Binding::new(KeyCode::Tab, Modifiers::NONE);
const PREVIOUS: Binding = Binding::new(KeyCode::Tab, Modifiers::NONE.with_shift());
const UP: Binding = Binding::new(KeyCode::Up, Modifiers::NONE);
const DOWN: Binding = Binding::new(KeyCode::Down, Modifiers::NONE);

/// One button of the list, by what it acts on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LeftControl {
    GoTo(TerminalId),
    Restart(TerminalId),
    RestartAll,
    Close,
}

/// The list shown, by the token its painted controls carry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct LeftTerminalsList {
    pub(crate) token: u64,
    pub(crate) list: LeftList,
    /// The button that holds the keyboard.
    pub(crate) focus: LeftControl,
    /// The last frame showed the whole list; until one does, only Esc acts.
    drawn: bool,
    /// The first row shown.
    pub(crate) top: usize,
    /// How many rows the last frame had room for.
    capacity: usize,
}

impl LeftTerminalsList {
    /// Every button the keyboard can reach, in reading order: each row's Go to, then its Restart
    /// unless it restarts already, then Restart All while it restarts anything, then Close.
    fn stops(&self) -> Vec<LeftControl> {
        let mut stops = Vec::new();
        for row in &self.list.rows {
            stops.push(LeftControl::GoTo(row.terminal.clone()));
            if row.restart != LeftRestart::Restarting {
                stops.push(LeftControl::Restart(row.terminal.clone()));
            }
        }
        if restart_all_enabled(&self.list) {
            stops.push(LeftControl::RestartAll);
        }
        stops.push(LeftControl::Close);
        stops
    }

    /// The row that holds the keyboard, if a row's button does.
    pub(crate) fn focused_row(&self) -> Option<usize> {
        let terminal = match &self.focus {
            LeftControl::GoTo(terminal) | LeftControl::Restart(terminal) => terminal,
            LeftControl::RestartAll | LeftControl::Close => return None,
        };
        self.list
            .rows
            .iter()
            .position(|row| row.terminal == *terminal)
    }

    /// Moves the keyboard `forward` or back through the buttons, wrapping inside the list.
    fn step(&mut self, forward: bool) {
        let stops = self.stops();
        let Some(index) = stops.iter().position(|stop| *stop == self.focus) else {
            self.focus = LeftControl::Close;
            return;
        };
        let next = if forward {
            (index + 1) % stops.len()
        } else {
            (index + stops.len() - 1) % stops.len()
        };
        self.focus = stops[next].clone();
    }

    /// Moves the keyboard to the same button of the row `down` or up from the focused one; from
    /// Restart All or Close, up reaches the last row's Go to.
    fn step_row(&mut self, down: bool) {
        let rows = &self.list.rows;
        let Some(index) = self.focused_row() else {
            if !down && let Some(row) = rows.last() {
                self.focus = LeftControl::GoTo(row.terminal.clone());
            }
            return;
        };
        let Some(row) = (if down {
            rows.get(index + 1)
        } else {
            index.checked_sub(1).and_then(|index| rows.get(index))
        }) else {
            return;
        };
        self.focus = match self.focus {
            LeftControl::Restart(_) if row.restart != LeftRestart::Restarting => {
                LeftControl::Restart(row.terminal.clone())
            }
            _ => LeftControl::GoTo(row.terminal.clone()),
        };
    }

    /// Whether the focused button is still painted and enabled; when it is not, the keyboard goes
    /// to Close.
    fn settle_focus(&mut self) {
        if !self.stops().contains(&self.focus) {
            self.focus = LeftControl::Close;
        }
    }

    /// The furthest the rows can scroll with the last frame's room.
    fn last_top(&self) -> usize {
        self.list.rows.len().saturating_sub(self.capacity)
    }

    /// Scrolls the focused row into view.
    fn reveal_focus(&mut self) {
        let Some(row) = self.focused_row() else {
            return;
        };
        if row < self.top {
            self.top = row;
        } else if self.capacity > 0 && row >= self.top + self.capacity {
            self.top = row + 1 - self.capacity;
        }
    }
}

/// Whether the list offers Restart All: it lists more than one terminal, as a single row's own
/// Restart does all it would.
pub(crate) fn restart_all_offered(list: &LeftList) -> bool {
    list.rows.len() > 1
}

/// Whether Restart All restarts anything: the list offers it and a row is not restarting yet.
pub(crate) fn restart_all_enabled(list: &LeftList) -> bool {
    restart_all_offered(list)
        && list
            .rows
            .iter()
            .any(|row: &LeftRow| row.restart != LeftRestart::Restarting)
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct LeftTerminals {
    shown: Option<LeftTerminalsList>,
    tokens: u64,
    /// What the person chose, in order, until the machine manager takes it.
    intents: VecDeque<LeftIntent>,
}

impl Picker {
    /// Shows the list of `list`'s rows, or brings the shown one up to date: the keyboard stays on
    /// its button while that button is still painted and enabled. True when anything changed.
    pub fn show_left_terminals(&mut self, list: LeftList) -> bool {
        if let Some(shown) = self.left_terminals.shown.as_mut() {
            if shown.list == list {
                return false;
            }
            shown.list = list;
            shown.settle_focus();
            return true;
        }
        let token = self.left_terminals.tokens.wrapping_add(1);
        self.left_terminals.tokens = token;
        self.left_terminals.shown = Some(LeftTerminalsList {
            token,
            list,
            focus: LeftControl::Close,
            drawn: false,
            top: 0,
            capacity: 0,
        });
        true
    }

    /// Closes the list without a choice, as when none is left.
    pub fn close_left_terminals(&mut self) {
        self.left_terminals.shown = None;
    }

    /// Whether the list is shown.
    pub const fn left_terminals_shown(&self) -> bool {
        self.left_terminals.shown.is_some()
    }

    pub(crate) const fn left_terminals(&self) -> Option<&LeftTerminalsList> {
        self.left_terminals.shown.as_ref()
    }

    /// What the person chose in the list, once each, in order.
    pub fn take_left_intent(&mut self) -> Option<LeftIntent> {
        self.left_terminals.intents.pop_front()
    }

    /// Takes the action of `control`. Go to and Close close the list at once; a Restart leaves it
    /// open, and its row says the restart until the Client hands over the next rows.
    fn activate_left(&mut self, control: LeftControl) {
        let Some(shown) = self.left_terminals.shown.as_ref() else {
            return;
        };
        let intent = match control {
            LeftControl::GoTo(terminal) => {
                self.left_terminals.shown = None;
                LeftIntent::GoTo(terminal)
            }
            LeftControl::Restart(terminal) => {
                let restartable =
                    shown.list.rows.iter().any(|row| {
                        row.terminal == terminal && row.restart != LeftRestart::Restarting
                    });
                if !restartable {
                    return;
                }
                LeftIntent::Restart(terminal)
            }
            LeftControl::RestartAll => {
                if !restart_all_enabled(&shown.list) {
                    return;
                }
                LeftIntent::RestartAll
            }
            LeftControl::Close => {
                self.left_terminals.shown = None;
                LeftIntent::Close
            }
        };
        self.left_terminals.intents.push_back(intent);
    }

    /// Routes a key to the shown list, which discards every key it does not take; false when none
    /// is shown.
    pub(crate) fn left_terminals_key(&mut self, key: KeyEvent) -> bool {
        let Some(shown) = self.left_terminals.shown.as_mut() else {
            return false;
        };
        if key.kind == KeyKind::Release {
            return true;
        }
        let control = if CLOSE.matches(key) {
            Some(LeftControl::Close)
        } else if !shown.drawn {
            // A list off screen restarts nothing and goes nowhere.
            None
        } else if ACTIVATE.matches(key) {
            Some(shown.focus.clone())
        } else if RESTART_ALL.matches(key) {
            Some(LeftControl::RestartAll)
        } else {
            if NEXT.matches(key) {
                shown.step(true);
            } else if PREVIOUS.matches(key) {
                shown.step(false);
            } else if UP.matches(key) {
                shown.step_row(false);
            } else if DOWN.matches(key) {
                shown.step_row(true);
            }
            shown.reveal_focus();
            None
        };
        if let Some(control) = control {
            self.activate_left(control);
        }
        true
    }

    /// Records whether the frame just painted showed the whole list, and how many rows it had
    /// room for, from the first it showed.
    pub(crate) fn set_left_terminals_drawn(&mut self, drawn: Option<(usize, usize)>) {
        if let Some(shown) = self.left_terminals.shown.as_mut() {
            shown.drawn = drawn.is_some();
            if let Some((top, capacity)) = drawn {
                shown.top = top;
                shown.capacity = capacity;
            }
        }
    }

    /// The window changed: the list counts as off screen until a frame shows it whole again.
    pub fn left_terminals_undrawn(&mut self) {
        self.set_left_terminals_drawn(None);
    }

    /// Moves the rows of the list painted with `token` from its row `top` by `lines` rows `up` or
    /// down, the focus staying where it is; the rows' new first row, none when nothing moved or the
    /// list has changed since.
    pub(crate) fn scroll_left_terminals(
        &mut self,
        token: u64,
        top: usize,
        up: bool,
        lines: usize,
    ) -> Option<usize> {
        let shown = self.left_terminals.shown.as_mut()?;
        if shown.token != token || shown.top != top || !shown.drawn {
            return None;
        }
        let next = if up {
            top.saturating_sub(lines)
        } else {
            top.saturating_add(lines).min(shown.last_top())
        };
        (next != top).then(|| {
            shown.top = next;
            next
        })
    }

    /// A paste while the list is shown goes nowhere; otherwise it is given back.
    pub(crate) fn left_terminals_paste(&mut self, text: String) -> Option<String> {
        self.left_terminals.shown.is_none().then_some(text)
    }

    /// A painted button of the list with `token`; a stale one changes nothing.
    pub(crate) fn left_terminals_control(&mut self, token: u64, control: LeftControl) -> bool {
        if self
            .left_terminals
            .shown
            .as_ref()
            .is_none_or(|shown| shown.token != token)
        {
            return false;
        }
        self.activate_left(control);
        true
    }
}

#[cfg(test)]
mod tests;
