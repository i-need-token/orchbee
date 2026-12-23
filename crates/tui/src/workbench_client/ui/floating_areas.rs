//! This window's floating Areas: `Ctrl+b F` walks the current Workspace's Areas of Tabs, those of
//! its layout and then each floating Area, a floating Area shows expanded in place of the layout,
//! and shrinking it leaves it picture-in-picture. Floating a Panel or content, merging a floating
//! Area back and closing one go to the Server as Area commands, so only a Session that serves them
//! is offered any of it. `apps/orchbee/docs/workbench-client-runtime.md` owns the rules.

use super::{WorkbenchClientUi, WorkbenchClientView};
use crate::client_view::ClientActionDisposition;
use crate::localization::Locale;
use crate::read_only_view::ReadOnlyTarget;
use crate::tui_hit_map::FloatingAreaControl;
use crate::workbench_projection::ShownContent;
use crate::workbench_state::{
    AreaRequest, AreaSummary, FloatingBox, FloatingMode, WorkbenchClientState,
};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::WorkbenchTerminalContextId;

impl<'a> WorkbenchClientView<'a> {
    /// The terminal `target` as a pane's read-only view last read it, once the view holds a frame.
    pub(crate) fn panel_view(&self, target: &ReadOnlyTarget) -> Option<&'a TerminalTextFrame> {
        self.panel_views?.frame(target)
    }

    /// `summary` with the names this window shows for it: its Tab's as the Tab's strip names it,
    /// and that of the content a restore shows as the content's tab names it.
    fn named(&self, mut summary: AreaSummary, locale: Locale) -> AreaSummary {
        let names = self.state.as_ref().and_then(|state| {
            state.read_area_shown(&summary.terminal_context_id, |shown| {
                let content = shown.panel.zip(shown.content);
                let tab = shown.tab.automatic_label().then(|| {
                    super::automatic_label(
                        content.and_then(|(panel, content)| {
                            self.content_automatic_name(panel, content)
                        }),
                        shown.position,
                        locale,
                    )
                    .into_owned()
                });
                let content = content.map(|(panel, content)| match content {
                    ShownContent::Terminal { terminal, .. } => self
                        .presentation_label(panel, terminal.primary(), locale)
                        .into_owned(),
                    ShownContent::File(_) | ShownContent::Web(_) | ShownContent::Processes(_) => {
                        content
                            .label()
                            .unwrap_or_else(|| locale.processes_page_name())
                            .to_owned()
                    }
                });
                (tab, content)
            })
        });
        if let Some((tab, content)) = names {
            if let Some(tab) = tab {
                summary.name = tab;
            }
            if let Some(content) = content {
                summary.shown = content;
            }
        }
        summary
    }
}

