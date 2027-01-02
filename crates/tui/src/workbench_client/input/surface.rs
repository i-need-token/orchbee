//! Port vocabulary for surfaces and components that own input. [`SurfaceInput`] is local input
//! that stays with its owner: keys and pastes for a capture owner, editor mutations, hover,
//! provisional selection, cursor placement, strip paging, and the program input of an independent
//! popup. [`SurfaceAction`] is a committed gesture result, grouped by the feature that names and
//! owns it. A value aimed at a painted or captured incarnation carries the witness it was resolved
//! against, and the owner refuses it once that incarnation is gone; the witness-free `Cancel`,
//! `Exit`, and `Dismiss` end whichever episode is current.

use crate::workbench_state::workspace_setup::{SetupEdit, SetupToken};
use crate::workbench_state::worktree_launch::{WorktreeEdit, WorktreeToken};

use super::{DrawnPresentationTarget, RenameDraftToken, RenameEdit};
use crate::action_menu::{DrawnTabCreate, MenuTarget, MenuToken};
use crate::client_view::{ClientKey, KeyEvent};
use crate::confirmation_control::ConfirmationControl;
use orchbee_workbench_protocol::WorkbenchTabId;

/// One text entry for a capturing editor: a key, or a bracketed paste. `Paste(None)` reports a
/// paste the decoder refused, so the owner can end its paste state without inserting text.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TextEntry<'a> {
    Key(KeyEvent),
    Paste(Option<&'a str>),
}

/// One local input for the current input owner. None of these commits a product result by
/// itself; a captured key may still lead the owner to its own committed transition, exactly as
/// the owner's keymap defines.
pub enum SurfaceInput<'a> {
    /// Settings text entry for the exact painted Settings input snapshot.
    Settings {
        expected: crate::native_settings::SettingsInputContext,
        entry: TextEntry<'a>,
    },
    /// A key for the exact retained action-menu input snapshot.
    ActionMenu {
        expected: crate::action_menu::MenuInputContext,
        key: KeyEvent,
    },
    /// Idle pointer motion over a painted menu row; the owner reports whether the highlight
    /// moved.
    ActionMenuHover {
        source: &'a MenuTarget,
        token: MenuToken,
        row: usize,
    },
    /// Copy-mode text entry for the active copy episode.
    CopyMode(TextEntry<'a>),
    /// Copy cursor placement on the exact painted content surface: `start` at the press, then
    /// each drag step.
    CopyModeCell {
        token: crate::terminal_copy_mode::CopySurfaceToken,
        cell: crate::terminal_copy_mode::CopyModeCursor,
        start: bool,
    },
    /// A key for the exact captured Tab close confirmation.
    TabClose {
        token: crate::workbench_state::CloseConfirmationToken,
        key: ClientKey,
    },
    /// A key for the exact captured Panel close confirmation.
    PanelClose {
        token: crate::workbench_state::PanelCloseConfirmationToken,
        key: ClientKey,
    },
    /// A key for the exact captured Workspace or Project close confirmation.
    WorkspaceClose {
        token: crate::workbench_state::workspace_close::WorkspaceCloseToken,
        key: ClientKey,
    },
    /// A key for the exact Open Link box shown.
    LinkBox {
        token: crate::link_box::LinkBoxToken,
        key: ClientKey,
    },
    /// A key for the exact question before a program of a Ports & Processes page ends.
    EndQuestion {
        token: crate::processes_page::QuestionToken,
        key: ClientKey,
    },
    /// A key for the exact Start Agent picker capture episode.
    AgentBoard {
        episode: crate::agent_board::AgentBoardEpisodeToken,
        key: KeyEvent,
    },
    /// Pages the painted Tab strip window; a stale source changes nothing.
    TabStripPage {
        source: &'a DrawnTabCreate,
        start: &'a crate::workbench_state::TabStripStart,
    },
    /// Keeps a paged strip window across a pointer activation of a Tab painted in it.
    TabStripFollow {
        source: &'a DrawnTabCreate,
        tab: &'a WorkbenchTabId,
    },
    /// Decoded input for the program of an interactive independent popup.
    Popup {
        id: &'a orchbee_workbench_protocol::WorkbenchRequestId,
        item: &'a crate::terminal_events::DecodedItem,
    },
    /// Pointer input inside the painted content of an independent popup.
    PopupPointer {
        id: &'a orchbee_workbench_protocol::WorkbenchRequestId,
        content: ratatui::layout::Rect,
        event: crate::terminal_events::MouseEvent,
    },
    /// One edit of the exact rename draft.
    Rename {
        token: RenameDraftToken,
        edit: RenameEdit<'a>,
    },
    /// One edit of the exact Workspace setup draft.
    Setup {
        token: SetupToken,
        edit: SetupEdit<'a>,
    },
    /// One edit of the exact worktree launch draft.
    Worktree {
        token: WorktreeToken,
        edit: WorktreeEdit<'a>,
    },
}

