//! Native UI admission for exact link clicks; this adapter revalidates the current painted source,
//! says where a web address no plugin takes goes, and translates lane state into notices without
//! resolving content or performing effects.

use super::{WorkbenchClientNotice, WorkbenchClientUi};
use crate::{
    terminal_content::SnapshotMember,
    terminal_link_activation::{Admission, PaintedLinkSource, WebRoute},
    tui_capabilities::Capability,
    workbench_client::input::{PaneAdmission, PointerSelectionCell},
};
use orchbee_workbench_protocol::{WebContentUrl, WorkbenchPlacement};

impl WorkbenchClientUi {
    /// Revalidate and admit one pointer-owned source without changing focus or terminal control.
    pub(in crate::workbench_client) fn pointer_link(
        &mut self,
        source: PaintedLinkSource,
        cell: PointerSelectionCell,
    ) -> PaneAdmission {
        if self.retirement_failure.is_some() {
            return PaneAdmission::Rejected;
        }
        let current = self.view().painted_link_source(source.pane.pane().panel());
        if current.as_ref() != Some(&source) {
            self.report_link_notice(WorkbenchClientNotice::LinkFailed);
            return PaneAdmission::Rejected;
        }
        let web = self.link_route(&source.member);
        // A host without a system browser takes a click only where the address may open here.
        if !(web.browser || web.reaches_orchbee()) {
            self.report_link_notice(WorkbenchClientNotice::Unsupported(Capability::Browser));
            return PaneAdmission::Rejected;
        }
        match self.links.admit(source, (cell.column, cell.row), web) {
            Admission::Accepted => {
                self.clear_synchronous_link_notice();
                PaneAdmission::Admitted
            }
            Admission::Busy => {
                self.report_link_notice(WorkbenchClientNotice::LinkBusy);
                PaneAdmission::Busy
            }
            Admission::Unavailable => {
                self.report_link_notice(WorkbenchClientNotice::LinkFailed);
                PaneAdmission::Rejected
            }
        }
    }

    /// Where a web address clicked in the terminal `member` goes once no plugin takes it: as the
    /// link setting says while the Server offers web pages, else to the system browser.
    pub(super) fn link_route(&self, member: &SnapshotMember) -> WebRoute {
        let remote = self.state.as_ref().is_some_and(|state| {
            crate::machine_marks::Placements::of(
                state.cache().canonical_snapshot(),
                &member.context,
            )
            .terminal(&member.presentation)
            .is_some_and(|(machine, _)| *machine != WorkbenchPlacement::Local)
        });
        WebRoute {
            opening: self.serves_web_pages().then_some(self.link_opening),
            remote,
            browser: self.capabilities.supports(Capability::Browser),
        }
    }

    /// Opens `address` in the system browser, or says why not; true once the browser was asked.
    pub(super) fn browse(&mut self, address: &str) -> bool {
        let admission = WebContentUrl::parse(address)
            .map_or(Admission::Unavailable, |url| self.links.admit_browser(url));
        match admission {
            Admission::Accepted => self.clear_synchronous_link_notice(),
            Admission::Busy => self.report_link_notice(WorkbenchClientNotice::LinkBusy),
            Admission::Unavailable => self.report_link_notice(WorkbenchClientNotice::LinkFailed),
        }
        admission == Admission::Accepted
    }

    pub(super) fn report_link_notice(&mut self, notice: WorkbenchClientNotice) {
        self.links.clear_notice();
        self.command_notice.set(
            self.clock
                .now()
                .checked_add(std::time::Duration::from_secs(3))
                .map(|until| (notice, until)),
        );
    }

    pub(super) fn clear_synchronous_link_notice(&mut self) {
        self.command_notice.clear_if(|notice| {
            matches!(
                notice,
                WorkbenchClientNotice::LinkBusy | WorkbenchClientNotice::LinkFailed
            )
        });
    }
}

#[cfg(test)]
mod tests;
