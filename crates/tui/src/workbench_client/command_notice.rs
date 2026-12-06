//! The Workbench command notice: one bounded notice about a Workbench command, and the context
//! that names its subject.
//!
//! Client-local notices belong to `ClientView`; Settings and link notices take precedence in the
//! view model and keep their own owners.

// module-layer: state

use crate::localization::{NoticeContext, WorkbenchClientNotice};
use crate::workbench_state::PaneRef;
use orchbee_client_exchange::time::Instant;

#[derive(Default)]
pub(super) struct CommandNotice {
    shown: Option<(WorkbenchClientNotice, Instant)>,
    /// The pane whose refused resize the shown notice reports, which that terminal's end takes
    /// away.
    resize_of: Option<PaneRef>,
    /// Never cleared: the view pairs it with a notice only while that notice names it.
    context: Option<NoticeContext>,
}

impl CommandNotice {
    /// Replaces the notice; `None` clears it, including when a deadline cannot be represented.
    pub(super) fn set(&mut self, shown: Option<(WorkbenchClientNotice, Instant)>) {
        self.shown = shown;
        self.resize_of = None;
    }

    /// Replaces the notice with one about a refused resize of `pane`'s terminal.
    pub(super) fn set_for_resize(
        &mut self,
        shown: Option<(WorkbenchClientNotice, Instant)>,
        pane: PaneRef,
    ) {
        self.resize_of = shown.is_some().then_some(pane);
        self.shown = shown;
    }

    /// Clears the notice about a refused resize of `pane`'s terminal.
    pub(super) fn clear_resize_of(&mut self, pane: &PaneRef) {
        if self.resize_of.as_ref() == Some(pane) {
            self.shown = None;
            self.resize_of = None;
        }
    }

    /// Clears the notice only when `matches` admits it.
    pub(super) fn clear_if(&mut self, matches: impl FnOnce(&WorkbenchClientNotice) -> bool) {
        if self
            .shown
            .as_ref()
            .is_some_and(|(notice, _)| matches(notice))
        {
            self.shown = None;
            self.resize_of = None;
        }
    }

    /// Drops an expired notice and reports whether it did.
    pub(super) fn expire(&mut self, now: Instant) -> bool {
        if self.shown.is_some_and(|(_, until)| now >= until) {
            self.shown = None;
            self.resize_of = None;
            true
        } else {
            false
        }
    }

    /// The notice still shown at `now`.
    pub(super) fn current(&self, now: Instant) -> Option<WorkbenchClientNotice> {
        self.shown
            .filter(|(_, until)| now < *until)
            .map(|(notice, _)| notice)
    }

    pub(super) fn set_context(&mut self, context: NoticeContext) {
        self.context = Some(context);
    }

    pub(super) const fn context(&self) -> Option<&NoticeContext> {
        self.context.as_ref()
    }
}