/// One committed gesture result, named by the feature that owns it. Composition executes it; the
/// owner revalidates the witness and settles the outcome, so a stale witness changes nothing.
pub enum SurfaceAction<'a> {
    Settings(SettingsAction),
    ActionMenu(MenuAction<'a>),
    CopyMode(CopyAction),
    Find(FindAction),
    AgentBoard(BoardAction<'a>),
    Close(CloseDecision),
    Rename(RenameAction),
    Setup(SetupAction),
    Worktree(WorktreeAction),
    Tabs(TabAction<'a>),
    Layout(LayoutAction<'a>),
    /// Activates one painted presentation target.
    Presentation(&'a DrawnPresentationTarget),
    /// Moves the Panel a drag of its title carried to where it was released.
    ContentDrop {
        subject: &'a crate::tui_hit_map::DrawnPanelTitle,
        destination: &'a crate::tui_hit_map::DropDestination,
    },
    /// Shows the Workspace a drag of a Tab or a Panel's title rested on in the sidebar, or again
    /// the Area of Tabs it started from once it ends without a move. `None` while it cannot now.
    DragShow(&'a crate::workbench_projection::ClientContextLocation),
    /// Moves what such a drag carried on to the Workspace this window shows now to where it was
    /// released. `None` when nothing moves.
    CarriedDrop {
        carried: &'a CarriedFrom,
        drop: &'a CarriedDrop,
    },
    /// Activates one painted button of the shown content's card.
    ContentCard(
        crate::tui_hit_map::ContentCardAction,
        &'a crate::tui_hit_map::DrawnContentTarget,
    ),
    /// A gesture on one painted part of a page of ports and processes. A press gives its Panel the
    /// focus first.
    ProcessesPage {
        target: &'a crate::tui_hit_map::ProcessesPageTarget,
        gesture: PageGesture,
    },
    /// The same on a usage page.
    UsagePage {
        target: &'a crate::tui_hit_map::UsagePageTarget,
        gesture: PageGesture,
    },
    /// Activates one painted action of a held restore's placeholder.
    HeldRestore(&'a crate::tui_hit_map::HeldRestoreTarget),
    /// Activates one painted control of a floating window.
    FloatingArea(&'a crate::tui_hit_map::FloatingAreaControl),
    /// Closes an independent popup through its painted close control.
    PopupClose(&'a crate::independent_popup::DrawnPopupClose),
}

/// What a page takes from the pointer.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PageGesture {
    Press,
    /// The pointer went over it, which only says that a person is there.
    Move,
    /// One wheel notch, which leaves the focus and the cursor where they are.
    Scroll {
        up: bool,
    },
}

/// Committed Settings gestures on the exact painted Settings surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SettingsAction {
    Row {
        token: crate::native_settings::Token,
        row: crate::native_settings::Row,
        /// The click repeats the one before it on the same row: a later click of one multi-click.
        repeated: bool,
    },
    Control {
        token: crate::native_settings::Token,
        control: crate::native_settings::Control,
    },
}

/// Committed action-menu gestures on the exact painted menu.
pub enum MenuAction<'a> {
    Row {
        source: &'a MenuTarget,
        token: MenuToken,
        row: usize,
    },
    Control {
        source: &'a MenuTarget,
        token: MenuToken,
        control: crate::action_menu::MenuControl,
    },
    /// The pointer rested on a painted row; only a cascading submenu row opens.
    Rest {
        source: &'a MenuTarget,
        token: MenuToken,
        row: usize,
    },
    /// Ends the open menu episode without a selection.
    Cancel,
}

/// Committed copy-mode gestures.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CopyAction {
    Control {
        token: crate::terminal_copy_mode::CopyModeToken,
        control: crate::terminal_copy_mode::CopyControl,
    },
    /// Leaves copy mode; the owner reports whether an episode ended.
    Exit,
}

/// Committed gestures on the Find bar and the Panel it searches.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FindAction {
    Control {
        token: crate::terminal_find::FindToken,
        control: crate::terminal_find::FindControl,
    },
    /// One wheel notch over the searched Panel scrolls its history; the bar stays.
    Scroll {
        token: crate::terminal_find::FindToken,
        up: bool,
    },
    /// A press on the searched Panel's content closes the bar.
    Close(crate::terminal_find::FindToken),
}

/// Committed Start Agent picker gestures.
pub enum BoardAction<'a> {
    Control(&'a crate::agent_board::AgentBoardControlTarget),
    /// An outside press dismissed the picker's capturing overlay.
    Dismiss,
}

/// A completed click on an exact, fully painted close decision.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CloseDecision {
    Tab {
        token: crate::workbench_state::CloseConfirmationToken,
        control: ConfirmationControl,
    },
    Panel {
        token: crate::workbench_state::PanelCloseConfirmationToken,
        control: ConfirmationControl,
    },
    Workspace {
        token: crate::workbench_state::workspace_close::WorkspaceCloseToken,
        confirm: bool,
    },
    /// A program of a Ports & Processes page.
    Program {
        token: crate::processes_page::QuestionToken,
        confirm: bool,
    },
}

/// Committed results of the exact rename draft.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RenameAction {
    Submit(RenameDraftToken),
    Cancel(RenameDraftToken),
}

/// Committed results of the exact Workspace setup draft.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SetupAction {
    Submit(SetupToken),
    /// `Esc` and the cancel button: a follow-up step returns to the step before it.
    Cancel(SetupToken),
    /// The frame's close control: ends the whole dialog.
    Close(SetupToken),
    /// Selects and submits one exact Project row authorized by the last draw.
    Choose {
        token: SetupToken,
        index: usize,
    },
}

