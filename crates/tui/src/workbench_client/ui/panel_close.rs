//! Adapts Panel close input and draw receipts to the exact confirmation token before queueing
//! a captured close plan; a confirmed close that finds its slot taken waits for it as a held
//! intent. It does not paint the prompt or grant closure from an unpresented or stale
//! confirmation.

use super::held_intent::{CloseSubmission, ConfirmedClose};
use super::{ActionBuildError, ModalPresentation, WorkbenchClientUi, WorkbenchClientView};
use crate::workbench_state::{self, OPERATION_TOTAL};
use crate::{
    client_view::{ClientActionDisposition, ClientKey},
    workbench_client::mailbox::MutationAdmissionError,
};
use std::sync::Arc;

pub(crate) use crate::workbench_state::PanelCloseConfirmationToken;

#[derive(Clone)]
pub struct PanelCloseConfirmationView<'a> {
    inner: workbench_state::PanelCloseConfirmationView<'a>,
    impact: crate::localization::CloseImpact,
    tab: Option<super::ClientTabView<'a>>,
    panel_name: Option<crate::terminal_title::ChromeName<'a>>,
    /// The closed child's place among its Panel's terminals, live or else as the question opened.
    child_index: Option<usize>,
    /// The name of the one content the close ends, as its tab shows it, live or else as the
    /// question opened; `None` while it closes the Panel or a child terminal.
    content_name: Option<ContentName<'a>>,
    /// Every content the close of a Panel holding several ends, as their tabs name them; empty
    /// otherwise.
    contents: Vec<ContentName<'a>>,
}

/// A content's name as its tab shows it, before the drawing locale resolves it.
#[derive(Clone, Copy)]
enum ContentName<'a> {
    /// A terminal's name of its own: a custom label, a program's title or the program it launched.
    Chrome(crate::terminal_title::ChromeName<'a>),
    /// A terminal with none, by its place among its Panel's terminals.
    Terminal(usize),
    /// A file's title, or a name frozen as the question opened.
    Text(&'a str),
}

impl<'a> ContentName<'a> {
    fn resolve(self, locale: crate::localization::Locale) -> std::borrow::Cow<'a, str> {
        match self {
            Self::Chrome(name) => locale.chrome_name(name),
            Self::Terminal(index) => locale.panel_terminal_label(index),
            Self::Text(text) => text.into(),
        }
    }
}

impl<'a> PanelCloseConfirmationView<'a> {
    /// What closing ends, from the terminal facts this Client holds at this draw.
    pub(crate) const fn impact(&self) -> crate::localization::CloseImpact {
        self.impact
    }
    pub(crate) const fn token(&self) -> PanelCloseConfirmationToken {
        self.inner.token()
    }
    /// The closed child terminal's name as its Panel shows it; `None` while the question closes
    /// the whole Panel.
    pub(crate) fn child_name(
        &self,
        locale: crate::localization::Locale,
    ) -> Option<std::borrow::Cow<'a, str>> {
        let index = self.child_index?;
        Some(self.panel_name.map_or_else(
            || locale.panel_terminal_label(index),
            |name| locale.chrome_name(name),
        ))
    }
    /// The name of the one content the close ends; `None` while it closes the Panel or a child
    /// terminal.
    pub(crate) fn content_name(
        &self,
        locale: crate::localization::Locale,
    ) -> Option<std::borrow::Cow<'a, str>> {
        self.content_name.map(|name| name.resolve(locale))
    }
    /// The contents the close of a Panel holding several ends, in their order; empty otherwise.
    pub(crate) fn contents(
        &self,
        locale: crate::localization::Locale,
    ) -> Vec<std::borrow::Cow<'a, str>> {
        self.contents
            .iter()
            .map(|name| name.resolve(locale))
            .collect()
    }
    pub(crate) fn panel_label(
        &self,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        if self.tab.is_some() {
            super::panel_label(self.panel_name, self.inner.panel_position(), locale)
        } else {
            self.inner.panel_label().into()
        }
    }
    pub(crate) fn tab_label(
        &self,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        super::live_tab_label(self.tab, self.inner.tab_label(), locale)
    }
    pub(crate) const fn panel_position(&self) -> usize {
        self.inner.panel_position()
    }
    pub(crate) const fn dissolves_tab(&self) -> bool {
        self.inner.dissolves_tab()
    }
    pub(crate) const fn interactive(&self) -> bool {
        self.inner.interactive()
    }
    pub(crate) const fn presentation(&self) -> crate::tui_presentation::PresentationPhase {
        self.inner.presentation()
    }
}

