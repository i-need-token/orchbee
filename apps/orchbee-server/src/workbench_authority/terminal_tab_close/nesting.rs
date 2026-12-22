//! Relates open Closes by what they remove. A Close fences what it removes and nothing else, and a
//! wider one may run beside the narrower ones inside it: it ends the terminals no other Close ends
//! yet, publishes after those Closes, shows their state as part of its own, and renews the stopped
//! ones with itself. It neither ends a terminal nor publishes a removal.

use std::{collections::BTreeSet, time::Instant};

use orchbee_workbench_protocol::{
    Panel, Snapshot, Tab, TerminalPresentationId, WorkbenchPanelId, WorkbenchRequestId,
    WorkbenchTabClosePublicationReason, WorkbenchTabCloseStatus, WorkbenchTabId,
    WorkbenchTerminalContextId,
};

use super::super::{RetainedRequest, WorkbenchAuthority, WorkbenchTerminalTab};
use super::{CloseRecord, CloseScope, PreparedRenewal};

/// What a Close removes: its scope with the Tab, Panel and child terminal it names. Those
/// identities stay when a move gives them another Area of Tabs, Tab or Panel.
#[derive(Clone, Copy)]
pub(super) struct CloseReach<'a> {
    pub(super) scope: &'a CloseScope,
    /// The Area of Tabs the Close was accepted in; for a Workspace, its first one then.
    pub(super) terminal_context_id: &'a WorkbenchTerminalContextId,
    pub(super) tab_id: Option<&'a WorkbenchTabId>,
    pub(super) panel_id: Option<&'a WorkbenchPanelId>,
    pub(super) presentation_id: Option<&'a TerminalPresentationId>,
}

/// Where the Tab, Panel or child terminal a Close removes stands now.
pub(super) struct Standing<'a> {
    pub(super) terminal_context_id: &'a WorkbenchTerminalContextId,
    pub(super) tab: &'a Tab,
    /// The Panel the Close names, or the one holding the child terminal it names.
    pub(super) panel: Option<&'a Panel>,
}

impl CloseReach<'_> {
    /// Where the Tab, Panel or child terminal stands in `snapshot`; none once it is gone, and none
    /// for a Workspace, which its own identity finds.
    pub(super) fn standing(self, snapshot: &Snapshot) -> Option<Standing<'_>> {
        snapshot.terminal_contexts.iter().find_map(|context| {
            context.tabs.iter().find_map(|tab| {
                let panel = match self.scope {
                    CloseScope::Tab if self.tab_id == Some(&tab.tab_id) => None,
                    CloseScope::Panel => Some(tab.root.panel(self.panel_id?)?),
                    CloseScope::Child => Some(tab.root.panels().into_iter().find(|panel| {
                        panel
                            .terminals()
                            .flat_map(|terminal| &terminal.child_presentations)
                            .any(|child| self.presentation_id == Some(&child.presentation_id))
                    })?),
                    CloseScope::Tab | CloseScope::Context { .. } => return None,
                };
                Some(Standing {
                    terminal_context_id: &context.terminal_context_id,
                    tab,
                    panel,
                })
            })
        })
    }

    /// Whether the open Close that reaches `open` already removes just what this one would. A
    /// Panel's Close takes the Tab it empties, so it stays the same Close once its Panel is the
    /// last one there.
    pub(super) fn same(self, open: CloseReach<'_>) -> bool {
        match (self.scope, open.scope) {
            (CloseScope::Tab, CloseScope::Tab) => self.tab_id == open.tab_id,
            (CloseScope::Tab | CloseScope::Panel, CloseScope::Panel) => {
                self.panel_id.is_some() && self.panel_id == open.panel_id
            }
            (CloseScope::Child, CloseScope::Child) => self.presentation_id == open.presentation_id,
            _ => false,
        }
    }

    /// Whether it removes the Workspace that holds the Area of Tabs `context_id`.
    fn removes_context(self, context_id: &WorkbenchTerminalContextId) -> bool {
        matches!(self.scope, CloseScope::Context { other_contexts, .. }
            if self.terminal_context_id == context_id || other_contexts.contains(context_id))
    }

    /// Whether what it removes stands inside the wider thing `outer` removes.
    fn stands_inside(self, outer: CloseReach<'_>, snapshot: &Snapshot) -> bool {
        matches!(
            (outer.scope, self.scope),
            (
                CloseScope::Context { .. },
                CloseScope::Tab | CloseScope::Panel | CloseScope::Child
            ) | (CloseScope::Tab, CloseScope::Panel | CloseScope::Child)
                | (CloseScope::Panel, CloseScope::Child)
        ) && self
            .standing(snapshot)
            .is_some_and(|standing| match outer.scope {
                CloseScope::Context { .. } => outer.removes_context(standing.terminal_context_id),
                CloseScope::Tab => outer.tab_id == Some(&standing.tab.tab_id),
                CloseScope::Panel => standing
                    .panel
                    .is_some_and(|panel| outer.panel_id == Some(&panel.panel_id)),
                CloseScope::Child => false,
            })
    }
}