/// Committed results of the exact worktree surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeAction {
    /// A press on the primary button.
    Submit(WorktreeToken),
    /// `Esc` and the cancel button, which first leave the form's folder field.
    Dismiss(WorktreeToken),
    /// The frame's close control, and a press outside the surface.
    Close(WorktreeToken),
    /// `Enter`, which takes the action of the control that holds the keys.
    Activate(WorktreeToken),
}

/// Committed gestures on the painted Tab strip.
pub enum TabAction<'a> {
    RequestClose {
        source: &'a DrawnTabCreate,
        tab: &'a WorkbenchTabId,
    },
    RequestRename {
        source: &'a DrawnTabCreate,
        tab: &'a WorkbenchTabId,
    },
    /// Commits a released Tab drag.
    Drag {
        source: &'a DrawnTabCreate,
        operation: orchbee_workbench_protocol::TabConfiguration,
    },
    /// Moves the Tab, or the Tab Group by its name, a released drag carried off its row of
    /// `source`.
    Relocate {
        source: &'a DrawnTabCreate,
        moved: &'a crate::client_actions::MovedTabs,
        destination: &'a TabDrop,
    },
}

/// What a drag that a rest on another Workspace's sidebar row carried on to that Workspace holds:
/// the Tab, or the Tab Group by its name, or the Panel it carried out of the Area of Tabs `from`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CarriedFrom {
    Tabs {
        from: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        moved: crate::client_actions::MovedTabs,
    },
    Panel {
        from: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        tab: WorkbenchTabId,
        panel: orchbee_workbench_protocol::WorkbenchPanelId,
    },
}

/// Where a release puts what such a drag carries.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CarriedDrop {
    /// The carried Tabs join the Area of Tabs `area`, at the boundary `index` among its Tabs,
    /// else at the end of the moved Tab's segment.
    Area {
        area: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        index: Option<orchbee_workbench_protocol::WorkbenchTabInsertIndex>,
    },
    /// The carried Panel lands in `area`, the Area of Tabs this window focuses, as `destination`
    /// says of the Tab it shows there.
    Shown {
        area: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        destination: crate::tui_hit_map::DropDestination,
    },
}

/// Where a Tab dragged off its row lands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TabDrop {
    /// The Area of Tabs beneath, at the boundary `index` among its Tabs, else at the end of the
    /// moved Tab's segment.
    Area {
        area: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        index: Option<orchbee_workbench_protocol::WorkbenchTabInsertIndex>,
    },
    /// A new Area of Tabs on the `direction` side of `beside`.
    NewArea {
        beside: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        direction: crate::client_view::PanelDirection,
    },
    /// A new floating window.
    Float,
}

/// Committed layout gestures. Divider releases hand off to the asynchronous local
/// owner, which reports its eventual result.
pub enum LayoutAction<'a> {
    Divider {
        target: &'a crate::tui_layout::DrawnDivider,
        ratio: orchbee_workbench_protocol::ClientSplitRatio,
    },
    /// Commits a released sidebar reorder.
    SidebarReorder {
        source: &'a super::SidebarReorderSource,
        operation: orchbee_workbench_protocol::NavigationConfiguration,
    },
    /// Starts every child terminal drawer where a released drag left one's top edge.
    ChildDrawer {
        start: crate::child_drawer::DrawerStart,
    },
    /// Puts the box of the floating window `terminal_context_id` where a released drag left it.
    FloatingBox {
        terminal_context_id: &'a orchbee_workbench_protocol::WorkbenchTerminalContextId,
        frame: crate::workbench_state::FloatingFrame,
    },
    /// Gives the first side of the split a released separator drag divides the share `ratio`.
    AreaSeparator {
        target: &'a crate::tui_layout::AreaSeparator,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
}
