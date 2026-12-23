//! Move to…: the places the content of a Panel of the selected Tab can go, as its key and the
//! global menu list them, and the `content.move` a row sends; where a drag of a Panel's title
//! released, the move of that Panel; and showing what a move of this window's put elsewhere once
//! the layout holds it. Only a Session that serves the Area commands is offered them, so no row or
//! drag reaches an earlier one.

use super::{ActionBuildError, WorkbenchClientUi};
use crate::action_menu::{MenuAction, MenuTarget};
use crate::client_actions::ContentMove;
use crate::client_view::ClientActionDisposition;
use crate::localization::{ContentMoveLabel, MenuUnavailable};
use crate::tui_hit_map::{DrawnPanelTitle, DropDestination};
use crate::workbench_client::mailbox::MutationAdmissionError;
use crate::workbench_projection::ClientContent;
use crate::workbench_state::{
    AreaRequest, ContentDestination, DrawnContentTarget, PanelPlace, WorkbenchClientState,
};
use std::sync::Arc;

/// The rows Move to… lists for one content, with their labels, under the content's own name.
pub(super) struct ContentMoves {
    pub(super) title: String,
    pub(super) rows: Vec<(ContentMove, String)>,
    pub(super) notes: super::area_moves::AreaNotes,
}

impl WorkbenchClientUi {
    /// The Panel the selected Tab focuses, which the global menu's Panel rows act on.
    pub(super) fn focused_panel_id(&self) -> Option<orchbee_workbench_protocol::WorkbenchPanelId> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        Some(tab.panel(active.panel_index())?.panel_id().clone())
    }

    /// The focused Panel's shown content, which Move to… opens on from its key or the global menu.
    pub(super) fn focused_content(&self) -> Option<DrawnContentTarget> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        let panel = tab.panel(active.panel_index())?;
        let shown = state.shown_content(panel)?.identity().to_owned();
        Some(DrawnContentTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            content: shown,
        })
    }

    /// `Ctrl+b .`: Move to… for the focused Panel's shown content. A press that opens nothing says
    /// so.
    pub(super) fn open_content_moves(&mut self) -> ClientActionDisposition {
        let opened = self.serves_area_commands()
            && self.focused_content().is_some_and(|content| {
                self.open_action_menu(MenuTarget::ContentMoves(content), None, false)
            });
        if !opened {
            self.note_action_menu_unavailable();
        }
        ClientActionDisposition::KeepNavigator
    }

    /// What Move to… lists for `drawn`, in the order the GUI's list has: a new Tab, a new floating
    /// window, the other Tabs of its Area, each of which it splits at the right, the other Areas of
    /// its Workspace, the layout's in its order and then each floating window, and the other
    /// Workspaces; an Area with no other Tab says so on a grey row. A Panel holds one content, so
    /// no row joins or splits a Panel. Nothing while the content is no longer where the list names
    /// it.
    pub(super) fn content_moves(&self, drawn: &DrawnContentTarget) -> Option<ContentMoves> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tabs = state.cache().tabs();
        let tab = tabs.get(active.index())?;
        if tab.tab_id() != &drawn.tab {
            return None;
        }
        let panel = tab.panel(tab.panel_index(&drawn.panel)?)?;
        let position = panel.content_position(&drawn.content)?;
        let locale = self.authored_locale();
        let view = self.view();
        let title = match panel.contents().get(position)? {
            ClientContent::Terminal(terminal) => view
                .presentation_label(panel, terminal.primary(), locale)
                .into_owned(),
            ClientContent::File(file) => file.label().to_owned(),
            ClientContent::Web(page) => page.label().to_owned(),
            ClientContent::Processes(_) => locale.processes_page_name().to_owned(),
        };
        let label = |row| locale.content_move_label(row).to_owned();
        let mut rows = vec![
            (ContentMove::NewTab, label(ContentMoveLabel::NewTab)),
            (ContentMove::Float, label(ContentMoveLabel::Float)),
        ];
        // A Tab goes by the name its strip shows.
        let others: Vec<_> = (0..tabs.len())
            .filter_map(|index| view.tab(index))
            .filter(|other| other.tab_id() != tab.tab_id())
            .map(|other| {
                (
                    ContentMove::IntoTab(other.tab_id().clone()),
                    other.display_label(locale).into_owned(),
                )
            })
            .collect();
        if others.is_empty() {
            rows.push((ContentMove::NoOtherTab, label(ContentMoveLabel::NoOtherTab)));
        }
        rows.extend(others);
        let (areas, notes) = self.other_areas(state, locale);
        rows.extend(
            areas
                .into_iter()
                .map(|(area, name)| (ContentMove::Area(area), name)),
        );
        rows.extend(
            super::area_moves::other_workspaces(state)
                .into_iter()
                .map(|(area, name)| (ContentMove::Workspace(area), name)),
        );
        Some(ContentMoves { title, rows, notes })
    }

    /// Sends the move a row of Move to… names for the content `drawn` names.
    pub(super) fn move_content(
        &mut self,
        drawn: &DrawnContentTarget,
        row: &ContentMove,
    ) -> ClientActionDisposition {
        let destination = match row {
            ContentMove::NewTab => ContentDestination::NewTab { index: None },
            ContentMove::IntoTab(tab) => ContentDestination::Tab(tab.clone()),
            ContentMove::Area(context) | ContentMove::Workspace(context) => {
                ContentDestination::Area(context.clone())
            }
            ContentMove::Float => ContentDestination::Float,
            ContentMove::NoOtherTab => return ClientActionDisposition::KeepNavigator,
        };
        self.area_operation(
            &drawn.panel,
            AreaRequest::MoveContent {
                content: drawn.content.clone(),
                destination,
            },
        )
    }

    /// Moves the Panel of the selected Tab a drag of its title carried to where it was released.
    pub(super) fn drop_dragged(
        &mut self,
        subject: &DrawnPanelTitle,
        destination: &DropDestination,
    ) -> ClientActionDisposition {
        let selected = self.state.as_ref().and_then(|state| {
            let active = state.active()?;
            Some(state.cache().tabs().get(active.index())?.tab_id() == &subject.tab)
        });
        if self.modal_owns_input() || selected != Some(true) {
            return ClientActionDisposition::KeepNavigator;
        }
        let request = match destination {
            DropDestination::Split { panel, direction } => {
                AreaRequest::PlacePanel(PanelPlace::Beside {
                    panel: panel.clone(),
                    direction: *direction,
                })
            }
            DropDestination::NewTab { index } => {
                AreaRequest::PlacePanel(PanelPlace::NewTab { index: *index })
            }
            DropDestination::Float => AreaRequest::FloatPanel,
            DropDestination::AreaTab { area, index } => {
                AreaRequest::PlacePanel(PanelPlace::AreaTab {
                    area: area.clone(),
                    index: *index,
                })
            }
            DropDestination::AreaSplit {
                area,
                tab,
                panel,
                direction,
            } => AreaRequest::PlacePanel(PanelPlace::AreaSplit {
                area: area.clone(),
                tab: tab.clone(),
                panel: panel.clone(),
                direction: *direction,
            }),
        };
        self.area_operation(&subject.panel, request)
    }

    /// Admits one Area request of the Panel `panel` of the selected Tab, as a split or a move of
    /// the whole Panel is admitted. A Session that does not serve the Area commands takes none.
    pub(super) fn area_operation(
        &mut self,
        panel: &orchbee_workbench_protocol::WorkbenchPanelId,
        request: AreaRequest,
    ) -> ClientActionDisposition {
        if !self.serves_area_commands() || self.panel_close_confirmation_armed() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(deadline) = self
            .clock
            .now()
            .checked_add(crate::workbench_state::OPERATION_TOTAL)
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_panel_for(
            state,
            deadline,
            &self.clock,
            |state, request_id| {
                state
                    .plan_area(request_id, panel, &request, deadline)
                    .ok_or(ActionBuildError::Busy)
            },
            |state, operation| {
                state
                    .begin_panel(operation.clone())
                    .then_some(())
                    .ok_or(ActionBuildError::Busy)
            },
        );
        match result {
            Ok(_) => ClientActionDisposition::DismissNavigator,
            Err(MutationAdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                ClientActionDisposition::KeepNavigator
            }
            Err(_) => ClientActionDisposition::KeepNavigator,
        }
    }

    /// The person acted since sending a move: this window stays where it is.
    pub(super) fn forget_moved(&mut self) {
        if let Some(state) = self.state.as_mut() {
            state.forget_moved();
        }
    }

    /// Shows what a move of this window's put where it landed, once the layout holds it: by a
    /// Switch in the Area this window shows, else by showing the landing's Area.
    pub(super) fn follow_moved(&mut self) -> bool {
        if self.retirement_failure.is_some() {
            return false;
        }
        let Some((location, target)) = self
            .state
            .as_mut()
            .and_then(WorkbenchClientState::take_moved)
        else {
            return false;
        };
        if self
            .state
            .as_ref()
            .is_none_or(|state| state.cache().location() != &location)
        {
            return self
                .select_location_landing(location, Some(target))
                .is_some();
        }
        let Some((index, choice)) = self
            .state
            .as_ref()
            .and_then(|state| state.moved_switch(&target))
        else {
            return false;
        };
        self.select_content(index, &target.panel, &choice)
    }
}

/// Why a row of the Move to… list `entry` is grey, as the GUI's list says: a new Tab for all a Tab
/// holds would only move the Tab, and a new floating window for all a floating window holds would
/// only move the window. A row that says its list holds nothing is grey too.
pub(super) fn unavailable(
    entry: &MenuTarget,
    state: Option<&WorkbenchClientState>,
    action: &MenuAction,
) -> Option<MenuUnavailable> {
    let (MenuTarget::ContentMoves(drawn), MenuAction::MoveContent(row)) = (entry, action) else {
        return None;
    };
    let state = state?;
    let tabs = state.cache().tabs();
    let tab = tabs.get(state.cache().tab_index(&drawn.tab)?)?;
    match row {
        ContentMove::NewTab => (tab.panel_count() == 1).then_some(MenuUnavailable::AloneInTab),
        ContentMove::Float => state
            .alone_in_floating_area(&drawn.panel, true)
            .then_some(MenuUnavailable::AloneInFloatingWindow),
        ContentMove::NoOtherTab => Some(MenuUnavailable::NothingListed),
        ContentMove::IntoTab(_) | ContentMove::Area(_) | ContentMove::Workspace(_) => None,
    }
}
