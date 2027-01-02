//! The questions before a Tab, several Tabs, a Panel, a child terminal or a content closes, as the
//! person answers them: the keys and presses of their controls, their box "Don't ask again", and
//! the setting a ticked box turns off once the close it was given with is on its way. What a
//! question names, and the close itself, stay with their owners.

use super::{WorkbenchClientUi, WorkbenchClientView};
use crate::client_view::{ClientAction, ClientKey};
use crate::confirmation_control::{CloseControls, ConfirmationControl};
use crate::workbench_state::{CloseConfirmationToken, PanelCloseConfirmationToken};

/// One question, by the token of its confirmation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum CloseQuestion {
    Tab(CloseConfirmationToken),
    Panel(PanelCloseConfirmationToken),
}

/// What the person did to a question: a key, or a press on one of its painted controls.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum CloseAnswer {
    Key(ClientKey),
    Press(ConfirmationControl),
}

/// The controls of the question that opened last, as the person left them.
#[derive(Default)]
pub(super) struct OpenCloseQuestion {
    question: Option<CloseQuestion>,
    controls: CloseControls,
    /// Whether the last frame had room for the box; one it did not show takes no key.
    box_shown: bool,
}

impl OpenCloseQuestion {
    fn controls(&self, question: CloseQuestion) -> CloseControls {
        if self.question == Some(question) {
            self.controls
        } else {
            CloseControls::default()
        }
    }

    /// The control whose action `key` takes. In a question that offers a box `Tab`, `←` and `→`
    /// move the keys among the controls in sight and `Space` turns the box over; in any other only
    /// `Enter` does something.
    fn key(&mut self, question: CloseQuestion, key: ClientKey) -> Option<ConfirmationControl> {
        let offered = self.controls(question);
        let shown = if self.box_shown {
            offered
        } else {
            offered.without_box()
        };
        let focus = shown.focus;
        let moved = match key {
            ClientKey::Enter => return Some(focus),
            _ if offered.stop_asking.is_none() => None,
            ClientKey::Plain(' ') if focus == ConfirmationControl::Choice => return Some(focus),
            ClientKey::Tab => Some(focus.next(self.box_shown)),
            ClientKey::Left => focus.left(),
            ClientKey::Right => focus.right(),
            _ => None,
        };
        if let Some(moved) = moved {
            self.controls.focus = moved;
        }
        None
    }

    fn turn_over(&mut self, question: CloseQuestion) {
        if self.question == Some(question)
            && let Some(ticked) = &mut self.controls.stop_asking
        {
            *ticked = !*ticked;
        }
    }

    /// Records whether the frame just painted showed the box.
    pub(super) const fn set_box_shown(&mut self, shown: bool) {
        self.box_shown = shown;
    }
}

impl WorkbenchClientView<'_> {
    pub(super) fn close_controls(&self, question: CloseQuestion) -> CloseControls {
        self.close_question
            .map_or_else(CloseControls::default, |open| open.controls(question))
    }
}

impl WorkbenchClientUi {
    /// `question` just opened. It offers its box while that could keep its word, and the Server
    /// first decides whether the question is asked at all.
    pub(super) fn begin_close_question(&mut self, question: CloseQuestion) {
        self.close_question = OpenCloseQuestion {
            question: Some(question),
            controls: CloseControls {
                stop_asking: self.settings.editor.can_stop_asking().then_some(false),
                ..CloseControls::default()
            },
            box_shown: false,
        };
        self.begin_idle_close(question);
    }

    /// Whether a frame presented `question`; `None` while it is not the open one.
    pub(super) fn close_question_interactive(&self, question: CloseQuestion) -> Option<bool> {
        let view = self.state.as_ref()?.view();
        match question {
            CloseQuestion::Tab(token) => view
                .close_confirmation()
                .filter(|prompt| prompt.token() == token)
                .map(|prompt| prompt.interactive()),
            CloseQuestion::Panel(token) => view
                .panel_close_confirmation()
                .filter(|prompt| prompt.token() == token)
                .map(|prompt| prompt.interactive()),
        }
    }

    /// The open question owns every key: `Enter` and a press take their control's action, `Esc`
    /// cancels, and a key no control takes is swallowed. Until a frame presented it only `Esc`
    /// acts. A question whose frozen target drifted ends as cancelled, with its notice, before any
    /// key is decided. Returns `false` while `question` is not the open one.
    pub(super) fn answer_close_question(
        &mut self,
        question: CloseQuestion,
        answer: CloseAnswer,
    ) -> bool {
        let Some(interactive) = self.close_question_interactive(question) else {
            return false;
        };
        if !interactive && matches!(answer, CloseAnswer::Press(_)) {
            return true;
        }
        if self
            .state
            .as_mut()
            .is_some_and(|state| state.settle_stale_close_confirmations())
        {
            return true;
        }
        let control = match answer {
            CloseAnswer::Key(ClientKey::Escape) => Some(ConfirmationControl::Cancel),
            CloseAnswer::Key(key) if interactive => self.close_question.key(question, key),
            CloseAnswer::Key(_) => None,
            CloseAnswer::Press(control) => Some(control),
        };
        match (control, question) {
            (None, _) => {}
            (Some(ConfirmationControl::Choice), _) => self.close_question.turn_over(question),
            (Some(ConfirmationControl::Cancel), CloseQuestion::Tab(_)) => {
                self.apply_client_action(ClientAction::CancelClose);
            }
            (Some(ConfirmationControl::Confirm), CloseQuestion::Tab(_)) => {
                self.apply_client_action(ClientAction::ConfirmClose);
            }
            (Some(ConfirmationControl::Cancel), CloseQuestion::Panel(_)) => {
                self.cancel_panel_close();
            }
            (Some(ConfirmationControl::Confirm), CloseQuestion::Panel(_)) => {
                self.confirm_close_decision(question);
            }
        }
        true
    }

    /// The close `question` asked about is on its way: with the box ticked, closing asks no more.
    pub(super) fn settle_close_question(&mut self, question: CloseQuestion) {
        let asked = std::mem::take(&mut self.close_question);
        if asked.controls(question).stop_asking == Some(true) {
            self.stop_asking_before_closing();
        }
    }
}
