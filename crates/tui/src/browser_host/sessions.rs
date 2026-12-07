//! The Session switcher over the page. The page plays one Session, which the switcher lists alone
//! and running, as the native switcher lists the Sessions it reads. The page starts, renames, stops
//! and deletes no Session, so each change the switcher asks for fails.

use crate::client_view::ClientView;
use crate::client_view::sessions::{Answer, Row, RowState, Switcher};
use crate::localization::Locale;
use orchbee_user_settings::session_name::SessionName;

/// Offers the switcher in `view` with the page's Session `name` as its one row.
pub(super) fn offer(view: &mut ClientView, name: &SessionName) {
    let name = name.as_str().to_owned();
    view.sessions = Switcher::new(true, name.clone());
    view.sessions.replace_rows(vec![Row {
        name,
        label: None,
        state: RowState::Running,
        terminals: None,
        agents: Vec::new(),
        machines: Vec::new(),
    }]);
}

/// One turn's work for the switcher: `default` shows in the interface's language, as the native
/// shell's does, and the change the switcher asked for fails. True when what it shows changed.
pub(super) fn tick(view: &mut ClientView, locale: Locale) -> bool {
    if !view.sessions.offered() {
        return false;
    }
    let mut changed = view
        .sessions
        .set_default_label(view.effective_locale(locale).sessions_default_label());
    if let Some(request) = view.sessions.take_request() {
        view.sessions.answer(&request, Answer::Failed);
        changed = true;
    }
    changed
}
