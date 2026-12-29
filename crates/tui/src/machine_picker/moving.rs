//! The questions a change of machine asks, as the picker shows them: whether a terminal's restart on
//! another machine may stop its program, and whether what is open in a Workspace goes along with it.
//! The Client asks through the machine manager; this module keeps what is shown.
//!
//! A restart's question appears on its own once the Server answers, not under the person's key, so
//! like a command's login notice its Enter and Restart button act only once frames have shown it
//! whole for a second in which no key or paste was dropped. A Workspace's question follows the
//! person's own choice of the machine, so its keys act once a frame has shown it whole. Esc and
//! Cancel act at once: they lose nothing. Otherwise both behave as the close-Workspace confirmation
//! does: the primary button holds the focus, Enter takes its action, Esc cancels. The keys of a
//! Workspace's question also move among its box and buttons.
//! `apps/orchbee/docs/machines.md#change-machine` owns the rules.

use super::Picker;
use crate::client_view::{Binding, KeyCode, KeyEvent, KeyKind, Modifiers};
use crate::confirmation_control::ConfirmationControl;
use crate::machine_change::{Answer, Question};
use orchbee_client_exchange::time::Instant;
use std::time::Duration;

/// How long frames show a restart's question whole, with no key or paste dropped, before Enter or
/// Restart acts.
const ARMING: Duration = Duration::from_secs(1);
const CONFIRM: Binding = Binding::new(KeyCode::Enter, Modifiers::NONE);
const CANCEL: Binding = Binding::new(KeyCode::Esc, Modifiers::NONE);
const NEXT: Binding = Binding::new(KeyCode::Tab, Modifiers::NONE);
const LEFT: Binding = Binding::new(KeyCode::Left, Modifiers::NONE);
const RIGHT: Binding = Binding::new(KeyCode::Right, Modifiers::NONE);
const TURN: Binding = Binding::new(KeyCode::Space, Modifiers::NONE);

/// The question shown, by the token its painted controls carry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MoveConfirmation {
    pub(crate) token: u64,
    pub(crate) question: Question,
    /// The control that holds the keys.
    pub(crate) focus: ConfirmationControl,
    /// The box of a Workspace's question is ticked: what is open goes along.
    pub(crate) along: bool,
    /// The last frame showed the whole question.
    drawn: bool,
    /// The first tick that found it drawn, since it last was not or last dropped a key or paste.
    since: Option<Instant>,
    armed: bool,
}

impl MoveConfirmation {
    /// Whether it holds a box: a Workspace's question does while anything can go along.
    pub(crate) fn boxed(&self) -> bool {
        matches!(&self.question, Question::Workspace(change) if change.offers())
    }

    /// Whether the primary button acts now.
    const fn ready(&self) -> bool {
        match self.question {
            Question::Restart { .. } => self.armed,
            Question::Workspace(_) => self.drawn,
        }
    }

    /// A key or paste went nowhere, or the window changed: its second starts again.
    const fn disarm(&mut self) {
        self.since = None;
        self.armed = false;
    }
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Moving {
    confirmation: Option<MoveConfirmation>,
    tokens: u64,
    /// The person's answer until the machine manager takes it, with the question's token.
    answer: Option<(u64, Answer)>,
}

impl Picker {
    /// Shows `question` over everything but a login; its token comes back with the answer. While a
    /// Workspace's question shows, another one says what the Session told meanwhile, and the box and
    /// the keys stay as the person left them.
    pub fn ask_move(&mut self, question: Question) -> Option<u64> {
        if let Some(shown) = self.moving.confirmation.as_mut()
            && matches!(shown.question, Question::Workspace(_))
            && matches!(question, Question::Workspace(_))
        {
            shown.question = question;
            // The next key waits for the frame that shows it.
            shown.drawn = false;
            if shown.focus == ConfirmationControl::Choice && !shown.boxed() {
                shown.focus = ConfirmationControl::Confirm;
            }
            return Some(shown.token);
        }
        let token = self.moving.tokens.checked_add(1)?;
        self.moving.tokens = token;
        self.moving.answer = None;
        self.moving.confirmation = Some(MoveConfirmation {
            token,
            question,
            focus: ConfirmationControl::Confirm,
            along: true,
            drawn: false,
            since: None,
            armed: false,
        });
        Some(token)
    }

