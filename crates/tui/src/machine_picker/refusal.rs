//! The notice a task refused for a disconnected machine shows, as the picker keeps it: the Client
//! hands the refusal over through the machine manager, and closing the notice is all a person can
//! do with it. It loses nothing, so Enter, Esc, Close, `[x]` and a press outside it close it at
//! once, and a later refusal replaces it. `apps/orchbee/docs/machines.md#disconnected-machines`
//! owns the rules.

use super::Picker;
use crate::client_view::{Binding, KeyCode, KeyEvent, KeyKind, Modifiers};
use crate::machine_refusal::Refusal;

const CLOSE: Binding = Binding::new(KeyCode::Enter, Modifiers::NONE);
const ESCAPE: Binding = Binding::new(KeyCode::Esc, Modifiers::NONE);

/// The notice shown, by the token its painted controls carry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RefusalNotice {
    pub(crate) token: u64,
    pub(crate) refusal: Refusal,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Refusals {
    notice: Option<RefusalNotice>,
    tokens: u64,
}

impl Picker {
    /// Shows `refusal` over everything but a login or a question, in place of one shown before.
    pub fn show_refusal(&mut self, refusal: Refusal) {
        let token = self.refusals.tokens.wrapping_add(1);
        self.refusals.tokens = token;
        self.refusals.notice = Some(RefusalNotice { token, refusal });
    }

    /// Whether the notice is shown.
    pub const fn refusal_shown(&self) -> bool {
        self.refusals.notice.is_some()
    }

    pub(crate) const fn refusal(&self) -> Option<&RefusalNotice> {
        self.refusals.notice.as_ref()
    }

    /// Routes a key to the shown notice, which Enter and Esc close and which discards every other
    /// key; false when none is shown.
    pub(crate) fn refusal_key(&mut self, key: KeyEvent) -> bool {
        if self.refusals.notice.is_none() {
            return false;
        }
        if key.kind != KeyKind::Release && (CLOSE.matches(key) || ESCAPE.matches(key)) {
            self.refusals.notice = None;
        }
        true
    }

    /// A paste while the notice is shown goes nowhere; otherwise it is given back.
    pub(crate) fn refusal_paste(&mut self, text: String) -> Option<String> {
        self.refusals.notice.is_none().then_some(text)
    }

    /// A painted control of the notice with `token`, all of which close it; a stale one changes
    /// nothing.
    pub(crate) fn refusal_control(&mut self, token: u64) -> bool {
        if self
            .refusals
            .notice
            .as_ref()
            .is_none_or(|notice| notice.token != token)
        {
            return false;
        }
        self.refusals.notice = None;
        true
    }
}