/// Why a Close cannot be accepted over one inside it.
pub(super) enum InnerRefusal {
    /// It stopped, and a conditional Close never renews what the Server gave up on.
    Confirmation,
    /// It cannot continue, or nothing may continue it now.
    Busy,
}

/// The renewal of a Close with every stopped one inside it, prepared before the answer that grants
/// it commits.
#[derive(Default)]
pub(super) struct PreparedCloseRenewal(Vec<(WorkbenchRequestId, PreparedRenewal)>);

impl WorkbenchAuthority {
    /// Whether an open Close removes this whole Tab, by itself or with its Workspace, so that
    /// nothing may change what the Tab holds.
    pub(in crate::workbench_authority) fn aggregate_close_fences_tab(
        &self,
        context_id: &WorkbenchTerminalContextId,
        tab_id: &WorkbenchTabId,
    ) -> bool {
        self.open_closes().any(|record| match record.scope {
            CloseScope::Tab => record.tab_id() == Some(tab_id),
            CloseScope::Panel | CloseScope::Child => false,
            CloseScope::Context { .. } => record.reach().removes_context(context_id),
        })
    }

    /// Whether an open Close removes this whole Panel, by itself, with its Tab or with its
    /// Workspace. A Close of one child terminal leaves the Panel in place, free to change.
    pub(in crate::workbench_authority) fn open_close_covers_panel(
        &self,
        context_id: &WorkbenchTerminalContextId,
        tab_id: &WorkbenchTabId,
        panel_id: &WorkbenchPanelId,
    ) -> bool {
        self.aggregate_close_fences_tab(context_id, tab_id)
            || self.open_closes().any(|record| {
                record.scope == CloseScope::Panel && record.panel_id() == Some(panel_id)
            })
    }

    /// Whether an open Close removes just this child terminal.
    pub(in crate::workbench_authority) fn open_close_names_child(
        &self,
        presentation_id: &TerminalPresentationId,
    ) -> bool {
        self.open_closes().any(|record| {
            record.scope == CloseScope::Child && record.presentation_id() == Some(presentation_id)
        })
    }

    /// Whether an open Close removes the Workspace holding this Area of Tabs, so that nothing may
    /// change what its Areas hold.
    pub(in crate::workbench_authority) fn open_close_fences_context(
        &self,
        context_id: &WorkbenchTerminalContextId,
    ) -> bool {
        self.open_closes()
            .any(|record| record.reach().removes_context(context_id))
    }

