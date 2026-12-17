//! What this window shows after a move it made. The window that moves a content, a Panel or the
//! Tabs of a floating Area shows what it moved where it landed, and the keyboard follows, while
//! the person has not acted since sending it and the window still shows the Area it moved it
//! from, or the move took that Area away. A landing in that Area shows with the commit's own
//! layout; one elsewhere shows once the layout this window holds has the commit. Other windows go
//! on showing what they showed.

use super::{ContentChoice, WorkbenchClientState};
use crate::client_actions::MovedTabs;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{
    WorkbenchPanelId, WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId,
    WorkbenchTerminalContextId,
};

/// Where this window shows what a move put somewhere: the Tab and Panel it landed in, and what
/// that Panel shows, the moved content or what a moved Panel showed; without it, what the Panel
/// shows in this window.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MovedTarget {
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
    pub(crate) shown: Option<ContentChoice>,
}

/// A move of this window's that it goes on to show.
#[derive(Debug)]
pub(super) enum Moved {
    /// The move `request_id` is on its way.
    Sent(WorkbenchRequestId),
    /// It landed, in the Area `terminal_context_id`, from the commit's `revision`.
    Landed {
        origin: ClientContextLocation,
        terminal_context_id: WorkbenchTerminalContextId,
        target: MovedTarget,
        revision: WorkbenchRevision,
    },
}

impl WorkbenchClientState {
    /// Whether this window shows what the move `request_id` lands, the person not having acted
    /// since sending it.
    pub(super) fn follows_move(&self, request_id: &WorkbenchRequestId) -> bool {
        matches!(&self.moved, Some(Moved::Sent(sent)) if sent == request_id)
    }

    /// The person acted since: what this window moved stays where it is, out of view if it is.
    pub(crate) fn forget_moved(&mut self) {
        self.moved = None;
    }

    /// Notes the move `request_id` this window sent outside its own requests, which it goes on to
    /// show where it lands; a resend of `previous` goes on only while that one was followed.
    pub(crate) fn note_move_sent(
        &mut self,
        request_id: WorkbenchRequestId,
        previous: Option<&WorkbenchRequestId>,
    ) {
        if previous.is_none_or(|previous| self.follows_move(previous)) {
            self.moved = Some(Moved::Sent(request_id));
        }
    }

    /// Notes where such a move, `request_id`, landed: `target` in the Area `terminal_context_id`,
    /// by the commit's `revision`, sent while this window showed `origin`.
    pub(crate) fn note_move_landed(
        &mut self,
        request_id: &WorkbenchRequestId,
        origin: ClientContextLocation,
        terminal_context_id: WorkbenchTerminalContextId,
        target: MovedTarget,
        revision: WorkbenchRevision,
    ) {
        if self.follows_move(request_id) {
            self.moved = Some(Moved::Landed {
                origin,
                terminal_context_id,
                target,
                revision,
            });
        }
    }

    /// The Panel the Tab `moved`, or a moved group's first Tab, shows where it lands: the one this
    /// window last focused in it in the Area `from`, else its first.
    pub(crate) fn remembered_panel(
        &self,
        from: &WorkbenchTerminalContextId,
        moved: &MovedTabs,
    ) -> Option<WorkbenchPanelId> {
        let tabs = self.cache.context_tabs(from)?;
        let tab = tabs.iter().find(|tab| match moved {
            MovedTabs::Tab(id) => tab.tab_id() == id,
            MovedTabs::Group(group) => tab.group().is_some_and(|member| &member.group_id == group),
        })?;
        let index = self
            .navigation_memory
            .panel_index(&self.cache.location_of(from)?, tab);
        Some(
            tab.panel(index)
                .or_else(|| tab.panel(0))?
                .panel_id()
                .clone(),
        )
    }

    /// Whether this window shows `target` as its layout stands: its Panel focused in the selected
    /// Tab, showing what it names.
    pub(super) fn shows_moved(&self, target: &MovedTarget) -> bool {
        let Some(tab) = self
            .active()
            .and_then(|active| self.cache.tabs().get(active.index()))
        else {
            return false;
        };
        tab.tab_id() == &target.tab
            && self.focus_panel_id() == Some(&target.panel)
            && tab.panel_by_id(&target.panel).is_some_and(|panel| {
                target.shown.as_ref().is_none_or(|choice| {
                    self.shown_content(panel)
                        .is_some_and(|shown| choice.is(shown))
                })
            })
    }

    /// The Switch that shows `target` in the Area this window shows: its Tab's index and what its
    /// Panel then shows, the content `target` names while the Panel holds it, else what it shows
    /// here. `None` while this window shows it already, or once the layout no longer has it.
    pub(crate) fn moved_switch(&self, target: &MovedTarget) -> Option<(usize, ContentChoice)> {
        if self.shows_moved(target) {
            return None;
        }
        let index = self.cache.tab_index(&target.tab)?;
        let panel = self.cache.tabs().get(index)?.panel_by_id(&target.panel)?;
        let choice = target
            .shown
            .clone()
            .filter(|choice| choice.held_by(panel))
            .or_else(|| self.shown_content(panel).map(ContentChoice::shown))?;
        Some((index, choice))
    }

    /// Where this window shows what a move it made landed, once the layout it holds has the commit
    /// and it may switch: the landing's Area, and the Tab, Panel and content there. `None` until
    /// then, and for good once the window shows another Area than the one the move left, which the
    /// layout still holds, or the landing's Area is gone.
    pub(crate) fn take_moved(&mut self) -> Option<(ClientContextLocation, MovedTarget)> {
        let Some(Moved::Landed { revision, .. }) = &self.moved else {
            return None;
        };
        if self.cache.revision() < *revision || !self.context_selection_available() {
            return None;
        }
        let Some(Moved::Landed {
            origin,
            terminal_context_id,
            target,
            ..
        }) = self.moved.take()
        else {
            return None;
        };
        let here = self.cache.location();
        if here != &origin && self.cache.holds_location(&origin) {
            return None;
        }
        let location = self.cache.location_of(&terminal_context_id)?;
        (&location == here || self.selectable_location(&location)).then_some((location, target))
    }
}
