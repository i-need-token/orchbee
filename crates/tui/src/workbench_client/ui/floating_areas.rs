//! This window's floating Areas: `Ctrl+b F` walks the current Workspace's first Area of Tabs and
//! each floating Area, a floating Area shows expanded in place of the layout, and shrinking it
//! leaves it picture-in-picture. Floating a Panel or content, merging a floating Area back and
//! closing one go to the Server as Area commands, so only a Session that serves them is offered
//! any of it. `apps/orchbee/docs/workbench-client-runtime.md` owns the rules.

use super::{WorkbenchClientUi, WorkbenchClientView};
use crate::client_view::ClientActionDisposition;
use crate::read_only_view::ReadOnlyTarget;
use crate::tui_hit_map::FloatingAreaControl;
use crate::workbench_state::{AreaRequest, AreaSummary, FloatingMode, WorkbenchClientState};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;

impl WorkbenchClientView<'_> {
    /// Whether this window shows one of the current Workspace's floating Areas in place of the
    /// layout.
    pub(crate) fn shows_floating_area(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.shows_floating_area())
    }

    /// The contents of all Tabs and Panels of the floating Area this window shows, which its close
    /// names.
    pub(crate) fn floating_contents(&self) -> usize {
        self.state
            .as_ref()
            .map_or(0, |state| state.shown_area_contents())
    }

    /// The current Workspace's floating Areas this window shows as picture-in-picture, oldest
    /// first.
    pub(crate) fn pictures_in_picture(&self) -> Vec<AreaSummary> {
        self.state
            .as_ref()
            .map_or_else(Vec::new, |state| state.pictures_in_picture())
    }

    /// Whether a picture-in-picture can read the last line of its terminal.
    pub(crate) fn picture_views_available(&self) -> bool {
        self.pictures
            .is_some_and(crate::read_only_view::ReadOnlyViews::available)
    }

    /// The last line the terminal `target` shows, once a picture-in-picture's view of it holds a
    /// frame.
    pub(crate) fn picture_last_line(&self, target: &ReadOnlyTarget) -> Option<String> {
        self.pictures?.last_line(target)
    }
}

impl WorkbenchClientUi {
    /// `Ctrl+b F`: shows the current Workspace's next Area of Tabs, from its first Area through
    /// each floating Area and back, restoring a picture-in-picture it reaches.
    pub(super) fn next_area(&mut self) -> ClientActionDisposition {
        let next = self
            .state
            .as_ref()
            .filter(|_| self.serves_area_commands())
            .and_then(WorkbenchClientState::next_area_location);
        match next {
            Some(location) => {
                self.select_location(location);
            }
            None => self.note_action_menu_unavailable(),
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Activates one painted control of a floating Area.
    pub(super) fn activate_floating_area(
        &mut self,
        control: &FloatingAreaControl,
    ) -> ClientActionDisposition {
        match control {
            FloatingAreaControl::Shrink => self.shrink_floating_area(),
            FloatingAreaControl::Close => self.close_floating_area(),
            FloatingAreaControl::Restore(terminal_context_id) => {
                self.restore_floating_area(terminal_context_id)
            }
        }
    }

    /// Shows the layout again, leaving the floating Area this window showed picture-in-picture.
    pub(super) fn shrink_floating_area(&mut self) -> ClientActionDisposition {
        let shown = self
            .state
            .as_ref()
            .filter(|state| state.cache().shows_floating_area())
            .and_then(|state| {
                Some((
                    state.cache().terminal_context_id()?.clone(),
                    state.cache().docked_location().clone(),
                ))
            });
        if let Some((terminal_context_id, docked)) = shown
            && self.select_location(docked).is_some()
            && let Some(state) = self.state.as_mut()
        {
            state.set_floating_mode(&terminal_context_id, FloatingMode::Picture);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Shows the floating Area `terminal_context_id` stands for in place of the layout.
    pub(super) fn restore_floating_area(
        &mut self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> ClientActionDisposition {
        let location = self.state.as_ref().and_then(|state| {
            state
                .cache()
                .location_of(terminal_context_id)
                .filter(|location| state.selectable_location(location))
        });
        if let Some(location) = location {
            self.select_location(location);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Closes the floating Area this window shows: all its Tabs, which the Tab close asks about
    /// as it asks about any set of Tabs.
    pub(super) fn close_floating_area(&mut self) -> ClientActionDisposition {
        if self.serves_area_commands()
            && self
                .state
                .as_ref()
                .is_some_and(|state| state.cache().shows_floating_area())
        {
            return self.apply_tab_menu(crate::action_menu::MenuAction::CloseFloatingArea, None);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Joins the floating Area this window shows to the end of its Workspace's first Area of Tabs.
    pub(super) fn merge_floating_area(&mut self) -> ClientActionDisposition {
        match self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::focus_panel_id)
            .cloned()
        {
            Some(panel) => self.area_operation(&panel, AreaRequest::MergeFloating),
            None => ClientActionDisposition::KeepNavigator,
        }
    }

    /// The merge and close rows while this window shows a floating Area: the merge names the Tab
    /// the first Area of Tabs shows, and the close how many contents it closes.
    pub(super) fn floating_rows(&self) -> Option<(String, String)> {
        let state = self
            .state
            .as_ref()
            .filter(|state| state.cache().shows_floating_area())?;
        let locale = self.authored_locale();
        let contents = self.view().floating_contents();
        Some((
            locale.floating_merge_row(state.docked_area().as_ref().map(|area| area.name.as_str())),
            locale.floating_close(contents),
        ))
    }

    /// The person acted since floating a Panel or content: this window stays where it is.
    pub(super) fn forget_floated(&mut self) {
        if let Some(state) = self.state.as_mut() {
            state.forget_floated();
        }
    }

    /// Shows the floating Area a Panel or content this window floated stands in, once the layout
    /// holds it.
    pub(super) fn follow_floated_area(&mut self) -> bool {
        let Some(location) = self
            .state
            .as_mut()
            .and_then(WorkbenchClientState::take_floated_area)
        else {
            return false;
        };
        self.select_location(location).is_some()
    }
}
