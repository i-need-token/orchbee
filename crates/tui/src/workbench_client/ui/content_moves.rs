//! Move to…: the places one content of a Panel of the selected Tab can go, as its key, the global
//! menu and a content tab's secondary button list them, and the `content.move` a row sends; where
//! a drag of a content tab or a Panel's title released, the move of that content or Panel; and
//! showing what a move of this window's put elsewhere once the layout holds it. Only a Session
//! that serves the Area commands is offered them, so no row or drag reaches an earlier one.

use super::{ActionBuildError, WorkbenchClientUi};
use crate::action_menu::{MenuAction, MenuTarget};
use crate::client_actions::ContentMove;
use crate::client_view::{ClientActionDisposition, PanelDirection};
use crate::localization::{ContentMoveLabel, MenuUnavailable};
use crate::tui_hit_map::{DragSubject, DropDestination};
use crate::workbench_client::mailbox::MutationAdmissionError;
use crate::workbench_projection::{ClientContent, ShownContent};
use crate::workbench_state::{
    AreaRequest, ContentDestination, DrawnContentTarget, PanelPlace, WorkbenchClientState,
};
use std::sync::Arc;

/// The rows Move to… lists for one content, with their labels, under the content's own name.
pub(super) struct ContentMoves {
    pub(super) title: String,
    pub(super) rows: Vec<(ContentMove, String)>,
    /// The floating windows among the Areas of Tabs it lists, whose rows say so.
    pub(super) floating: Vec<orchbee_workbench_protocol::WorkbenchTerminalContextId>,
}

impl WorkbenchClientUi {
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
            content: shown.clone(),
            shown,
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
    /// window, the splits, the other Panels of its Tab, the other Tabs of its Area, the other Areas
    /// of its Workspace, the layout's first and then each floating window, and the other
    /// Workspaces; a Tab with no other Panel and an Area with no other Tab say so on a grey row.
    /// Nothing while the content is no longer where the list names it.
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
        // A Panel goes by what it shows in this window, as its frame names it.
        let name = |panel, shown| match shown {
            ShownContent::Terminal { member, .. } => {
                view.presentation_label(panel, member, locale).into_owned()
            }
            ShownContent::File(file) => file.label().to_owned(),
        };
        let title = match panel.contents().get(position)? {
            ClientContent::Terminal(terminal) => view
                .presentation_label(panel, terminal.primary(), locale)
                .into_owned(),
            ClientContent::File(file) => file.label().to_owned(),
        };
        let label = |row| locale.content_move_label(row).to_owned();
        let mut rows = vec![
            (ContentMove::NewTab, label(ContentMoveLabel::NewTab)),
            (ContentMove::Float, label(ContentMoveLabel::Float)),
        ];
        for direction in [PanelDirection::Right, PanelDirection::Down] {
            rows.push((
                ContentMove::Split(direction),
                label(ContentMoveLabel::Split(direction)),
            ));
        }
        let panels: Vec<_> = (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .filter(|other| other.panel_id() != panel.panel_id())
            .filter_map(|other| {
                Some((
                    ContentMove::IntoPanel(other.panel_id().clone()),
                    name(other, state.shown_content(other)?),
                ))
            })
            .collect();
        if panels.is_empty() {
            rows.push((
                ContentMove::NoOtherPanel,
                label(ContentMoveLabel::NoOtherPanel),
            ));
        }
        rows.extend(panels);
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
        // An Area of Tabs goes by the Tab it shows, as its strip names that Tab.
        let here = state.cache().terminal_context_id();
        let mut floating = Vec::new();
        for (index, location) in state.cache().area_locations().into_iter().enumerate() {
            let Some(area) = location
                .terminal_context_id()
                .filter(|area| Some(*area) != here)
            else {
                continue;
            };
            let name = view.area_named(area, locale).map(|summary| summary.name);
            if index > 0 {
                floating.push(area.clone());
            }
            rows.push((
                ContentMove::Area(area.clone()),
                name.unwrap_or_else(|| label(ContentMoveLabel::Layout)),
            ));
        }
        let workspace_id = match state.cache().location() {
            crate::workbench_projection::ClientContextLocation::Workspace {
                workspace_id, ..
            } => Some(workspace_id),
            _ => None,
        };
        rows.extend(
            state
                .cache()
                .canonical_snapshot()
                .navigation
                .workspaces
                .iter()
                .filter(|workspace| Some(&workspace.workspace_id) != workspace_id)
                .map(|workspace| {
                    (
                        ContentMove::Workspace(workspace.terminal_context_id.clone()),
                        workspace.label.clone(),
                    )
                }),
        );
        Some(ContentMoves {
            title,
            rows,
            floating,
        })
    }

