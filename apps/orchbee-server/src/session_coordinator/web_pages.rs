//! The Session's pages under the Session gate, as the page registry reads and changes them: the
//! layout's pages and the Desktop windows' Peek pages, and who a page operation's terminal shows as.

use super::SessionCoordinator;
use crate::page_registry::{LivePage, LivePages, PageUpdate};
use orchbee_server::PeekRefusal;
use orchbee_workbench_protocol::{
    MAXIMUM_PAGE_OPERATOR_NAME_BYTES, PageOperator, PageOperatorName, SessionId,
    TerminalPresentationId, WebContentOpener, WebContentProfile, WebContentProfileChoice,
    WebContentTitle, WebContentUrl, WorkbenchBrowserProfileId, WorkbenchClientId,
    WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchPlacement, WorkbenchRevision,
};
use std::sync::MutexGuard;

/// The Session gate, held while this lives.
pub(crate) struct WebPagesGate<'a>(MutexGuard<'a, SessionCoordinator>);

impl<'a> WebPagesGate<'a> {
    pub(crate) const fn new(gate: MutexGuard<'a, SessionCoordinator>) -> Self {
        Self(gate)
    }

    /// Whether the Workbench serves `session`.
    pub(crate) fn session_matches(&self, session: &SessionId) -> bool {
        self.0.workbench_session_matches(session) == Some(true)
    }

    /// The Workbench revision an answer that commits nothing names.
    pub(crate) fn revision(&self) -> Option<WorkbenchRevision> {
        self.0.workbench_revision()
    }

    /// Every live page with the instance it loads as; none before the Workbench starts.
    pub(crate) fn live(&self) -> LivePages {
        let Some(workbench) = self.0.workbench.as_ref() else {
            return LivePages::new();
        };
        let layout = workbench.web_pages().map(|page| {
            (
                page.content_id.clone(),
                LivePage {
                    instance: (page.machine.clone(), page.profile.clone()),
                    peek: None,
                },
            )
        });
        let peeks = workbench.peek_pages().map(|(content_id, peek)| {
            (
                content_id.clone(),
                LivePage {
                    instance: (peek.machine.clone(), peek.profile.clone()),
                    peek: Some(peek.clone()),
                },
            )
        });
        layout.chain(peeks).collect()
    }

    /// The named profiles being deleted, in catalog order; none before the Workbench starts.
    pub(crate) fn profile_clears(&self) -> Vec<WorkbenchBrowserProfileId> {
        self.0
            .workbench
            .as_ref()
            .map(|workbench| workbench.deleting_profiles().cloned().collect())
            .unwrap_or_default()
    }

    pub(crate) fn register_peek(
        &mut self,
        client_id: WorkbenchClientId,
        url: WebContentUrl,
        machine: WorkbenchPlacement,
        choice: &WebContentProfileChoice,
        opener: Option<WebContentOpener>,
    ) -> Result<(WorkbenchContentId, WebContentProfile), PeekRefusal> {
        self.0
            .workbench
            .as_mut()
            .ok_or(PeekRefusal::Unavailable)?
            .register_peek(client_id, url, machine, choice, opener)
    }

    pub(crate) fn update_peek(
        &mut self,
        content_id: &WorkbenchContentId,
        url: Option<WebContentUrl>,
        title: Option<WebContentTitle>,
    ) -> Option<bool> {
        self.0
            .workbench
            .as_mut()?
            .update_peek(content_id, url, title)
    }

    pub(crate) fn end_peek(&mut self, content_id: &WorkbenchContentId) -> bool {
        self.0
            .workbench
            .as_mut()
            .is_some_and(|workbench| workbench.end_peek(content_id))
    }

    pub(crate) fn end_peeks(&mut self) -> bool {
        self.0
            .workbench
            .as_mut()
            .is_some_and(orchbee_server::WorkbenchAuthority::end_peeks)
    }

    /// Commits what the page `content_id` of the layout shows now.
    pub(crate) fn update_web_content(
        &mut self,
        content_id: &WorkbenchContentId,
        update: PageUpdate,
    ) -> Option<WorkbenchCommandOutcome> {
        self.0
            .workbench
            .as_mut()?
            .update_web_content(content_id, update.address, update.title)
    }

    /// What a page operation from the terminal `presentation_id` shows as its operator, by the name
    /// of the terminal's Agent, else its own; none when no Tab holds that terminal.
    pub(crate) fn operator(
        &self,
        presentation_id: &TerminalPresentationId,
    ) -> Option<PageOperator> {
        let facts = self.0.terminal_agent_bindings().ok()?;
        let (label, machine) = self
            .0
            .workbench
            .as_ref()?
            .terminal_operator(&facts, presentation_id)?;
        Some(PageOperator::Terminal {
            presentation_id: presentation_id.clone(),
            name: operator_name(&label)?,
            machine,
        })
    }
}

/// The name `label` shows as for a page's operator: on one line, without surrounding whitespace,
/// and within the bytes a name holds; none when nothing is left of it.
fn operator_name(label: &str) -> Option<PageOperatorName> {
    let surrounding = |character: char| character.is_whitespace() || character == '\u{feff}';
    let line = label
        .chars()
        .map(|character| {
            if character.is_control() || matches!(character, '\u{2028}' | '\u{2029}') {
                ' '
            } else {
                character
            }
        })
        .collect::<String>();
    let mut name = line.trim_matches(surrounding);
    if name.len() > MAXIMUM_PAGE_OPERATOR_NAME_BYTES {
        let end = (0..=MAXIMUM_PAGE_OPERATOR_NAME_BYTES)
            .rev()
            .find(|end| name.is_char_boundary(*end))
            .unwrap_or(0);
        name = name
            .get(..end)
            .unwrap_or_default()
            .trim_end_matches(surrounding);
    }
    PageOperatorName::parse(name).ok()
}
