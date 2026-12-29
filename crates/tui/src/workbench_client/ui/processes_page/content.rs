//! The page as a content of the Workbench: opening a Workspace's page, and its category, which every
//! window shows. A category a person switched to shows here at once, before the Server has it.

use super::super::WorkbenchClientUi;
use super::super::page_commands::{Flight, MAXIMUM_RESENDS, Settled, WorkspacePage, settle};
use super::{ProcessesPages, contents};
use crate::localization::WorkbenchClientNotice;
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::area_command::WorkbenchAreaCommandCommit as Commit;
use orchbee_workbench_protocol::{
    ProcessesView, WorkbenchAction, WorkbenchContentId, WorkbenchRevision, WorkbenchWorkspaceId,
};

#[derive(Default)]
pub(super) struct Commands {
    switches: Vec<Switch>,
}

/// A category a person chose here and the layout this window holds does not show yet.
struct Switch {
    content: WorkbenchContentId,
    view: ProcessesView,
    /// The command under way and the category it asks for, which a later choice may differ from.
    flight: Option<(ProcessesView, Flight)>,
    /// The revision that shows the category, once the Server has it.
    landed: Option<WorkbenchRevision>,
}

impl Commands {
    pub(super) fn wake(&self) -> Option<Instant> {
        self.switches
            .iter()
            .filter_map(|switch| Some(switch.flight.as_ref()?.1.deadline))
            .min()
    }
}

impl ProcessesPages {
    /// The category this window shows of the page `content`, whose own is `view`.
    pub(super) fn shown_view(
        &self,
        content: &WorkbenchContentId,
        view: ProcessesView,
    ) -> ProcessesView {
        self.commands
            .switches
            .iter()
            .find(|switch| switch.content == *content)
            .map_or(view, |switch| switch.view)
    }
}

impl WorkbenchClientUi {
    /// Whether the Session serves the page.
    pub(in crate::workbench_client::ui) fn serves_processes(&self) -> bool {
        crate::session_capabilities::serves_processes(
            self.start_jobs.session_capabilities().as_ref(),
        )
    }

    /// Shows the page of the Workspace `workspace_id`. The page that is there stays on the category
    /// it is on.
    pub(in crate::workbench_client::ui) fn open_processes_page(
        &mut self,
        workspace_id: WorkbenchWorkspaceId,
    ) {
        let action = self
            .state
            .as_ref()
            .filter(|_| self.serves_processes())
            .map(|state| {
                let snapshot = state.cache().canonical_snapshot();
                let view = contents(snapshot)
                    .find(|(context, _)| {
                        snapshot
                            .navigation
                            .context_workspace(context)
                            .is_some_and(|workspace| workspace.workspace_id == workspace_id)
                    })
                    .map_or(ProcessesView::Ports, |(_, page)| {
                        self.processes.shown_view(&page.content_id, page.view)
                    });
                WorkbenchAction::ProcessesContentOpen {
                    workspace_id,
                    view,
                    raised: false,
                }
            });
        self.open_page(WorkspacePage::Processes, action);
    }

    /// Shows the category `view` of the page `content` here now, and in every window once the
    /// Server has it.
    pub(super) fn switch_processes_category(
        &mut self,
        content: &WorkbenchContentId,
        view: ProcessesView,
    ) {
        let switches = &mut self.processes.commands.switches;
        let at = switches
            .iter()
            .position(|switch| switch.content == *content)
            .unwrap_or_else(|| {
                switches.push(Switch {
                    content: content.clone(),
                    view,
                    flight: None,
                    landed: None,
                });
                switches.len() - 1
            });
        switches[at].view = view;
        if switches[at].flight.is_none() {
            self.send_category(at, None, 0);
        }
    }

    /// Asks for the category the switch at `at` shows. Without a way to, the page shows its own
    /// again.
    fn send_category(&mut self, at: usize, revision: Option<WorkbenchRevision>, resends: u8) {
        let switch = &self.processes.commands.switches[at];
        let view = switch.view;
        let action = WorkbenchAction::ProcessesContentUpdate {
            content_id: switch.content.clone(),
            view,
        };
        let flight = self.send_page_command(action, revision, resends);
        if let Some(flight) = flight {
            let switch = &mut self.processes.commands.switches[at];
            switch.landed = None;
            switch.flight = Some((view, flight));
        } else {
            self.processes.commands.switches.remove(at);
            self.page_notice(WorkbenchClientNotice::ProcessesNotSwitched);
        }
    }

    /// Settles the replies to the switches; true when what this window shows changed.
    pub(super) fn settle_switches(&mut self) -> bool {
        if self.processes.commands.switches.is_empty() {
            return false;
        }
        let mut changed = false;
        let mut at = 0;
        while let Some(switch) = self.processes.commands.switches.get_mut(at) {
            let reply = switch
                .flight
                .as_ref()
                .and_then(|(_, flight)| flight.reply.poll());
            let Some(reply) = reply else {
                at += 1;
                continue;
            };
            let Some((asked, flight)) = switch.flight.take() else {
                continue;
            };
            let count = self.processes.commands.switches.len();
            match settle(&flight.command, reply) {
                Settled::Committed(
                    Commit::ProcessesUpdated { revision } | Commit::Unchanged { revision },
                ) => {
                    if self.processes.commands.switches[at].view == asked {
                        self.processes.commands.switches[at].landed = Some(revision);
                    } else {
                        self.send_category(at, Some(revision), 0);
                    }
                }
                Settled::Resend(revision) if flight.resends < MAXIMUM_RESENDS => {
                    self.send_category(at, Some(revision), flight.resends + 1);
                }
                Settled::Resend(_) | Settled::Refused => {
                    self.processes.commands.switches.remove(at);
                    self.page_notice(WorkbenchClientNotice::ProcessesNotSwitched);
                }
                Settled::Committed(_) | Settled::Unknown => {
                    self.processes.commands.switches.remove(at);
                    self.page_command_unknown();
                }
            }
            if self.processes.commands.switches.len() == count {
                at += 1;
            } else {
                changed = true;
            }
        }
        // A switch ends once the layout this window holds shows it, or its page is gone.
        if let Some(state) = self.state.as_ref() {
            let revision = state.cache().revision();
            let snapshot = state.cache().canonical_snapshot();
            self.processes.commands.switches.retain(|switch| {
                switch.landed.is_none_or(|landed| revision < landed)
                    && contents(snapshot).any(|(_, page)| page.content_id == switch.content)
            });
        }
        changed
    }
}