impl WorkbenchClientView<'_> {
    /// Whether this window shows one of the current Workspace's floating Areas in place of the
    /// layout.
    pub(crate) fn shows_floating_area(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.shows_floating_area())
    }

    /// Whether the floating Area this window shows holds one Tab of one Panel, which a new floating
    /// window would only move whole.
    pub(crate) fn lone_floating_panel(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.lone_floating_panel())
    }

    /// Whether a drag of a Panel's title moves it.
    pub(crate) const fn content_drags(&self) -> bool {
        self.content_drags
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
    pub(crate) fn pictures_in_picture(&self, locale: Locale) -> Vec<AreaSummary> {
        self.state.as_ref().map_or_else(Vec::new, |state| {
            state
                .pictures_in_picture()
                .into_iter()
                .map(|summary| self.named(summary, locale))
                .collect()
        })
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

    /// The current Workspace's floating windows this window shows as a box or expanded, the
    /// bottom of the stack first.
    pub(crate) fn floating_boxes(&self) -> Vec<FloatingBox> {
        self.state
            .as_ref()
            .map_or_else(Vec::new, |state| state.floating_boxes())
    }

    /// How the floating Area this window shows shows: `None` while it shows the layout.
    pub(crate) fn shown_floating_mode(&self) -> Option<FloatingMode> {
        let state = self.state.as_ref()?;
        let shown = state.shown_area_id()?;
        state
            .floating_boxes()
            .into_iter()
            .find(|window| &window.terminal_context_id == shown)
            .map(|window| window.mode)
    }

    /// The Area of Tabs this window shows.
    pub(crate) fn shown_area_id(&self) -> Option<&WorkbenchTerminalContextId> {
        self.state.as_ref()?.shown_area_id()
    }

    /// The name and contents of the current Workspace's Area of Tabs `terminal_context_id`.
    pub(crate) fn area_named(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
        locale: Locale,
    ) -> Option<AreaSummary> {
        let summary = self.state.as_ref()?.area_named(terminal_context_id)?;
        Some(self.named(summary, locale))
    }
}

impl WorkbenchClientUi {
    /// `Ctrl+b F`: shows the current Workspace's next Area of Tabs, from those its layout splits,
    /// in its order, through each floating Area and back, restoring a picture-in-picture it
    /// reaches.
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

    /// Activates one painted control of a floating Area, or of an Area of Tabs this window draws
    /// without the focus.
    pub(super) fn activate_floating_area(
        &mut self,
        control: &FloatingAreaControl,
    ) -> ClientActionDisposition {
        match control {
            FloatingAreaControl::Shrink(terminal_context_id) => {
                if self.shows_area(terminal_context_id) {
                    return self.shrink_floating_area();
                }
                // A window this window does not focus goes to picture-in-picture where it stands,
                // and the focus stays.
                if let Some(state) = self.state.as_mut() {
                    state.set_floating_mode(terminal_context_id, FloatingMode::Picture);
                }
                ClientActionDisposition::KeepNavigator
            }
            FloatingAreaControl::Resize(terminal_context_id) => {
                if self.focus_area_at_once(terminal_context_id) {
                    return self.resize_floating_area();
                }
                ClientActionDisposition::KeepNavigator
            }
            FloatingAreaControl::Close(terminal_context_id) => {
                if self.focus_area_at_once(terminal_context_id) {
                    return self.close_floating_area();
                }
                ClientActionDisposition::KeepNavigator
            }
            FloatingAreaControl::CloseTab { area, tab } => {
                if self.focus_area_at_once(area)
                    && !self.surface_blocks_close_initiation()
                    && let Some(location) = self
                        .state
                        .as_ref()
                        .map(|state| state.cache().location().clone())
                {
                    let _outcome = self.request_close_from_intent(
                        super::held_intent::CloseRequestIntent::DrawnTabClose {
                            location,
                            tab: tab.clone(),
                        },
                    );
                }
                ClientActionDisposition::KeepNavigator
            }
            FloatingAreaControl::ToggleGroup { area, group } => {
                if self.focus_area_at_once(area) {
                    return self.toggle_tab_group(group);
                }
                ClientActionDisposition::KeepNavigator
            }
            FloatingAreaControl::Restore(terminal_context_id)
            | FloatingAreaControl::Row(terminal_context_id) => {
                self.restore_floating_area(terminal_context_id)
            }
            FloatingAreaControl::FocusPanel { area, tab, panel } => {
                if let Some(state) = self.state.as_mut()
                    && let Some(location) = state.cache().location_of(area)
                {
                    state.prefer_panel(&location, tab, panel);
                }
                self.restore_floating_area(area)
            }
            FloatingAreaControl::SelectTab { area, tab } => {
                if let Some(state) = self.state.as_mut()
                    && let Some(location) = state.cache().location_of(area)
                {
                    state.prefer_tab(&location, tab);
                }
                self.restore_floating_area(area)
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
                    state.layout_location(),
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

    /// Expands the floating Area this window shows in a box over the whole layout, or returns it
    /// to its box.
    pub(super) fn resize_floating_area(&mut self) -> ClientActionDisposition {
        let mode = match self.view().shown_floating_mode() {
            Some(FloatingMode::Window) => FloatingMode::Expanded,
            Some(FloatingMode::Expanded) => FloatingMode::Window,
            Some(FloatingMode::Picture) | None => return ClientActionDisposition::KeepNavigator,
        };
        if let Some(state) = self.state.as_mut()
            && let Some(shown) = state.cache().terminal_context_id().cloned()
        {
            state.set_floating_mode(&shown, mode);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Whether this window focuses the Area of Tabs `terminal_context_id`.
    pub(crate) fn shows_area(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.state
            .as_ref()
            .and_then(|state| state.cache().terminal_context_id())
            == Some(terminal_context_id)
    }

    /// Focuses the Area of Tabs `terminal_context_id` and tells whether the focus is there now: it
    /// moves at once to an Area this window draws while nothing else is under way, and a press
    /// that waits for it acts on nothing more.
    fn focus_area_at_once(&mut self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.restore_floating_area(terminal_context_id);
        self.shows_area(terminal_context_id)
    }

    /// Shows and focuses the Area of Tabs `terminal_context_id` stands for: a floating Area in
    /// place of the layout, or one this window draws without the focus where it stands. The Area
    /// this window focuses stays as it is.
    pub(super) fn restore_floating_area(
        &mut self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> ClientActionDisposition {
        if self.shows_area(terminal_context_id) {
            return ClientActionDisposition::KeepNavigator;
        }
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

    /// Joins the floating Area this window shows to the end of the Area of Tabs its Workspace's
    /// layout takes the focus back on: the one this window focused last there, else the first.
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

    /// Puts the one Panel of the floating Area this window shows right of the Panels of the Tab the
    /// layout's Area it takes the focus back on shows.
    pub(super) fn dock_floating_area(&mut self) -> ClientActionDisposition {
        match self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::focus_panel_id)
            .cloned()
        {
            Some(panel) => self.area_operation(&panel, AreaRequest::DockFloating),
            None => ClientActionDisposition::KeepNavigator,
        }
    }

    /// The merge and close rows while this window shows a floating Area: the merge names the Tab
    /// the Area of Tabs the layout takes the focus back on shows, and the close how many contents
    /// it closes.
    pub(super) fn floating_rows(&self) -> Option<(String, String)> {
        let state = self
            .state
            .as_ref()
            .filter(|state| state.cache().shows_floating_area())?;
        let locale = self.authored_locale();
        let view = self.view();
        let docked = state
            .docked_area()
            .map(|summary| view.named(summary, locale));
        Some((
            locale.floating_merge_row(docked.as_ref().map(|area| area.name.as_str())),
            locale.floating_close(view.floating_contents()),
        ))
    }
}
