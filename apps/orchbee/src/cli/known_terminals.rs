//! What the Session's Server knows of terminals by itself: the title each has and the folder it is
//! in. A list that takes them from here looks at no terminal, so a machine that does not answer
//! holds nothing up.

use super::agent_answer;
use crate::local_client::LocalClient;
use orchbee_connection_handshake::AGENT_ORCHESTRATION;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    MAXIMUM_PRESENTATION_TITLE_ROWS, MAXIMUM_TERMINAL_AGENT_STATE_ROWS, PanelAgentAction,
    PanelAgentOutcome, PresentationTitle, Snapshot, TerminalPresentationId,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

/// The terminals of one list, by their presentations.
pub(super) struct Listed<'a> {
    pub(super) snapshot: &'a Snapshot,
    pub(super) presentations: BTreeSet<&'a str>,
}

impl Listed<'_> {
    /// The title of each that has one, stripped as names use it.
    pub(super) fn titles(
        &self,
        client: &mut LocalClient,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> BTreeMap<String, String> {
        let mut titles = BTreeMap::new();
        for ids in self.ids().chunks(MAXIMUM_PRESENTATION_TITLE_ROWS) {
            let action = PanelAgentAction::PresentationTitles {
                presentation_ids: ids.to_vec(),
            };
            if let Some(PanelAgentOutcome::PresentationTitles { presentations }) =
                self.ask(client, action, deadline, wake)
            {
                titles.extend(presentations.into_iter().filter_map(|row| match row.title {
                    PresentationTitle::Observed { title } => {
                        Some((row.presentation_id.as_str().to_owned(), title?))
                    }
                    PresentationTitle::Unavailable {} => None,
                }));
            }
        }
        titles
    }

    /// The folder of each whose folder the Server knows.
    pub(super) fn folders(
        &self,
        client: &mut LocalClient,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> BTreeMap<String, String> {
        let mut folders = BTreeMap::new();
        if !client.server_serves(AGENT_ORCHESTRATION) {
            return folders;
        }
        for ids in self.ids().chunks(MAXIMUM_TERMINAL_AGENT_STATE_ROWS) {
            let action = PanelAgentAction::Directories {
                presentation_ids: ids.to_vec(),
            };
            if let Some(PanelAgentOutcome::Directories { presentations }) =
                self.ask(client, action, deadline, wake)
            {
                folders.extend(presentations.into_iter().filter_map(|row| {
                    Some((
                        row.presentation_id.as_str().to_owned(),
                        row.directory?.as_str().to_owned(),
                    ))
                }));
            }
        }
        folders
    }

    fn ids(&self) -> Vec<TerminalPresentationId> {
        (self.presentations.iter())
            .filter_map(|id| TerminalPresentationId::parse(id).ok())
            .collect()
    }

    fn ask(
        &self,
        client: &mut LocalClient,
        action: PanelAgentAction,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Option<PanelAgentOutcome> {
        let request = agent_answer::request(&self.snapshot.session_id, action)?;
        let reply = client.panel_agent(request, deadline, wake).ok()?;
        Some(reply.outcome)
    }
}
