//! Where the Tab that `content.move`, `panel.relocate`, `content.file.open` or `content.web.open`
//! opens in an existing Area of Tabs stands: at its `index`, a boundary among the Area's Tabs
//! before the move, right after a named Tab, else at the end.

use super::PlanFailure;
use orchbee_workbench_protocol::{
    PanelNode, Tab, TerminalContext, WorkbenchLabel, WorkbenchRejectionReason, WorkbenchTabId,
    WorkbenchTabInsertIndex,
};

/// The position the new Tab takes once the move took its source out of the Area; none appends.
#[derive(Clone, Copy, Debug, Default)]
pub(super) struct NewTabPlace(Option<usize>);

impl NewTabPlace {
    /// Resolves `index` among `target`'s Tabs before the move, counting the source Tab at
    /// `closing` that the move closes there. Past the end is `tab-unavailable`. Before a pinned
    /// Tab the move leaves is `tab-move-order-conflict`, as `tab.create`'s `after-tab` placement
    /// among pinned Tabs is.
    pub(super) fn resolve(
        target: &TerminalContext,
        index: Option<WorkbenchTabInsertIndex>,
        closing: Option<usize>,
    ) -> Result<Self, PlanFailure> {
        let Some(boundary) = index.map(WorkbenchTabInsertIndex::value) else {
            return Ok(Self(None));
        };
        let following = target.tabs.get(boundary..).ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TabUnavailable,
        ))?;
        if following
            .iter()
            .enumerate()
            .any(|(offset, tab)| tab.pinned && closing != Some(boundary + offset))
        {
            return Err(PlanFailure::Rejected(
                WorkbenchRejectionReason::TabMoveOrderConflict,
            ));
        }
        Ok(Self(Some(
            boundary - usize::from(closing.is_some_and(|source| source < boundary)),
        )))
    }

    /// The place right after the Tab at `position` of `target`, past its pinned Tabs, which an
    /// unpinned Tab never stands among.
    pub(super) fn after(target: &TerminalContext, position: usize) -> Self {
        let pinned = target.tabs.iter().take_while(|tab| tab.pinned).count();
        Self(Some((position + 1).max(pinned).min(target.tabs.len())))
    }

    /// Opens the unpinned Tab `tab_id` holding `root` at its place in `target`, once the move took
    /// its source out, named `label` or else automatically by its position. Placed at an index, it
    /// joins the group of the Tab it follows, as `after-tab` placement does; appended, it joins
    /// none.
    pub(super) fn open(
        self,
        target: &mut TerminalContext,
        tab_id: WorkbenchTabId,
        label: Option<&WorkbenchLabel>,
        root: PanelNode,
    ) -> Result<(), PlanFailure> {
        let (position, group_id) = match self.0 {
            None => (target.tabs.len(), None),
            Some(position) => {
                let group_id = match position.checked_sub(1) {
                    Some(before) => target
                        .tabs
                        .get(before)
                        .ok_or(PlanFailure::Internal)?
                        .group_id
                        .clone(),
                    None => None,
                };
                (position, group_id)
            }
        };
        if position > target.tabs.len() {
            return Err(PlanFailure::Internal);
        }
        target.tabs.insert(
            position,
            Tab {
                machine: None,
                automatic_label: label.is_none(),
                label: label.map_or_else(
                    || (position + 1).to_string(),
                    |label| label.as_str().to_owned(),
                ),
                tab_id,
                group_id,
                pinned: false,
                root,
            },
        );
        Ok(())
    }
}