    /// The person's answer to the question with its token, once.
    pub fn take_move_answer(&mut self) -> Option<(u64, Answer)> {
        self.moving.answer.take()
    }

    /// Whether the question is shown.
    pub const fn move_shown(&self) -> bool {
        self.moving.confirmation.is_some()
    }

    pub(crate) const fn move_confirmation(&self) -> Option<&MoveConfirmation> {
        self.moving.confirmation.as_ref()
    }

    /// Arms a question frames showed whole for a second.
    pub fn tick_move(&mut self, now: Instant) {
        if let Some(confirmation) = self.moving.confirmation.as_mut() {
            if confirmation.drawn {
                let since = *confirmation.since.get_or_insert(now);
                confirmation.armed = now.saturating_duration_since(since) >= ARMING;
            } else {
                confirmation.disarm();
            }
        }
    }

    /// Turns the box over, or answers with a button; the primary one acts only once it is ready.
    fn press_move(&mut self, control: ConfirmationControl) {
        let Some(confirmation) = self.moving.confirmation.as_mut() else {
            return;
        };
        let answer = match control {
            ConfirmationControl::Choice => {
                if confirmation.boxed() {
                    confirmation.along = !confirmation.along;
                }
                return;
            }
            ConfirmationControl::Cancel => Answer::Cancel,
            ConfirmationControl::Confirm if confirmation.ready() => Answer::Confirm {
                along: confirmation.along && confirmation.boxed(),
            },
            ConfirmationControl::Confirm => return,
        };
        self.moving.answer = Some((confirmation.token, answer));
        self.moving.confirmation = None;
    }

    /// Routes a key to the shown question, which takes any Esc; false when none is shown. A
    /// restart's question also takes an armed Enter and starts its second again for every other key.
    pub(crate) fn move_key(&mut self, key: KeyEvent) -> bool {
        let Some(confirmation) = self.moving.confirmation.as_mut() else {
            return false;
        };
        if key.kind == KeyKind::Release {
            return true;
        }
        if CANCEL.matches(key) {
            self.press_move(ConfirmationControl::Cancel);
        } else if matches!(confirmation.question, Question::Workspace(_)) {
            self.workspace_move_key(key);
        } else if CONFIRM.matches(key) && confirmation.armed {
            self.press_move(ConfirmationControl::Confirm);
        } else {
            confirmation.disarm();
        }
        true
    }

    /// A key of a Workspace's question once a frame has shown it: Enter takes the action of the
    /// control that holds the keys, `Tab`, `←` and `→` move them, and Space turns the box over.
    fn workspace_move_key(&mut self, key: KeyEvent) {
        let Some(confirmation) = self
            .moving
            .confirmation
            .as_mut()
            .filter(|confirmation| confirmation.drawn)
        else {
            return;
        };
        let focus = confirmation.focus;
        let moved = if NEXT.matches(key) {
            Some(focus.next(confirmation.boxed()))
        } else if LEFT.matches(key) {
            focus.left()
        } else if RIGHT.matches(key) {
            focus.right()
        } else {
            None
        };
        if let Some(moved) = moved {
            confirmation.focus = moved;
        } else if CONFIRM.matches(key)
            || (TURN.matches(key) && focus == ConfirmationControl::Choice)
        {
            self.press_move(focus);
        }
    }

    /// A paste while the question is shown goes nowhere and starts its second again; otherwise it
    /// is given back.
    pub(crate) fn move_paste(&mut self, text: String) -> Option<String> {
        match self.moving.confirmation.as_mut() {
            Some(confirmation) => {
                confirmation.disarm();
                None
            }
            None => Some(text),
        }
    }

    /// A press on a painted control of the question with `token`; a stale one changes nothing.
    pub(crate) fn move_control(&mut self, token: u64, control: ConfirmationControl) -> bool {
        if self
            .moving
            .confirmation
            .as_ref()
            .is_none_or(|confirmation| confirmation.token != token)
        {
            return false;
        }
        self.press_move(control);
        true
    }

    /// Records whether the frame just painted showed the whole question.
    pub(crate) fn set_move_drawn(&mut self, drawn: bool) {
        if let Some(confirmation) = self.moving.confirmation.as_mut() {
            confirmation.drawn = drawn;
        }
    }

    /// The window changed: the question counts as off screen until a frame shows it whole again.
    pub fn move_undrawn(&mut self) {
        self.set_move_drawn(false);
    }
}

#[cfg(test)]
mod tests;
