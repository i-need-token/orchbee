//! Shared ratio receipts advance exact tree fences; focus remains Client-owned.
use super::{Destination, Engine, client_refused, error, internal, ownership};
use crate::cli::{
    Failure, FailureKind,
    client_control::{Answer, exchange as control, workspace_view},
    query, stale_retry,
};
use orchbee_workbench_protocol::{
    ClientKind, ClientPanelLayout, ClientViewAction, ClientViewAvailability, ClientViewControl,
    ClientViewControlStatus, ClientViewIntent, ClientViewOutcome, ClientViewPhase,
    ClientViewRecord, Tab, WorkbenchPanelId, WorkbenchTerminalContextId,
};

/// A refused ratio as a failure of the layout; an unknown outcome stays one.
fn refused_ratio(failure: Failure) -> Failure {
    if stale_retry::stale(&failure) {
        error(FailureKind::Rejected, "layout-changed").mark_stale_view()
    } else if failure.kind == FailureKind::Rejected {
        error(FailureKind::Rejected, "destination-unavailable")
    } else {
        failure
    }
}

impl Engine<'_> {
    pub(super) fn current_view(&mut self) -> Result<ClientViewRecord, Failure> {
        let selected = self.selected.as_ref().ok_or_else(internal)?.clone();
        loop {
            self.check()?;
            let reply = control::exchange(
                &mut self.client,
                &self.snapshot.session_id,
                ClientViewAction::Get {
                    client_id: selected.client_id.clone(),
                },
                self.deadline,
                self.signals,
            )?;
            let ClientViewOutcome::Found { client } = reply.outcome else {
                return Err(error(FailureKind::ServiceUnavailable, "client-unavailable"));
            };
            if client.availability != ClientViewAvailability::Current
                || client.view.phase == ClientViewPhase::Unavailable
            {
                return Err(error(FailureKind::ServiceUnavailable, "client-unavailable"));
            }
            let original = &selected.view.selection;
            let current = &client.view.selection;
            // An Area without a Tab shows the workflow's new one once it holds it.
            let repaired = original
                .as_ref()
                .zip(current.as_ref())
                .zip(self.owned.first())
                .is_some_and(|((before, after), new)| {
                    before.terminal_context_id == new.context
                        && before.tab_id.is_none()
                        && after.terminal_context_id == new.context
                        && after.tab_id.as_ref() == Some(&new.tab.tab_id)
                        && after.panel_id.as_ref() == new.panels.first()
                        && usize::from(after.panel_count) == new.panels.len()
                        && !after.zoomed
                });
            let empty = original == current
                && current.as_ref().is_some_and(|selection| {
                    selection.tab_id.is_none()
                        && selection.panel_id.is_none()
                        && selection.panel_count == 0
                        && !selection.zoomed
                });
            if client.view.phase == ClientViewPhase::Ready
                && (client.view.workbench_revision >= self.snapshot.revision || empty)
            {
                if original != current && !repaired {
                    return Err(error(FailureKind::Denied, "client-selection-changed"));
                }
                return Ok(*client);
            }
            self.pause();
        }
    }
    fn control(
        &mut self,
        phase: &'static str,
        intent: ClientViewIntent,
    ) -> Result<Answer, Failure> {
        self.receipt.stage = phase;
        let current = self.current_view()?;
        self.check()?;
        let result = control::submit_control(
            &mut self.client,
            &self.snapshot.session_id,
            ClientViewControl {
                operation_id: query::request_id()?,
                client_id: current.client_id.clone(),
                expected_view_revision: current.view_revision,
                minimum_workbench_revision: self.snapshot.revision,
                intent,
            },
            self.deadline,
            self.signals,
        );
        match &result {
            Ok(answer) => self.receipt.record(phase, answer.document()),
            Err(failure) => self.receipt.record(phase, failure.document()),
        }
        let answer = result?;
        if answer.exit_code() != 0 {
            // A pending/uncertain Client operation may still execute. Preserve the new tree.
            let pending=answer.reply.as_ref().is_some_and(|reply| matches!(&reply.outcome,ClientViewOutcome::Operation{operation} if operation.status.pending()));
            let kind = if pending || answer.document()["result"]["observation"]["kind"] == "unknown"
            {
                FailureKind::OutcomeUnknown
            } else {
                match answer.exit_code() {
                    130 => FailureKind::Cancelled,
                    7 => FailureKind::Timeout,
                    8 => FailureKind::OutcomeUnknown,
                    4 => FailureKind::ServiceUnavailable,
                    5 => FailureKind::TransportLoss,
                    _ => FailureKind::Denied,
                }
            };
            let outcome = answer.reply.as_ref().map(|reply| &reply.outcome);
            return Err(match control::refusal_reason(outcome) {
                Some(reason) if kind == FailureKind::Denied => client_refused(reason),
                _ => error(kind, "client-unavailable"),
            });
        }
        self.check()?;
        Ok(answer)
    }
    /// The Panel with the focus of `tab` in the selected Client; none without one, or where a
    /// Desktop window, which gives no layout, does not show the Tab.
    pub(super) fn focused_panel(
        &mut self,
        context: &WorkbenchTerminalContextId,
        tab: &Tab,
    ) -> Result<Option<WorkbenchPanelId>, Failure> {
        let Some(selected) = &self.selected else {
            return Ok(None);
        };
        if selected.client_kind != Some(ClientKind::Desktop) {
            return Ok(self.read_layout(context, tab)?.focused_panel_id);
        }
        self.receipt.stage = "directory";
        let current = self.current_view()?;
        workspace_view::tab(
            &mut self.client,
            &self.snapshot,
            &current,
            (context, &tab.tab_id),
            self.deadline,
            self.signals,
        )
        .map(|shown| shown.focused_panel_id)
        .map_err(|failure| match failure.client_refusal {
            Some(reason) => client_refused(reason),
            None => failure,
        })
    }
    fn read_layout(
        &mut self,
        context: &WorkbenchTerminalContextId,
        tab: &Tab,
    ) -> Result<ClientPanelLayout, Failure> {
        let panel = crate::cli::results::panel_ids_in(&tab.root)
            .first()
            .cloned()
            .cloned()
            .ok_or_else(internal)?;
        let answer = self.control(
            "directory",
            ClientViewIntent::Layout {
                terminal_context_id: context.clone(),
                tab_id: tab.tab_id.clone(),
                panel_id: panel.clone(),
            },
        )?;
        let Some(reply) = answer.reply else {
            return Err(internal());
        };
        let ClientViewOutcome::Operation { operation } = reply.outcome else {
            return Err(internal());
        };
        let ClientViewControlStatus::LayoutRead { layout, .. } = operation.status else {
            return Err(error(FailureKind::Denied, "client-unavailable"));
        };
        if layout.workbench_revision != self.snapshot.revision
            || layout.tab_id != tab.tab_id
            || &layout.terminal_context_id != context
            || layout.source_panel_id != panel
        {
            return Err(error(FailureKind::Denied, "layout-changed"));
        }
        Ok(*layout)
    }
    pub(super) fn set_ratio(&mut self, tab: usize, index: usize) -> Result<(), Failure> {
        let plans = self.plans;
        let split = &plans[tab].splits[index];
        if self.selected.is_none() {
            let revision = self.step("ratio", |engine| {
                let owned = &mut engine.owned[tab];
                let (identity, previous) =
                    crate::cli::layout_topology::split(&owned.tab.root, &split.path)?;
                if identity != owned.splits[index] {
                    return Err(ownership::changed());
                }
                let (effect, result) = crate::cli::layout_topology::submit_ratio(
                    &mut engine.client,
                    &engine.snapshot,
                    &owned.context,
                    &owned.tab.tab_id,
                    identity.clone(),
                    previous,
                    split.ratio,
                    engine.deadline,
                    engine.signals.poll_fd(),
                )?;
                engine.receipt.record("ratio", effect);
                let revision = result.map_err(refused_ratio)?;
                owned.tab =
                    ownership::with_shared_ratio(&owned.tab, &identity, previous, split.ratio)?;
                Ok(revision)
            })?;
            return self.refresh(revision);
        }
        self.refresh(self.snapshot.revision)?;
        let owned = &self.owned[tab];
        let intent = ClientViewIntent::SetSplitRatio {
            terminal_context_id: owned.context.clone(),
            tab_id: owned.tab.tab_id.clone(),
            path: split.path.clone(),
            ratio: split.ratio,
            expected_split: Some(owned.splits[index].clone()),
        };
        let answer = self.control("ratio", intent)?;
        let Some(reply) = answer.reply else {
            return Err(internal());
        };
        let ClientViewOutcome::Operation { operation } = reply.outcome else {
            return Err(internal());
        };
        let ClientViewControlStatus::LayoutAdjusted { adjustment, .. } = operation.status else {
            return Err(error(FailureKind::Denied, "client-unavailable"));
        };
        let orchbee_workbench_protocol::ClientLayoutChange::Split { split: changed } =
            &adjustment.change
        else {
            return Err(internal());
        };
        let owned = &mut self.owned[tab];
        let identity = &owned.splits[index];
        if changed.split_id != identity.split_id
            || changed.first_slot_id != identity.first_slot_id
            || changed.second_slot_id != identity.second_slot_id
            || changed.ratio != split.ratio
            || adjustment.workbench_revision < self.snapshot.revision
        {
            return Err(internal());
        }
        owned.tab = ownership::with_ratio(&owned.tab, &owned.context, &adjustment)?;
        // Preserve the known commit even if the subsequent read fails; never absorb other edits.
        self.refresh(adjustment.workbench_revision)
    }
    pub(super) fn select_created(&mut self) -> Result<(), Failure> {
        if !matches!(&self.destination, Destination::Tab(tab) if tab.focus) {
            return Ok(());
        }
        self.refresh(self.snapshot.revision)?;
        let new = self.owned.first().ok_or_else(internal)?;
        let intent = ClientViewIntent::Panel {
            terminal_context_id: new.context.clone(),
            tab_id: new.tab.tab_id.clone(),
            panel_id: new.panels[0].clone(),
        };
        let answer = self.control("focus", intent)?;
        if let Some(reply) = answer.reply
            && let ClientViewOutcome::Operation { operation } = reply.outcome
            && let ClientViewControlStatus::Applied { view } = operation.status
        {
            let selection = view.selection.as_ref().ok_or_else(internal)?;
            let new = self.owned.first().ok_or_else(internal)?;
            if selection.terminal_context_id != new.context
                || selection.tab_id.as_ref() != Some(&new.tab.tab_id)
                || selection.panel_id.as_ref() != new.panels.first()
                || selection.zoomed
            {
                return Err(error(FailureKind::Denied, "client-selection-changed"));
            }
            // Only an acknowledged navigation effect updates our expected selection.
            self.selected.as_mut().ok_or_else(internal)?.view = view;
            return Ok(());
        }
        Err(error(FailureKind::Denied, "client-unavailable"))
    }
}