    /// The terminals of `members` that no open Close ends yet.
    pub(in crate::workbench_authority) fn terminals_left_to_close<'a>(
        &self,
        members: impl Iterator<Item = &'a WorkbenchTerminalTab>,
    ) -> Vec<WorkbenchTerminalTab> {
        let ending: BTreeSet<_> = self
            .open_closes()
            .flat_map(CloseRecord::members)
            .map(WorkbenchTerminalTab::presentation_id)
            .collect();
        members
            .filter(|member| !ending.contains(member.presentation_id()))
            .cloned()
            .collect()
    }

    /// Every Close that has not finished. The ledger's entry bound also bounds this scan.
    pub(super) fn open_closes(&self) -> impl Iterator<Item = &CloseRecord> {
        self.ledger
            .in_flight()
            .filter_map(|(_, entry)| match entry {
                RetainedRequest::TabClose(record) if !record.is_finished() => Some(&**record),
                _ => None,
            })
    }

    /// The open Closes inside what `outer` removes.
    fn closes_inside<'a>(&'a self, outer: CloseReach<'a>) -> impl Iterator<Item = &'a CloseRecord> {
        let snapshot = self.projection.snapshot();
        self.open_closes()
            .filter(move |record| record.reach().stands_inside(outer, snapshot))
    }

    /// Whether an open Close removes something wider that holds what `inner` removes.
    pub(super) fn wider_close_open(&self, inner: CloseReach<'_>) -> bool {
        let snapshot = self.projection.snapshot();
        self.open_closes()
            .any(|record| inner.stands_inside(record.reach(), snapshot))
    }

    /// Whether `outer` may be accepted over the open Closes inside it, with the renewals its
    /// commitment then owes the stopped ones. A `conditional` Close renews none, and `renew_at` is
    /// absent while nothing may continue one.
    pub(super) fn admit_over_inner_closes(
        &self,
        outer: CloseReach<'_>,
        conditional: bool,
        renew_at: Option<Instant>,
    ) -> Result<PreparedCloseRenewal, InnerRefusal> {
        let mut renewals = Vec::new();
        for record in self.closes_inside(outer) {
            if record.is_resumable() {
                if conditional {
                    return Err(InnerRefusal::Confirmation);
                }
                let renewal = renew_at
                    .and_then(|now| record.prepare_renewal(now))
                    .ok_or(InnerRefusal::Busy)?;
                renewals.push((record.command.request_id.clone(), renewal));
            } else if !record.removing() {
                return Err(InnerRefusal::Busy);
            }
        }
        Ok(PreparedCloseRenewal(renewals))
    }

    /// Whether the open Close `close` waits before it publishes: a Worktree operation holds it, or
    /// a Close inside it is still open.
    pub(super) fn close_waits(&self, close: &WorkbenchRequestId) -> bool {
        self.worktree_holds_close(close)
            || self
                .close_record(close)
                .is_some_and(|record| self.close_is_open_inside(record))
    }

    /// Whether a Close inside the open Close `record` is still open.
    pub(super) fn close_is_open_inside(&self, record: &CloseRecord) -> bool {
        !record.is_finished() && self.closes_inside(record.reach()).next().is_some()
    }

    /// The status a Close shows. While it is open the Closes inside it are part of it, so it shows
    /// the one furthest from done.
    pub(super) fn shown_close_status(&self, record: &CloseRecord) -> WorkbenchTabCloseStatus {
        let own = record.status();
        if record.is_finished() {
            return own;
        }
        self.closes_inside(record.reach())
            .map(CloseRecord::status)
            .fold(own, further_from_done)
    }

    /// Whether `record` or a Close inside it stopped until a person renews it, while no step of
    /// any of them is outstanding or has an unknown outcome.
    pub(super) fn close_is_resumable(&self, record: &CloseRecord) -> bool {
        if record.is_finished() {
            return false;
        }
        let mut stopped = false;
        for record in std::iter::once(record).chain(self.closes_inside(record.reach())) {
            if record.has_unknown() || record.has_outstanding() {
                return false;
            }
            stopped |= record.is_resumable();
        }
        stopped
    }

    /// `record` with the stopped Closes inside it: what renewing it continues.
    pub(super) fn closes_to_renew<'a>(
        &'a self,
        record: &'a CloseRecord,
    ) -> impl Iterator<Item = &'a CloseRecord> {
        std::iter::once(record).chain(
            self.closes_inside(record.reach())
                .filter(|inner| inner.is_resumable()),
        )
    }

    /// Prepares the renewal of `record` while it [is resumable](Self::close_is_resumable). It
    /// always starts a new attempt of `record` itself.
    pub(super) fn prepare_close_renewal(
        &self,
        record: &CloseRecord,
        now: Instant,
    ) -> Option<PreparedCloseRenewal> {
        if !self.close_is_resumable(record) {
            return None;
        }
        self.closes_to_renew(record)
            .map(|record| {
                Some((
                    record.command.request_id.clone(),
                    record.prepare_renewal(now)?,
                ))
            })
            .collect::<Option<_>>()
            .map(PreparedCloseRenewal)
    }

    /// Commits a prepared renewal under the gate that prepared it. With `confirmed`, a person's
    /// ordinary Close asked for it, which each conditional Close it renews then carries.
    pub(super) fn commit_close_renewal(&mut self, renewal: PreparedCloseRenewal, confirmed: bool) {
        for (close, renewal) in renewal.0 {
            if let Some(record) = self.close_record_mut(&close) {
                record.commit_renewal(renewal, confirmed);
            }
        }
    }
}

/// The one of two statuses further from done, `first` between equals: an unknown outcome, then work
/// in progress, then a stop before or after the terminal's disposal.
pub(super) fn further_from_done(
    first: WorkbenchTabCloseStatus,
    second: WorkbenchTabCloseStatus,
) -> WorkbenchTabCloseStatus {
    let left = |status: &WorkbenchTabCloseStatus| match status {
        WorkbenchTabCloseStatus::OutcomeUnknown { .. } => 5,
        WorkbenchTabCloseStatus::Closing { .. } => 4,
        WorkbenchTabCloseStatus::CleanupBlocked { .. } => 3,
        WorkbenchTabCloseStatus::DisposedAwaitingPublication {
            reason:
                WorkbenchTabClosePublicationReason::TargetCleanupPending
                | WorkbenchTabClosePublicationReason::Preparing,
            resumable: false,
        } => 1,
        WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. } => 2,
        WorkbenchTabCloseStatus::Closed { .. } => 0,
    };
    if left(&second) > left(&first) {
        second
    } else {
        first
    }
}