impl<'a> WorkbenchClientView<'a> {
    pub(crate) fn panel_close_confirmation(&self) -> Option<PanelCloseConfirmationView<'a>> {
        let state = self.state.as_ref()?;
        if state.panel_close_deciding() {
            return None;
        }
        let inner = state.panel_close_confirmation()?;
        let impact = state.panel_close_impact(workbench_state::ObservedEnds {
            settled: &|pane| self.pane_settled(pane),
            stopped: &|presentation| self.presentation_stop(presentation).is_some(),
        })?;
        let tab = self.tab_by_id(inner.tab_id());
        let panel = tab.as_ref().and_then(|tab| {
            (0..tab.panel_count())
                .filter_map(|index| tab.panel(index))
                .find(|panel| panel.panel_id() == inner.panel_id())
        });
        let live_child = inner
            .child()
            .zip(panel)
            .and_then(|(child, panel)| panel.presentation_index(child));
        let panel_name = panel.and_then(|panel| match inner.child() {
            Some(_) => {
                let member = panel.presentation(live_child?)?;
                self.presentation_display_name(panel, member)
            }
            None => self.panel_name(panel),
        });
        // A content goes by the name its tab shows.
        let content_label =
            |panel: &'a crate::workbench_projection::ClientPanel,
             content: &'a crate::workbench_projection::ClientContent| {
                match content {
                    crate::workbench_projection::ClientContent::Terminal(terminal) => {
                        let primary = terminal.primary();
                        self.presentation_display_name(panel, primary).map_or_else(
                            || {
                                ContentName::Terminal(
                                    panel
                                        .presentation_index(primary.presentation_id())
                                        .unwrap_or_default(),
                                )
                            },
                            ContentName::Chrome,
                        )
                    }
                    crate::workbench_projection::ClientContent::File(file) => {
                        ContentName::Text(file.label())
                    }
                    crate::workbench_projection::ClientContent::Web(page) => {
                        ContentName::Text(page.label())
                    }
                    crate::workbench_projection::ClientContent::Processes(_) => {
                        ContentName::Chrome(crate::terminal_title::ChromeName::Processes)
                    }
                }
            };
        let content_name = inner.content().map(|content| {
            panel
                .and_then(|panel| {
                    let found = panel.contents().get(panel.content_position(content)?)?;
                    Some(content_label(panel, found))
                })
                .unwrap_or_else(|| ContentName::Text(inner.panel_label()))
        });
        let contents = match (inner.child(), inner.content(), panel) {
            (None, None, Some(panel)) if panel.contents().len() > 1 => panel
                .contents()
                .iter()
                .map(|content| content_label(panel, content))
                .collect(),
            _ => Vec::new(),
        };
        Some(PanelCloseConfirmationView {
            inner,
            impact,
            tab,
            panel_name,
            child_index: inner.child().and(live_child.or(inner.child_index())),
            content_name,
            contents,
        })
    }
}