    /// Sends the move a row of Move to… names for the content `drawn` names.
    pub(super) fn move_content(
        &mut self,
        drawn: &DrawnContentTarget,
        row: &ContentMove,
    ) -> ClientActionDisposition {
        let destination = match row {
            ContentMove::NewTab => ContentDestination::NewTab { index: None },
            ContentMove::Split(direction) => ContentDestination::Split {
                beside: drawn.panel.clone(),
                direction: *direction,
            },
            ContentMove::IntoPanel(panel) => ContentDestination::Panel {
                panel: panel.clone(),
                index: None,
            },
            ContentMove::IntoTab(tab) => ContentDestination::Tab(tab.clone()),
            ContentMove::Area(context) | ContentMove::Workspace(context) => {
                ContentDestination::Area(context.clone())
            }
            ContentMove::Float => ContentDestination::Float,
            ContentMove::NoOtherPanel | ContentMove::NoOtherTab => {
                return ClientActionDisposition::KeepNavigator;
            }
        };
        self.area_operation(
            &drawn.panel,
            AreaRequest::MoveContent {
                content: drawn.content.clone(),
                destination,
            },
        )
    }

    /// Moves what a drag carried, one content or a whole Panel of the selected Tab, to where it
    /// was released.
    pub(super) fn drop_dragged(
        &mut self,
        subject: &DragSubject,
        destination: &DropDestination,
    ) -> ClientActionDisposition {
        let selected = self.state.as_ref().and_then(|state| {
            let active = state.active()?;
            Some(state.cache().tabs().get(active.index())?.tab_id() == subject.tab())
        });
        if self.modal_owns_input() || selected != Some(true) {
            return ClientActionDisposition::KeepNavigator;
        }
        let request = match (subject, destination) {
            (DragSubject::Content(drawn), destination) => AreaRequest::MoveContent {
                content: drawn.content.clone(),
                destination: match destination {
                    DropDestination::Join { panel, index } => ContentDestination::Panel {
                        panel: panel.clone(),
                        index: *index,
                    },
                    DropDestination::Split { panel, direction } => ContentDestination::Split {
                        beside: panel.clone(),
                        direction: *direction,
                    },
                    DropDestination::NewTab { index } => {
                        ContentDestination::NewTab { index: *index }
                    }
                    DropDestination::Float => ContentDestination::Float,
                },
            },
            (DragSubject::Panel(_), DropDestination::Join { panel, index }) => {
                AreaRequest::PlacePanel(PanelPlace::Join {
                    panel: panel.clone(),
                    index: *index,
                })
            }
            (DragSubject::Panel(_), DropDestination::Split { panel, direction }) => {
                AreaRequest::PlacePanel(PanelPlace::Beside {
                    panel: panel.clone(),
                    direction: *direction,
                })
            }
            (DragSubject::Panel(_), DropDestination::NewTab { index }) => {
                AreaRequest::PlacePanel(PanelPlace::NewTab { index: *index })
            }
            (DragSubject::Panel(_), DropDestination::Float) => AreaRequest::FloatPanel,
        };
        self.area_operation(subject.panel(), request)
    }

    /// Admits one Area request of the Panel `panel` of the selected Tab, as a split or a move of
    /// the whole Panel is admitted. A Session that does not serve the Area commands takes none.
    pub(super) fn area_operation(
        &mut self,
        panel: &orchbee_workbench_protocol::WorkbenchPanelId,
        request: AreaRequest,
    ) -> ClientActionDisposition {
        self.area_operation_launching(panel, request, None)
    }

    /// [`Self::area_operation`] of a request that starts a terminal with `launch`, the launch
    /// profile its new shell runs.
    pub(super) fn area_operation_launching(
        &mut self,
        panel: &orchbee_workbench_protocol::WorkbenchPanelId,
        request: AreaRequest,
        launch: Option<orchbee_workbench_protocol::LaunchSelection>,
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
                    .map(|operation| operation.with_child_launch(launch))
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
/// holds would only move the Tab, a new floating window for all a floating window holds would only
/// move the window, and a split from a Panel that holds nothing else would only move the Panel. A
/// row that says its list holds nothing is grey too.
pub(super) fn unavailable(
    entry: &MenuTarget,
    state: Option<&WorkbenchClientState>,
    action: &MenuAction,
) -> Option<MenuUnavailable> {
    let (
        MenuTarget::ContentMoves(drawn) | MenuTarget::Content(drawn),
        MenuAction::MoveContent(row),
    ) = (entry, action)
    else {
        return None;
    };
    let state = state?;
    let tabs = state.cache().tabs();
    let tab = tabs.get(state.cache().tab_index(&drawn.tab)?)?;
    let panel = tab.panel(tab.panel_index(&drawn.panel)?)?;
    let only_content = panel.contents().len() < 2;
    match row {
        ContentMove::NewTab => {
            (only_content && tab.panel_count() == 1).then_some(MenuUnavailable::AloneInTab)
        }
        ContentMove::Float => state
            .alone_in_floating_area(&drawn.panel, true)
            .then_some(MenuUnavailable::AloneInFloatingWindow),
        ContentMove::Split(_) => only_content.then_some(MenuUnavailable::OnlyContent),
        ContentMove::NoOtherPanel | ContentMove::NoOtherTab => Some(MenuUnavailable::NothingListed),
        ContentMove::IntoPanel(_)
        | ContentMove::IntoTab(_)
        | ContentMove::Area(_)
        | ContentMove::Workspace(_) => None,
    }
}
