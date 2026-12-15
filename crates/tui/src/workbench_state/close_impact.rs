//! Counts what a confirmed close ends from the terminal facts this Client holds: a committed
//! launch failure, a Host settlement on the attachment bound to that exact terminal, or the
//! Server's word that a machine stopped it for good. It grants no close authority and never counts
//! an unobserved terminal as ended.

use super::{PaneRef, WorkbenchClientState};
use crate::localization::CloseImpact;
use crate::workbench_projection::{ClientPanel, ClientPresentation, ClientTerminalBinding};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchPanelId, WorkbenchTabId};

/// The ends this Client observed beyond what a Presentation carries.
#[derive(Clone, Copy)]
pub(crate) struct ObservedEnds<'f> {
    /// Whether an exact attachment reported a Host settlement; the pane record ties that
    /// attachment to the one binding it attached, so a sibling Presentation of the same Panel stays
    /// unobserved.
    pub(crate) settled: &'f dyn Fn(&PaneRef) -> bool,
    /// Whether the Server names the Presentation among those whose terminal a machine stopped for
    /// good: nothing starts it again, and closing it ends nothing there.
    pub(crate) stopped: &'f dyn Fn(&TerminalPresentationId) -> bool,
}

impl WorkbenchClientState {
    /// Counts every Presentation of `panels`.
    fn close_impact<'p>(
        &self,
        panels: impl IntoIterator<Item = &'p ClientPanel>,
        ends: ObservedEnds<'_>,
    ) -> CloseImpact {
        let mut impact = CloseImpact::default();
        for panel in panels {
            let settled = self.settled_binding(panel, ends.settled);
            for member in panel.presentations() {
                count_member(&mut impact, member, settled, ends.stopped);
            }
        }
        impact
    }

    /// The binding of `panel`'s pane when its attachment reported a Host settlement.
    fn settled_binding(
        &self,
        panel: &ClientPanel,
        settled: &dyn Fn(&PaneRef) -> bool,
    ) -> Option<&ClientTerminalBinding> {
        self.pane_by_panel(panel.panel_id())
            .filter(|record| settled(&record.pane_ref()))
            .map(super::PaneRecord::binding)
    }

    /// Panel `panel` of Tab `tab` in the current projection.
    fn projected_panel(
        &self,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> Option<&ClientPanel> {
        let tab = &self.cache.tabs()[self.cache.tab_index(tab)?];
        tab.panel(tab.panel_index(panel)?)
    }

    /// Counts every terminal of `tabs`. A Tab missing from the current projection counts as one
    /// running terminal, so an unresolved scope never reads as already ended.
    pub(super) fn tabs_close_impact(
        &self,
        tabs: &[WorkbenchTabId],
        ends: ObservedEnds<'_>,
    ) -> CloseImpact {
        tabs.iter().fold(CloseImpact::default(), |total, id| {
            let impact = self.cache.tab_index(id).map_or(
                CloseImpact {
                    running: 1,
                    ended: 0,
                },
                |index| {
                    let tab = &self.cache.tabs()[index];
                    self.close_impact(
                        (0..tab.panel_count()).filter_map(|panel| tab.panel(panel)),
                        ends,
                    )
                },
            );
            CloseImpact {
                running: total.running + impact.running,
                ended: total.ended + impact.ended,
            }
        })
    }

    /// Counts the terminals of one Panel, or one running terminal when it is no longer projected.
    pub(super) fn panel_close_impact(
        &self,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
        ends: ObservedEnds<'_>,
    ) -> CloseImpact {
        self.projected_panel(tab, panel).map_or(
            CloseImpact {
                running: 1,
                ended: 0,
            },
            |panel| self.close_impact([panel], ends),
        )
    }

    /// Counts the one child terminal of a Panel that a child close ends, or one running terminal
    /// when it is no longer projected.
    pub(super) fn child_close_impact(
        &self,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
        child: &TerminalPresentationId,
        ends: ObservedEnds<'_>,
    ) -> CloseImpact {
        let mut impact = CloseImpact::default();
        match self.projected_panel(tab, panel).and_then(|panel| {
            let member = panel.presentation(panel.presentation_index(child)?)?;
            Some((member, self.settled_binding(panel, ends.settled)))
        }) {
            Some((member, settled)) => count_member(&mut impact, member, settled, ends.stopped),
            None => impact.running += 1,
        }
        impact
    }

    /// Counts the terminals of the one terminal content of a Panel that a content close ends, its
    /// main terminal with its children, or one running terminal when it is no longer projected.
    pub(super) fn content_close_impact(
        &self,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
        content: &str,
        ends: ObservedEnds<'_>,
    ) -> CloseImpact {
        let mut impact = CloseImpact::default();
        match self.projected_panel(tab, panel).and_then(|panel| {
            let terminal = panel
                .terminals()
                .find(|terminal| terminal.presentation_id().as_str() == content)?;
            Some((terminal, self.settled_binding(panel, ends.settled)))
        }) {
            Some((terminal, settled)) => {
                for member in terminal.presentations() {
                    count_member(&mut impact, member, settled, ends.stopped);
                }
            }
            None => impact.running += 1,
        }
        impact
    }
}

/// Counts `member` as ended once its launch failed, its own attachment, bound to `settled`,
/// reported a Host settlement, or a machine stopped it for good, and otherwise as running.
fn count_member(
    impact: &mut CloseImpact,
    member: &ClientPresentation,
    settled: Option<&ClientTerminalBinding>,
    stopped: &dyn Fn(&TerminalPresentationId) -> bool,
) {
    if member.launch_failure().is_some()
        || settled.is_some_and(|binding| member.binding() == Some(binding))
        || stopped(member.presentation_id())
    {
        impact.ended += 1;
    } else {
        impact.running += 1;
    }
}
