//! A window's focus returns once the Client that replaces its retired one can show it. A start
//! names a terminal alone, so where the window showed a file, or a Panel without a terminal, the
//! replacing Client starts at a terminal of the same Area of Tabs instead, and the Tab, Panel and
//! content the window showed wait for that start to settle. Input meanwhile reaches no terminal, as
//! during any navigation that has not landed. A focus moved first, by the person or by another
//! window, ends the wait, and so does its bound.

use super::{SelectionPlan, WorkbenchClientUi};
use crate::workbench_state::ContentChoice;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};
use std::time::Duration;

/// A start settles within its terminal's attach, which takes a few seconds on a loaded host. A
/// focus that returned later would no longer read as the window coming back, so the start's stays.
const WAIT: Duration = Duration::from_secs(5);

/// The focus a replacing Client owes its window.
pub(super) struct RejoinFocus {
    tab: WorkbenchTabId,
    panel: WorkbenchPanelId,
    choice: ContentChoice,
    /// The Tab and the Panel the start shows in its place, which only this return leaves.
    start: (WorkbenchTabId, WorkbenchPanelId),
    until: Instant,
}

impl WorkbenchClientUi {
    /// Whether the window still waits for the focus the Client this one replaces showed.
    pub(super) fn rejoin_focus_owed(&self) -> bool {
        self.rejoin_focus
            .as_ref()
            .is_some_and(|owed| self.clock.now() < owed.until)
    }

    /// Owes the window the Tab at `index`, `panel` there and `choice` in it, which the Client this
    /// one replaces showed, and shows them at once if this Client can take the switch.
    pub(super) fn owe_rejoin_focus(
        &mut self,
        (index, panel, choice): (usize, WorkbenchPanelId, ContentChoice),
    ) {
        let Some(state) = self.state.as_ref() else {
            return;
        };
        let (Some(tab), Some(start), Some(until)) = (
            state.cache().tabs().get(index),
            state.active(),
            self.clock.now().checked_add(WAIT),
        ) else {
            return;
        };
        self.rejoin_focus = Some(RejoinFocus {
            tab: tab.tab_id().clone(),
            panel,
            choice,
            start: (
                start.key().anchor().tab_id().clone(),
                start.key().panel().clone(),
            ),
            until,
        });
        self.follow_rejoin_focus();
    }

    /// Shows the owed focus once this Client can take the switch, which nothing announces: a
    /// refused admission tries again on a later tick.
    pub(super) fn follow_rejoin_focus(&mut self) -> bool {
        let Some(owed) = self.rejoin_focus.take() else {
            return false;
        };
        let Some(state) = self.state.as_ref() else {
            return true;
        };
        let at_start = state.active().is_some_and(|active| {
            active.key().anchor().tab_id() == &owed.start.0 && active.key().panel() == &owed.start.1
        });
        let Some(index) = state.cache().tab_index(&owed.tab).filter(|index| {
            state
                .cache()
                .tabs()
                .get(*index)
                .and_then(|tab| tab.panel_by_id(&owed.panel))
                .is_some_and(|panel| owed.choice.held_by(panel))
        }) else {
            return true;
        };
        if self.retirement_failure.is_some() || !at_start || self.clock.now() >= owed.until {
            return true;
        }
        if !matches!(
            state.plan_selection_index(index),
            SelectionPlan::Switch { .. } | SelectionPlan::NoOp
        ) || !self.select_content_unasked(index, &owed.panel, &owed.choice)
        {
            self.rejoin_focus = Some(owed);
            return false;
        }
        true
    }
}