impl WorkbenchClientUi {
    pub(in crate::workbench_client) fn click_panel_close(
        &mut self,
        token: PanelCloseConfirmationToken,
        confirm: bool,
    ) {
        if self
            .state
            .as_ref()
            .and_then(|state| state.view().panel_close_confirmation())
            .is_some_and(|prompt| prompt.token() == token && prompt.interactive())
        {
            self.capture_panel_confirmation_key(
                token,
                if confirm {
                    ClientKey::Enter
                } else {
                    ClientKey::Escape
                },
            );
        }
    }
    pub(super) fn panel_close_confirmation_armed(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.view().panel_close_confirmation().is_some())
    }

    pub(in crate::workbench_client) fn request_panel_close_confirmation(
        &mut self,
    ) -> ClientActionDisposition {
        if self
            .request_close_from_intent(super::held_intent::CloseRequestIntent::CloseFocusedPanel)
            .accepted()
        {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    pub(in crate::workbench_client) fn cancel_panel_close(&mut self) -> ClientActionDisposition {
        self.release_held_close();
        if let Some(state) = &mut self.state {
            state.cancel_panel_close_confirmation();
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Confirms the drawn prompt `token`. Another close's status read or exchange, or a refresh,
    /// can hold the slot the close needs; the close then waits for it with its prompt open.
    fn confirm_panel_close(&mut self, token: PanelCloseConfirmationToken) {
        let _disposition = self.confirm_close_decision(ConfirmedClose::Panel(token));
    }

    /// Submits the armed confirmation's close once. Any refusal but a closed mailbox is the slot
    /// being taken: planning refuses a confirmation that is not drawn, and the caller settles a
    /// drifted one before submitting.
    pub(super) fn submit_panel_close(&mut self) -> CloseSubmission {
        let Some(deadline) = self.clock.now().checked_add(OPERATION_TOTAL) else {
            return CloseSubmission::Ended;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return CloseSubmission::Ended;
        };
        let result = mailbox.try_enqueue_panel_for(
            state,
            deadline,
            &self.clock,
            |state, request_id| {
                state
                    .plan_panel_close_confirmation(request_id, deadline)
                    .map_err(|_| ActionBuildError::Busy)
            },
            |state, operation| {
                state
                    .begin_panel_close_exchange(operation)
                    .map_err(|_| ActionBuildError::Busy)
            },
        );
        match result {
            Ok(_) => CloseSubmission::Submitted,
            Err(MutationAdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                CloseSubmission::Ended
            }
            Err(_) => CloseSubmission::Waiting,
        }
    }

    /// The armed panel-close confirmation owns input: only unmodified Enter
    /// decides confirm and only `Esc` decides cancel; every other key is a
    /// swallowed non-decision. Returns `false` while no panel-close is armed.
    /// A confirmation whose frozen target drifted is settled as cancelled with
    /// a notice before any key is decided.
    pub(in crate::workbench_client) fn capture_panel_confirmation_key(
        &mut self,
        expected: PanelCloseConfirmationToken,
        key: ClientKey,
    ) -> bool {
        let Some((actual, interactive)) = self
            .state
            .as_ref()
            .and_then(|state| state.view().panel_close_confirmation())
            .map(|prompt| (prompt.token(), prompt.interactive()))
        else {
            return false;
        };
        if actual != expected {
            return false;
        }
        if self
            .state
            .as_mut()
            .is_some_and(|state| state.settle_stale_close_confirmations())
        {
            return true;
        }
        if !interactive {
            if key == ClientKey::Escape {
                self.cancel_panel_close();
            }
            return true;
        }
        match key {
            ClientKey::Enter => {
                self.confirm_panel_close(expected);
            }
            ClientKey::Escape => {
                self.cancel_panel_close();
            }
            ClientKey::ControlB | ClientKey::Plain(_) | ClientKey::Other => {}
        }
        true
    }

    pub(in crate::workbench_client) fn after_panel_close_draw(
        &mut self,
        prompt: Option<ModalPresentation<PanelCloseConfirmationToken>>,
    ) {
        let Some(state) = &mut self.state else {
            return;
        };
        match prompt {
            Some(ModalPresentation::Presented(token)) => {
                state.acknowledge_panel_close_draw(Some(token));
            }
            Some(ModalPresentation::NotPresented) => {
                state.acknowledge_panel_close_draw(None);
                let _ = state.settle_panel_close_not_presented();
            }
            None => state.acknowledge_panel_close_draw(None),
        }
    }

    pub(in crate::workbench_client) fn invalidate_panel_close_display(&mut self) {
        if let Some(state) = &mut self.state {
            state.invalidate_panel_close_display();
        }
    }
}
