//! Owns interactive Client state, admitted terminal projections, local selection, and feature
//! or draw settlement against exact mailbox events. It prepares presentation and input
//! decisions without becoming canonical Workbench authority or performing protocol exchanges
//! on the UI thread.

// module-layer: composition

mod action_menus;
mod agent_attention;
mod agent_completion;
mod agent_confirmations;
mod agent_not_resumed;
mod agent_start_failure;
mod captured_actions;
mod control_failure;
mod held_restore;
mod image_paste;
mod last_panel;
mod launch_profiles;
mod machine_contexts;
mod machine_placement;
mod machine_release;
mod pane_graphics;
mod presentation_facts;
pub(in crate::workbench_client) mod settings;
mod sidebar_reorder;
mod status_text;
mod tab_duplication;
mod tab_groups;
mod terminal_clear;

pub(crate) use crate::localization::NoticeContext;
use crate::localization::{DesktopButton, QuotaResumeLine};
#[cfg(any(test, feature = "test-support"))]
pub(in crate::workbench_client) use agent_attention::test_support::focused_physical_agent_fixture;
mod agent_focus;
mod client_control;
mod client_layout;
use super::mailbox::{
    AdmissionError, CausalSettlement, CommandMailbox, CreateMarker, CreatePrecommitOutcome,
    EventError, MutationAdmissionError, MutationResult, QueuedCommand, RefreshSettlement,
    SwitchMarker, Tagged, UiReply, ViewportOutcome, WorkerEvent,
};
use crate::workbench_state::{
    AttachmentKey, CarrierFailure, ClientPhaseKind, ClientTabView as StateTabView, ControllerMode,
    CreateOperation, CreateOperationKey, CreateProjectionDecision, CreateTerminalProvenance,
    FrameIdentity, NavigatorRefreshStatus, OperationDeadlines, PaneKey, PaneRef, PanelRequestKind,
    PendingCreateCommit, PendingPanelCommit, RefreshDecision, SelectionPlan, SetupEventDisposition,
    WorkbenchClientState, WorkbenchClientView as ClientStateView,
};
use crate::{
    client_view::{ClientAction, ClientActionDisposition, PanelDirection},
    terminal_projection::TerminalProjection,
    terminal_title::{ChromeName, Program},
    terminal_viewport::{
        self, TerminalViewport, ViewportEffect, ViewportNav, ViewportNotice, ViewportStep,
        ViewportWindow, decode_history_changed,
    },
    time::Clock,
    workbench_projection::{PanelHold, ShownContent},
};
// The UI's tests build it over a clock they advance by hand.
#[cfg(test)]
use crate::time::TestClock;
use orchbee_client_server_protocol::{ControlInput, Geometry, PasteContent, TerminalViewerAction};
use orchbee_workbench_protocol::exchange::{
    WorkbenchTabCreatePrecommit, WorkbenchTabCreateRequest,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, TerminalRuntimeMachine, TerminalRuntimeMachineState, TerminalRuntimeState,
    TerminalRuntimeStop, WorkbenchAction, WorkbenchCommand, WorkbenchLabel, WorkbenchMachineId,
    WorkbenchPanelId, WorkbenchTabId, WorkbenchTabMoveDirection, WorkbenchTerminalGeometry,
};
use std::sync::Arc;

/// Pacing of an empty Poll for a viewer that cannot yet rely on a Server hint.
const UNHINTED_POLL_INTERVAL: std::time::Duration = std::time::Duration::from_millis(8);
/// How long a lost hint can hide a record once hints replace the poll timer, shared across the
/// polled panes. It also bounds how long Poll-carried notices wait on an otherwise idle connection.
const FALLBACK_POLL_INTERVAL: std::time::Duration = std::time::Duration::from_millis(250);

mod agent_board;
mod close_question;
mod close_reconciliation;
mod control_takeover;
mod history_positions;
mod history_restore;
mod left_worktrees;
mod membership;
mod navigator;
mod panel;
mod panel_close;
mod presentation_titles;
mod presentations;
mod quota_resumes;
mod rejoin_focus;
mod retained_frames;
/// Volatile Client view data carried across a targeted context surface replacement.
#[derive(Clone, Default)]
pub struct RetainedFrameBank {
    frames: retained_frames::RetainedFrames,
    history: history_positions::Bank,
    titles: presentation_titles::PresentationTitles,
    /// How this window showed its floating windows.
    floating: crate::workbench_state::FloatingMemory,
    /// The Tab, Panel and content this window last showed in each Area of Tabs.
    navigation: crate::workbench_state::NavigationMemory,
    /// This window's part of the Ports & Processes pages.
    processes: processes_page::Bank,
    /// This window's part of the usage pages, and what the machines said last.
    usage: usage_page::Bank,
}

#[cfg(test)]
impl From<retained_frames::RetainedFrames> for RetainedFrameBank {
    fn from(frames: retained_frames::RetainedFrames) -> Self {
        Self {
            frames,
            ..Self::default()
        }
    }
}
mod held_intent;
use held_intent::StructureAction;
mod idle_close;
mod retired_membership;
mod tab_close;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
pub(in crate::workbench_client) mod tests;
mod workspace_close;
mod workspace_setup;
mod worktree_launch;
#[cfg(test)]
pub(crate) use workspace_close::WorkspaceCloseStatus;
pub use workspace_close::WorkspaceCloseToken;
pub(crate) use workspace_setup::{LocationLabelTarget, SetupStatus, SetupToken};
pub(crate) use worktree_launch::{WorktreeNotice, WorktreeToken};
mod copy_mode;
mod find_bar;
mod projection_resync;
mod tab_rename;
mod terminal_effects;
mod terminal_selection;
pub use super::input::CaptureContext;
pub use super::input::CaptureReadiness;
pub(crate) use super::input::RenameDraftToken;
pub use super::input::RenameEdit;
#[cfg(test)]
pub(crate) use super::input::WorktreeCaptureContext;
#[cfg(test)]
pub(crate) use super::input::{ConfirmationCaptureContext, SetupCaptureContext};
pub use input_capture::notification_available;
pub use navigation_draw::NavigationHold;
pub(crate) use panel_close::PanelCloseConfirmationToken;
pub use panel_close::PanelCloseConfirmationView;
#[cfg(any(test, feature = "test-support"))]
pub use tab_close::CloseConfirmationToken;
pub use tab_close::CloseConfirmationView;
#[cfg(any(test, feature = "test-support"))]
pub(crate) use tab_close::CloseStatusKind;
pub use tab_close::DrawReceipt;
pub(crate) use tab_close::ModalPresentation;
pub use tab_rename::RenameDraftView;
mod create_membership;
mod direct_navigation;
mod startup_preference;
mod switch_membership;

#[cfg(test)]
pub(crate) use crate::agent_board::AgentBoardInputContext;
pub(crate) use crate::agent_board::{AgentBoardDraw, AgentBoardView};

pub use crate::localization::DisplayPhase;

pub(crate) use crate::localization::DisplayController;

pub(crate) use crate::localization::DisplayProvenance;

pub(crate) use crate::localization::WorkbenchClientNotice;

/// A link that opened, or that a plugin took, says nothing.
const fn link_notice(
    notice: crate::terminal_link_activation::Notice,
) -> Option<WorkbenchClientNotice> {
    Some(match notice {
        crate::terminal_link_activation::Notice::Unsupported => {
            WorkbenchClientNotice::Unsupported(crate::tui_capabilities::Capability::Browser)
        }
        crate::terminal_link_activation::Notice::Opened
        | crate::terminal_link_activation::Notice::Handled => return None,
        crate::terminal_link_activation::Notice::NoLink => WorkbenchClientNotice::LinkNoLink,
        crate::terminal_link_activation::Notice::Failed => WorkbenchClientNotice::LinkFailed,
        crate::terminal_link_activation::Notice::Unknown => WorkbenchClientNotice::LinkUnknown,
    })
}

/// What one pane's retained-history surface paints right now. `Window`
/// hands out a row window the core re-validated against current geometry
/// and facts; the other cases overlay their own indicator and never hand
/// out stale row data.
#[derive(Clone, Copy, Debug)]
pub enum ViewportSurface<'a> {
    Window { window: &'a ViewportWindow },
    Entering,
    AwaitingWindow,
    Recovering,
}

pub(crate) use crate::localization::RefreshStatus;

pub(crate) use crate::localization::ClientProjectionStatus;

pub(crate) use crate::localization::DisplayRetirement;

/// Admission only: the existing Client still owns the accepted asynchronous handoff.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ContextNavigationAdmission {
    Current,
    Admitted,
    Busy,
    Unavailable,
}

#[derive(Clone, Copy)]
pub struct ClientTabView<'a> {
    inner: StateTabView<'a>,
    automatic_name: Option<ChromeName<'a>>,
    resize: Option<&'a crate::tui_layout::ResizeProjection>,
}

/// An automatic Tab's chrome name, else its localized position.
fn automatic_label<'a>(
    name: Option<ChromeName<'a>>,
    position: usize,
    locale: crate::localization::Locale,
) -> std::borrow::Cow<'a, str> {
    name.map_or_else(
        || locale.automatic_tab_label(position).into(),
        |name| locale.chrome_name(name),
    )
}

/// A Panel shares the Tab's terminal naming rule, with its own position as the last fallback.
fn panel_label<'a>(
    name: Option<ChromeName<'a>>,
    position: usize,
    locale: crate::localization::Locale,
) -> std::borrow::Cow<'a, str> {
    name.map_or_else(
        || format!("{} {position}", locale.shell().panel_title).into(),
        |name| locale.chrome_name(name),
    )
}

impl<'a> ClientTabView<'a> {
    pub(crate) fn group(&self) -> Option<&'a orchbee_workbench_protocol::TabGroup> {
        self.inner.group()
    }

    pub(crate) fn pinned(&self) -> bool {
        self.inner.pinned()
    }

    pub(crate) fn group_label(&self) -> Option<&'a str> {
        self.inner.group_label()
    }

    /// Resolve this Client's split weight against exact ordered slot identities.
    pub(crate) fn split_ratio(
        &self,
        split: &orchbee_workbench_protocol::WorkbenchSplitId,
        first: &orchbee_workbench_protocol::WorkbenchPanelSlotId,
        second: &orchbee_workbench_protocol::WorkbenchPanelSlotId,
    ) -> orchbee_workbench_protocol::ClientSplitRatio {
        let canonical = self.inner.split_ratio(split, first, second);
        self.resize.map_or(canonical, |resize| {
            resize.ratio(self.tab_id(), split, first, second, canonical)
        })
    }

    pub(crate) const fn position(&self) -> usize {
        self.inner.position()
    }

    pub(crate) const fn active(&self) -> bool {
        self.inner.active()
    }

    pub(crate) fn tab_label(&self) -> std::borrow::Cow<'a, str> {
        self.inner.tab_label()
    }

    /// Names automatic chrome after its Panel, program title or launched program; fixed names
    /// remain exact.
    pub(crate) fn display_label(
        &self,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        if self.inner.automatic_label() {
            automatic_label(self.automatic_name, self.position(), locale)
        } else {
            self.tab_label()
        }
    }

    pub fn panel_count(&self) -> usize {
        self.inner.panel_count()
    }

    pub(crate) fn drawn_panel_count(&self) -> usize {
        self.inner.drawn_panel_count()
    }

    pub(crate) fn panel_tree(&self) -> &'a super::ClientPanelTree {
        self.inner.panel_tree()
    }

    pub(crate) fn active_panel(&self) -> Option<usize> {
        self.inner.active_panel()
    }

    pub(crate) fn panel(&self, index: usize) -> Option<&'a super::ClientPanel> {
        self.inner.panel(index)
    }

    /// The tab's stable identity — recorded into pointer hit regions so a
    /// click resolves the entry, never a stale position.
    pub(crate) fn tab_id(&self) -> &'a WorkbenchTabId {
        self.inner.tab_id()
    }
}

/// A prompt's Tab name: the Tab strip's own name while that Tab is live, else the name captured
/// when the prompt opened. Positional capture alone would name an automatic Tab by its ordinal.
pub(crate) fn live_tab_label<'a>(
    tab: Option<ClientTabView<'a>>,
    captured: &'a str,
    locale: crate::localization::Locale,
) -> std::borrow::Cow<'a, str> {
    tab.map_or(std::borrow::Cow::Borrowed(captured), |tab| {
        tab.display_label(locale)
    })
}

/// The Client notice that shows a viewport core's notice; returning to the latest output shows
/// itself and says nothing.
const fn client_notice(notice: ViewportNotice) -> Option<WorkbenchClientNotice> {
    match notice {
        ViewportNotice::Recovering => None,
        ViewportNotice::Unavailable => Some(WorkbenchClientNotice::HistoryUnavailable),
        ViewportNotice::PositionLost => Some(WorkbenchClientNotice::HistoryPositionLost),
    }
}

/// The new-Tab menu's shells, and the board whose Agents it lists where an Agent can start. Those
/// Agents are counted only when a draw asks whether `[v]` opens the menu: the view is built
/// several times on every wake of an idle Client, too often to sort the catalog each time.
#[derive(Clone, Copy)]
struct NewTabMenu<'a> {
    shells: usize,
    agents: Option<&'a crate::agent_board::AgentBoard>,
}

pub struct WorkbenchClientView<'a> {
    resize: Option<&'a crate::tui_layout::ResizeProjection>,
    /// Where every child terminal drawer starts, as this Client keeps it.
    child_drawer_start: crate::child_drawer::DrawerStart,
    settings: Option<&'a settings::Coordinator>,
    duplication: Option<crate::localization::DuplicateProgress>,
    held_restore: Option<&'a held_restore::HeldRestore>,
    /// The report label of the Agent whose open offer the status line states.
    confirmation_offer: Option<&'a str>,
    quota_resume: Option<QuotaResumeLine<'a>>,
    /// The name of the closed Workspace whose worktrees the status line offers.
    left_worktrees: Option<&'a str>,
    completion_reminder: Option<&'a super::completion_reminders::Reminder>,
    menu: Option<&'a action_menus::MenuEpisode>,
    state: Option<ClientStateView<'a>>,
    /// The controls of the close question that opened last.
    close_question: Option<&'a close_question::OpenCloseQuestion>,
    panes: &'a [KeyedProjection],
    retained_frames: Option<retained_frames::RetainedView<'a>>,
    titles: Option<&'a presentation_titles::PresentationTitles>,
    history_positions: Option<&'a history_positions::Coordinator>,
    normal_exits: Option<&'a super::normal_exit_hold::NormalExitHolds<PaneRef>>,
    focus: Option<&'a WorkbenchPanelId>,
    projection_status: ClientProjectionStatus,
    retirement: Option<DisplayRetirement>,
    retirement_requested: bool,
    /// The shell is bringing the retired local connection back.
    rejoining: bool,
    board: Option<AgentBoardView<'a>>,
    worktree: Option<&'a crate::workbench_state::worktree_launch::Launcher>,
    copy_mode: Option<&'a super::copy_episode::CopyModeEpisodes>,
    attention: Option<&'a super::agent_attention::AgentAttention>,
    reports: Option<&'a super::panel_reports::PanelReports>,
    graphics: Option<&'a super::pane_graphics::Driver>,
    graphics_surface: Option<&'a dyn crate::graphics_surface_port::GraphicsSurface>,
    command_notice: Option<WorkbenchClientNotice>,
    notice_context: Option<&'a NoticeContext>,
    popup: Option<&'a crate::independent_popup::Driver>,
    /// The read-only views behind the pictures-in-picture' last lines.
    pictures: Option<&'a crate::read_only_view::ReadOnlyViews>,
    /// The read-only views behind the panes of the Areas this window shows without the focus.
    panel_views: Option<&'a crate::read_only_view::ReadOnlyViews>,
    /// Whether a drag of a Panel's title moves it, which the Session's Area
    /// commands carry out.
    content_drags: bool,
    /// The version the Update control offers while it is Ready.
    update: Option<&'a str>,
    /// Whether the Session's terminals are served, or the Server is replacing a lost Worker or
    /// gave up on it.
    terminal_runtime: TerminalRuntimeState,
    /// Each machine whose remote node serves none of the Session's terminals, and why.
    terminal_machines: &'a [TerminalRuntimeMachine],
    /// Each Presentation whose terminal a machine stopped for good.
    terminal_stops: &'a [TerminalRuntimeStop],
    /// The saved machines, which name a machine in what a stop says; set at each draw.
    machines: Option<&'a crate::machine_picker::Picker>,
    /// How the saved machines stand, as Settings › Machines says it.
    machine_facts: Option<&'a crate::machine_change::Facts>,
    /// What the new-Tab menu holds, unless its Tab starts on another machine.
    new_tab_menu: Option<NewTabMenu<'a>>,
    /// Whether the Session closes one child terminal without its Panel.
    child_closes_alone: bool,
    /// A file or page card's Desktop button.
    desktop: DesktopButton,
    /// The file contents another Client holds unsaved changes for, which their cards say.
    unsaved_contents: &'a [orchbee_workbench_protocol::WorkbenchContentId],
    /// The Open Link box a clicked web address opened.
    link_box: Option<&'a crate::link_box::LinkBoxCard>,
    /// This window's part of the Ports & Processes pages.
    processes: Option<&'a processes_page::ProcessesPages>,
    /// This window's part of the usage pages.
    usage: Option<&'a usage_page::UsagePages>,
}

pub(crate) use crate::localization::{FailedMember, LaunchFailure};

/// What a held Panel's placeholder paints: the Panel and Presentation its actions address, why it
/// is held, the actions it offers in reading order, of which a child terminal offers Close only
/// where it closes alone, its keyboard focus while the Panel holds focus, and whether a restore is
/// in flight.
pub struct HeldRestoreView<'a> {
    pub(crate) panel: &'a WorkbenchPanelId,
    pub(crate) presentation: &'a orchbee_workbench_protocol::TerminalPresentationId,
    pub(crate) hold: PanelHold<'a>,
    pub(crate) actions: &'static [crate::localization::HeldRestoreAction],
    pub(crate) focused: Option<crate::localization::HeldRestoreAction>,
    pub(crate) pending: bool,
}

pub(crate) use crate::localization::LaunchProfile;

impl<'a> WorkbenchClientView<'a> {
    /// A file or page card's Desktop button.
    pub(crate) const fn desktop_button(&self) -> DesktopButton {
        self.desktop
    }

    /// The Open Link box a clicked web address opened.
    pub(crate) const fn link_box(&self) -> Option<&'a crate::link_box::LinkBoxCard> {
        self.link_box
    }

    /// Whether another Client holds unsaved changes to the file content `content`.
    pub(crate) fn unsaved_elsewhere(
        &self,
        content: &orchbee_workbench_protocol::WorkbenchContentId,
    ) -> bool {
        self.unsaved_contents.contains(content)
    }

    /// Whether a Panel among `panels` shows a file another window holds unsaved changes to; this
    /// window holds no unsaved text of its own.
    pub(crate) fn holds_unsaved<'p>(
        &self,
        mut panels: impl Iterator<Item = &'p super::ClientPanel>,
    ) -> bool {
        panels.any(|panel| {
            panel
                .contents()
                .iter()
                .filter_map(crate::workbench_projection::ClientContent::file)
                .any(|file| self.unsaved_elsewhere(file.content_id()))
        })
    }

    /// The version the Update control offers, while it is Ready.
    pub(crate) const fn update_version(&self) -> Option<&'a str> {
        self.update
    }

    /// Whether the Session's terminals are served, or the Server is replacing a lost Worker or
    /// gave up on it; serving where the Server does not publish it.
    pub(crate) const fn terminal_runtime(&self) -> TerminalRuntimeState {
        self.terminal_runtime
    }

    /// Where the current Workspace's levels run; `None` before a Workspace is current.
    pub(crate) fn placements(&self) -> Option<crate::machine_marks::Placements> {
        self.state.as_ref()?.placements()
    }

    /// The name of the Session's named browser profile `profile`, while its catalog lists it.
    pub(crate) fn browser_profile_name(
        &self,
        profile: &orchbee_workbench_protocol::WorkbenchBrowserProfileId,
    ) -> Option<&'a str> {
        self.state.as_ref()?.browser_profile_name(profile)
    }

    /// Why the machine the terminal `panel` shows runs on serves none of the Session's terminals,
    /// while its remote node does not; `None` on this computer, for a node that serves, or where
    /// the Server names no machine.
    pub(crate) fn panel_machine_runtime(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<TerminalRuntimeMachineState> {
        self.panel_runtime_machine(panel).map(|named| named.state)
    }

    /// The machine the terminal `panel` shows runs on, with why its node serves none of the
    /// Session's terminals, as [`panel_machine_runtime`](Self::panel_machine_runtime) says it.
    pub(crate) fn panel_runtime_machine(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<&'a TerminalRuntimeMachine> {
        let machine = self.state.as_ref()?.shown_machine(panel)?;
        self.terminal_machines
            .iter()
            .find(|named| named.machine == machine)
    }

    /// The machine the focused terminal runs on, with why its node serves none of the Session's
    /// terminals.
    pub(crate) fn focused_runtime_machine(&self) -> Option<&'a TerminalRuntimeMachine> {
        self.panel_runtime_machine(self.focus_panel_id()?)
    }

    /// Why the machine the focused terminal runs on serves none of the Session's terminals, as
    /// [`panel_machine_runtime`](Self::panel_machine_runtime) says it.
    pub(crate) fn machine_runtime(&self) -> Option<TerminalRuntimeMachineState> {
        self.panel_machine_runtime(self.focus_panel_id()?)
    }

    /// The stop of the terminal the active Tab's `panel` shows, once a machine stopped it for good;
    /// `None` where the Server names no stop.
    pub(crate) fn machine_stop(&self, panel: &WorkbenchPanelId) -> Option<&'a TerminalRuntimeStop> {
        self.presentation_stop(self.state.as_ref()?.shown_presentation_id(panel)?)
    }

    /// The stop of `presentation`'s terminal, once a machine stopped it for good.
    fn presentation_stop(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> Option<&'a TerminalRuntimeStop> {
        self.terminal_stops
            .iter()
            .find(|stop| &stop.presentation_id == presentation)
    }

    /// The stop of the focused Panel's terminal, once a machine stopped it for good.
    pub(crate) fn focused_machine_stop(&self) -> Option<&'a TerminalRuntimeStop> {
        self.machine_stop(self.focus_panel_id()?)
    }

    /// The name `machine` shows under in the saved machines, or `None` where none is saved under
    /// its ID.
    pub(crate) fn machine_label(&self, machine: &WorkbenchMachineId) -> Option<String> {
        self.machines?.label_of(machine.as_str())
    }

    /// Names the saved machines for what a stop says; the draw sets it.
    pub fn set_machine_picker(&mut self, machines: &'a crate::machine_picker::Picker) {
        self.machines = Some(machines);
    }

    pub(crate) fn launch_failure(
        &self,
        panel: &'a super::ClientPanel,
    ) -> Option<LaunchFailure<'a>> {
        let state = self.state.as_ref()?;
        let selected = state.selected_presentation(panel)?;
        let observed = selected.creation_failure();
        let failed = observed.is_some()
            || state.pane_by_panel(panel.panel_id()).is_some_and(|record| {
                matches!(record.provenance(), CreateTerminalProvenance::Failed(_))
            })
            || (self.focus == Some(panel.panel_id())
                && self.selected_provenance() == Some(DisplayProvenance::Failed));
        if !failed || self.retirement.is_some() {
            return None;
        }
        let member = if panel.is_main(selected.presentation_id()) {
            FailedMember::Main
        } else {
            FailedMember::Child {
                closes_alone: self.child_closes_alone,
            }
        };
        // The folder the terminal's machine could not start it in, which the Server fact names
        // whichever Client created it.
        let directory = observed
            .and_then(orchbee_workbench_protocol::PresentationLaunchFailure::directory_cause)
            .map(|(path, cause)| crate::localization::FailedDirectory {
                path: path.as_str(),
                cause,
                machine: match state.shown_machine(panel.panel_id()) {
                    None => crate::localization::FailedMachine::Local,
                    Some(machine) => self.machine_label(&machine).map_or(
                        crate::localization::FailedMachine::Unnamed,
                        crate::localization::FailedMachine::Named,
                    ),
                },
            });
        // This Client's captured description names the profile; the Server fact names only
        // the executable, so a Tab created elsewhere never claims a profile identity.
        Some(match (state.launch_description(panel), observed) {
            (Some(description), _) => LaunchFailure {
                profile: LaunchProfile::Saved(&description.profile),
                executable: description.executable.as_deref(),
                directory,
                member,
            },
            (None, Some(observed)) => LaunchFailure {
                profile: LaunchProfile::Unknown,
                executable: observed.executable.as_deref(),
                directory,
                member,
            },
            (None, None) => LaunchFailure {
                profile: LaunchProfile::Unknown,
                executable: None,
                directory,
                member,
            },
        })
    }
    /// The placeholder a held restore or an Agent's held start shows in `panel`, while this
    /// Client may act on it.
    pub(crate) fn held_restore(
        &self,
        panel: &'a super::ClientPanel,
    ) -> Option<HeldRestoreView<'a>> {
        if self.retirement.is_some() {
            return None;
        }
        let member = self.state.as_ref()?.selected_presentation(panel)?;
        let hold = match member.hold() {
            Some((hold, _)) => PanelHold::Restore(hold),
            None => PanelHold::Draft(member.agent_draft()?),
        };
        let owner = self.held_restore?;
        let presentation = member.presentation_id();
        let closable = panel.is_main(presentation) || self.child_closes_alone;
        let actions = match hold {
            PanelHold::Restore(hold) => held_restore::actions(
                matches!(
                    hold,
                    orchbee_workbench_protocol::PresentationHold::EndedBeforeRestart { .. }
                ),
                owner.folder_gone(presentation),
                closable,
            ),
            PanelHold::Draft(_) => held_restore::draft_actions(closable),
        };
        // Focus left on an action no longer offered rests on the first, as the keys find it.
        let focused = owner
            .focused(presentation)
            .filter(|focused| actions.contains(focused))
            .or_else(|| actions.first().copied());
        Some(HeldRestoreView {
            panel: panel.panel_id(),
            presentation,
            hold,
            actions,
            focused: focused.filter(|_| self.focus == Some(panel.panel_id())),
            pending: owner.pending(presentation),
        })
    }
    /// The Agent whose open offer to answer its routine confirmations the status line states, by
    /// its report label.
    pub(crate) fn confirmation_offer(&self) -> Option<&'a str> {
        self.confirmation_offer
    }
    /// What the status line says about the usage limit that the focused terminal's Agent stopped at.
    pub(crate) const fn quota_resume(&self) -> Option<QuotaResumeLine<'a>> {
        self.quota_resume
    }
    /// The name of the closed Workspace whose worktrees the status line offers to open again or to
    /// delete.
    pub(crate) const fn left_worktrees(&self) -> Option<&'a str> {
        self.left_worktrees
    }
    /// A shell-local projection never changes the cache or canonical layout inspection.
    pub fn set_resize_projection(&mut self, resize: &'a crate::tui_layout::ResizeProjection) {
        self.resize = Some(resize);
    }

    pub fn sidebar_surface(
        &self,
        canonical: crate::client_view::SidebarSurface,
    ) -> crate::client_view::SidebarSurface {
        self.resize
            .map_or(canonical, |resize| resize.sidebar(canonical))
    }
    pub(crate) fn selected_tab_ids(&self) -> Vec<orchbee_workbench_protocol::WorkbenchTabId> {
        self.state
            .as_ref()
            .map_or_else(Vec::new, ClientStateView::selected_tab_ids)
    }
    pub(crate) fn group_collapsed(
        &self,
        id: &orchbee_workbench_protocol::WorkbenchTabGroupId,
    ) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.group_collapsed(id))
    }
    /// The start of the window the person paged the Tab strip to, while it applies.
    pub(crate) fn tab_strip_start(&self) -> Option<crate::workbench_state::TabStripStart> {
        self.state.as_ref()?.tab_strip_start().cloned()
    }

    /// Immutable selected layout identity for a divider painted from this view.
    pub(crate) fn divider_source(&self) -> Option<crate::tui_layout::DividerSource> {
        let state = self.state.as_ref()?;
        Some(crate::tui_layout::DividerSource {
            session: state.session_id().clone(),
            context: state.terminal_context_id()?.clone(),
            tab: state.active_tab_id()?.clone(),
            focus: state.focus_panel_id()?.clone(),
            revision: state.revision(),
        })
    }
    pub fn window_title_context(
        &self,
        locale: crate::localization::Locale,
    ) -> orchbee_workbench_protocol::WindowTitleContext {
        let workspace = self
            .active_context_position()
            .and_then(|position| position.checked_sub(1))
            .and_then(|index| self.context_at(index))
            .and_then(|context| context.workspace_label())
            .unwrap_or("");
        let tab = self
            .active_position()
            .and_then(|position| position.checked_sub(1))
            .and_then(|index| self.tab(index));
        // The name the Tab strip shows, so an automatic Tab is not named by its ordinal.
        let label = tab
            .as_ref()
            .map(|tab| tab.display_label(locale))
            .unwrap_or_default();
        let pane = tab.as_ref().and_then(|tab| {
            self.focus_panel_id().and_then(|id| {
                (0..tab.panel_count())
                    .filter_map(|index| tab.panel(index))
                    .find(|panel| panel.panel_id() == id)
            })
        });
        let manual = pane
            .and_then(|panel| self.selected_presentation(panel))
            .and_then(|member| member.custom_label())
            .unwrap_or("");
        let title = self
            .focus_panel_id()
            .filter(|panel| {
                self.retirement.is_none()
                    && self.pane_projection_status(panel) == ClientProjectionStatus::FrameAvailable
            })
            .and_then(|panel| self.pane_projection(panel))
            .and_then(|projection| projection.frame())
            .and_then(|frame| frame.title.as_deref())
            .and_then(ChromeName::of_title)
            .map(|title| locale.chrome_name(title))
            .unwrap_or_default();
        orchbee_workbench_protocol::WindowTitleContext::new(workspace, &label, manual, &title)
    }

    pub(crate) fn panel_report(&self, panel: &super::ClientPanel) -> super::PanelReportView<'a> {
        match self.selected_presentation(panel) {
            Some(member) => self.presentation_report(panel, member),
            // A file reports no terminal.
            None => super::PanelReportView::Unavailable,
        }
    }

    pub(crate) fn presentation_report(
        &self,
        panel: &super::ClientPanel,
        member: &super::ClientPresentation,
    ) -> super::PanelReportView<'a> {
        if self.retirement.is_some() {
            return super::PanelReportView::Unavailable;
        }
        self.reports
            .map_or(super::PanelReportView::Pending, |r| r.view(panel, member))
    }
    pub fn context_count(&self) -> usize {
        self.state
            .as_ref()
            .map_or(0, ClientStateView::context_count)
    }
    pub fn navigation_session(&self) -> Option<&orchbee_workbench_protocol::SessionId> {
        self.state.as_ref().map(ClientStateView::navigation_session)
    }

    pub fn active_context_position(&self) -> Option<usize> {
        self.state.as_ref()?.active_context_position()
    }

    pub fn context_at(
        &self,
        index: usize,
    ) -> Option<crate::workbench_state::ClientContextView<'a>> {
        self.state.as_ref()?.context_at(index)
    }

    pub const fn phase(&self) -> DisplayPhase {
        let Some(state) = self.state.as_ref() else {
            return DisplayPhase::Starting;
        };
        match state.phase() {
            ClientPhaseKind::Empty => DisplayPhase::Empty,
            ClientPhaseKind::Starting => DisplayPhase::Starting,
            ClientPhaseKind::Ready => DisplayPhase::Ready,
            ClientPhaseKind::Creating => DisplayPhase::Creating,
            ClientPhaseKind::CreateCommittedNeedDetach => DisplayPhase::CreateCommittedNeedDetach,
            ClientPhaseKind::ProjectionUnavailable => DisplayPhase::ProjectionUnavailable,
            ClientPhaseKind::PanelProjectionUnavailable => DisplayPhase::PanelProjectionUnavailable,
            ClientPhaseKind::RenameProjectionUnavailable => {
                DisplayPhase::RenameProjectionUnavailable
            }
            ClientPhaseKind::Switching => DisplayPhase::Switching,
            ClientPhaseKind::SelectedWithoutAttachment => DisplayPhase::SelectedWithoutAttachment,
            ClientPhaseKind::RetryableAttachUnavailable => DisplayPhase::RetryableAttachUnavailable,
            ClientPhaseKind::Retired => DisplayPhase::Retired,
        }
    }

    /// The selected empty landing is absent from Workspace navigation.
    pub(crate) fn no_current_workspace(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(ClientStateView::no_current_workspace)
    }

    pub(crate) fn tab_count(&self) -> usize {
        self.state.as_ref().map_or(0, ClientStateView::tab_count)
    }

    /// Whether the strip already leaves this Tab out while its close finishes.
    pub(crate) fn tab_leaving(&self, tab_id: &WorkbenchTabId) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.tab_leaving(tab_id))
    }

    /// Whether the selected Tab is leaving with no other Tab shown for the selection to follow.
    pub(crate) fn last_tab_leaving(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(ClientStateView::last_tab_leaving)
    }

    /// The live Tab with this identity.
    pub(crate) fn tab_by_id(&self, id: &WorkbenchTabId) -> Option<ClientTabView<'a>> {
        (0..self.tab_count())
            .filter_map(|index| self.tab(index))
            .find(|tab| tab.tab_id() == id)
    }

    pub fn tab(&self, index: usize) -> Option<ClientTabView<'a>> {
        self.state.as_ref()?.tab(index).map(|inner| ClientTabView {
            automatic_name: inner
                .naming_panel()
                .and_then(|panel| self.automatic_name(panel)),
            inner,
            resize: self.resize,
        })
    }

    /// The main terminal's custom label, the name a person gave the Panel, then the title of the
    /// conversation its Agent holds, then the new conversation a draft or its start names it by,
    /// then the title its program set by the shared title rule, then the program the Server
    /// committed with its binding, then the launched program from this Client's failed-creation
    /// record or the Server's launch failure. A child terminal the Panel shows never names the
    /// Tab; a file it shows names it by its own label.
    fn automatic_name(&self, panel: &'a super::ClientPanel) -> Option<ChromeName<'a>> {
        self.content_automatic_name(panel, self.shown_content(panel)?)
    }

    /// The name `tab`, at `position` among the Tabs of the Area of Tabs at `location` this
    /// window does not focus, goes by: the rule the focused Area's Tabs and every menu name a Tab
    /// by.
    pub(crate) fn companion_tab_label(
        &self,
        location: &crate::client_context::ClientContextLocation,
        tab: &'a crate::workbench_projection::ClientTab,
        position: usize,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        if !tab.automatic_label() {
            return tab.tab_label().as_str().into();
        }
        let name = self.state.as_ref().and_then(|state| {
            let panel = state.companion_naming_panel(location, tab)?;
            self.content_automatic_name(panel, state.companion_content(location, panel)?)
        });
        automatic_label(name, position, locale)
    }

    /// The name the content `shown`, which `panel` shows, gives a Tab that names itself by it.
    fn content_automatic_name(
        &self,
        panel: &'a super::ClientPanel,
        shown: ShownContent<'a>,
    ) -> Option<ChromeName<'a>> {
        let ShownContent::Terminal { terminal, .. } = shown else {
            return shown.chrome_name();
        };
        self.presentation_name(panel, terminal.primary())
    }

    /// The name of the content `shown`, which `panel` shows, where it stands for itself: a
    /// terminal's label, or the name of any other content.
    pub(crate) fn shown_name(
        &self,
        panel: &'a super::ClientPanel,
        shown: ShownContent<'a>,
        locale: crate::localization::Locale,
    ) -> String {
        let name = match shown {
            ShownContent::Terminal { terminal, .. } => {
                Some(self.presentation_label(panel, terminal.primary(), locale))
            }
            _ => shown.chrome_name().map(|name| locale.chrome_name(name)),
        };
        name.map(std::borrow::Cow::into_owned).unwrap_or_default()
    }

    pub(crate) fn panel_label(
        &self,
        tab: &ClientTabView<'a>,
        panel: &'a super::ClientPanel,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        let position = (0..tab.panel_count())
            .position(|index| {
                tab.panel(index)
                    .is_some_and(|candidate| candidate.panel_id() == panel.panel_id())
            })
            .unwrap_or(0)
            + 1;
        panel_label(self.panel_name(panel), position, locale)
    }

    /// Panel chrome preserves the guarded metadata title above the shared automatic rule.
    /// The observation owner qualifies metadata by the selected Presentation and exact binding;
    /// custom labels and the automatic terminal fallback still belong to the main terminal of the
    /// terminal the Panel shows. A Panel that shows a file or page goes by its label.
    fn panel_name(&self, panel: &'a super::ClientPanel) -> Option<ChromeName<'a>> {
        let shown = self.shown_content(panel)?;
        let ShownContent::Terminal { terminal, .. } = shown else {
            return shown.chrome_name();
        };
        terminal
            .primary()
            .custom_label()
            .map(ChromeName::Text)
            .or_else(|| self.panel_fallback(panel, terminal.primary()))
    }

    fn panel_fallback(
        &self,
        panel: &'a super::ClientPanel,
        primary: &'a super::ClientPresentation,
    ) -> Option<ChromeName<'a>> {
        let metadata = match self.presentation_report(panel, primary) {
            super::PanelReportView::Ready(row) => row
                .metadata
                .title
                .as_ref()
                .map(|title| ChromeName::Text(title.as_str())),
            _ => None,
        };
        metadata.or_else(|| self.presentation_fallback(panel, primary))
    }

    /// The name a Panel's terminal shows, else its place among the Panel's terminals.
    pub(crate) fn presentation_label(
        &self,
        panel: &'a super::ClientPanel,
        member: &'a super::ClientPresentation,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        self.presentation_display_name(panel, member).map_or_else(
            || {
                locale.panel_terminal_label(
                    panel
                        .presentation_index(member.presentation_id())
                        .unwrap_or_default(),
                )
            },
            |name| locale.chrome_name(name),
        )
    }

    /// The Presentation's custom label, then the title its Agent reported, then the title of the
    /// conversation its Agent holds, then the new conversation a draft or its start names it by,
    /// then the title its program set, then the program it launched, as the GUI names each
    /// terminal of a Panel; a creation label names none of them, so two children running one
    /// program both show its name.
    fn presentation_display_name(
        &self,
        panel: &'a super::ClientPanel,
        member: &'a super::ClientPresentation,
    ) -> Option<ChromeName<'a>> {
        member
            .custom_label()
            .map(ChromeName::Text)
            .or_else(|| match self.presentation_report(panel, member) {
                super::PanelReportView::Ready(row) => row
                    .metadata
                    .title
                    .as_ref()
                    .map(|title| ChromeName::Text(title.as_str())),
                _ => None,
            })
            .or_else(|| self.presentation_fallback(panel, member))
    }

    fn presentation_name(
        &self,
        panel: &'a super::ClientPanel,
        member: &'a crate::workbench_projection::ClientPresentation,
    ) -> Option<ChromeName<'a>> {
        member
            .custom_label()
            .map(ChromeName::Text)
            .or_else(|| self.presentation_fallback(panel, member))
    }

    /// The title of the conversation the member's Agent holds, then the new conversation a draft
    /// or its start names the member by, then the title by the rule both Clients share, then the
    /// launched program. While a draft's start runs its Agent, no terminal title names the member:
    /// neither the shell's nor one a helper of the Agent's sets.
    fn presentation_fallback(
        &self,
        panel: &'a super::ClientPanel,
        member: &'a crate::workbench_projection::ClientPresentation,
    ) -> Option<ChromeName<'a>> {
        if let Some(title) = member.conversation_title() {
            return Some(ChromeName::Text(title));
        }
        if let Some(agent) = member.new_conversation() {
            return Some(ChromeName::Conversation(
                crate::agent_provider::product_name(agent.agent().id()),
            ));
        }
        self.terminal_title_name(
            member.presentation_id(),
            member.binding(),
            self.live_title(panel, member),
        )
        .or_else(|| {
            member
                .launch_program()
                .or_else(|| {
                    self.state
                        .as_ref()?
                        .presentation_launch_description(member)
                        .and_then(|description| description.executable.as_deref())
                })
                .or_else(|| member.launch_failure()?.executable.as_deref())
                .and_then(Program::from_path)
                .map(|program| ChromeName::Program {
                    program,
                    command: None,
                })
        })
    }

    /// What the title of a Presentation's terminal names it, given the raw title of a live frame
    /// this Client holds for that terminal; `None` when its program names it. A retired surface
    /// holds no live frame and receives no title, so it keeps the names it last showed.
    pub(super) fn terminal_title_name(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        binding: Option<&crate::workbench_projection::ClientTerminalBinding>,
        live: Option<Option<&'a str>>,
    ) -> Option<ChromeName<'a>> {
        let shown = match self.titles {
            Some(titles) => titles.shown(presentation, binding, live),
            None => match live {
                Some(Some(title)) => presentation_titles::ShownTitle::Live(title),
                _ => presentation_titles::ShownTitle::Program,
            },
        };
        match shown {
            presentation_titles::ShownTitle::Program => None,
            presentation_titles::ShownTitle::Live(title) => ChromeName::of_title(title),
            presentation_titles::ShownTitle::Projected(title) => {
                Some(ChromeName::of_stripped(title))
            }
        }
    }

    /// The raw title of the live frame this Client holds for `member`'s current terminal:
    /// `Some(None)` when that frame has no title, `None` without such a frame.
    fn live_title(
        &self,
        panel: &'a super::ClientPanel,
        member: &'a crate::workbench_projection::ClientPresentation,
    ) -> Option<Option<&'a str>> {
        let state = self.state.as_ref()?;
        let current = state
            .pane_by_panel(panel.panel_id())
            .is_some_and(|record| Some(record.binding()) == member.binding());
        if self.retirement.is_some()
            || !current
            || self
                .selected_presentation(panel)
                .is_none_or(|shown| shown.presentation_id() != member.presentation_id())
            || self.pane_projection_status(panel.panel_id())
                != ClientProjectionStatus::FrameAvailable
        {
            return None;
        }
        let frame = self.pane_projection(panel.panel_id())?.frame()?;
        Some(frame.title.as_deref())
    }

    /// The live frame titles of the current Tab's Panels, for this Client to record.
    fn live_titles(
        &self,
    ) -> Vec<(
        orchbee_workbench_protocol::TerminalPresentationId,
        Option<crate::workbench_projection::ClientTerminalBinding>,
        Option<String>,
    )> {
        let Some(tab) = self.state.as_ref().and_then(|state| {
            state
                .active_position()
                .and_then(|position| position.checked_sub(1))
                .and_then(|index| state.tab(index))
        }) else {
            return Vec::new();
        };
        (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .filter_map(|panel| {
                let member = self.selected_presentation(panel)?;
                let title = self.live_title(panel, member)?;
                Some((
                    member.presentation_id().clone(),
                    member.binding().cloned(),
                    title.map(str::to_owned),
                ))
            })
            .collect()
    }

    pub fn active_position(&self) -> Option<usize> {
        self.state.as_ref()?.active_position()
    }

    pub(crate) fn controller(&self) -> Option<DisplayController> {
        self.state
            .as_ref()?
            .controller_mode()
            .map(|mode| match mode {
                ControllerMode::Controlling(_) => DisplayController::Controlling,
                ControllerMode::ReadOnly => DisplayController::ReadOnly,
            })
    }

    pub(crate) fn selected_provenance(&self) -> Option<DisplayProvenance> {
        let state = self.state.as_ref()?;
        // The Server's committed failure also explains a Tab created by another Client.
        if state.selected_launch_failure().is_some() {
            return Some(DisplayProvenance::Failed);
        }
        state
            .selected_provenance()
            .map(|provenance| match provenance {
                CreateTerminalProvenance::Started => DisplayProvenance::Started,
                CreateTerminalProvenance::Pending => DisplayProvenance::Pending,
                CreateTerminalProvenance::Unavailable(_) => DisplayProvenance::Unavailable,
                CreateTerminalProvenance::Failed(_) => DisplayProvenance::Failed,
                CreateTerminalProvenance::OutcomeUnknown => DisplayProvenance::OutcomeUnknown,
                CreateTerminalProvenance::BindingOnly => DisplayProvenance::BindingOnly,
            })
    }

    pub(crate) fn notice(&self) -> Option<WorkbenchClientNotice> {
        if self.command_notice.is_some() {
            return self.command_notice;
        }
        self.state.as_ref()?.notice()
    }

    /// Only the matching notice may use this retained operation context.
    pub(crate) fn notice_context(&self) -> Option<&NoticeContext> {
        match (self.notice()?, self.notice_context?) {
            (
                WorkbenchClientNotice::CommandFailed
                | WorkbenchClientNotice::CommandUnknown
                | WorkbenchClientNotice::CommandRefused(_),
                context @ NoticeContext::ConfiguredCommand(_),
            )
            | (
                WorkbenchClientNotice::LaunchProfileUnavailable,
                context @ NoticeContext::LaunchProfile(_),
            )
            | (
                WorkbenchClientNotice::ConfirmationAllowed(_),
                context @ NoticeContext::Confirmation(_),
            )
            | (
                WorkbenchClientNotice::TerminalsLeft(_),
                context @ NoticeContext::LeftTerminal { .. },
            )
            | (
                WorkbenchClientNotice::WorkspaceStayedBehind { .. },
                context @ NoticeContext::StayedBehind(_),
            ) => Some(context),
            _ => None,
        }
    }

    pub(crate) fn refresh_status(&self) -> Option<RefreshStatus> {
        self.state
            .as_ref()?
            .refresh_status()
            .map(|status| match status {
                NavigatorRefreshStatus::Refreshing => RefreshStatus::Refreshing,
                NavigatorRefreshStatus::Success(_) => RefreshStatus::Success,
                NavigatorRefreshStatus::Failure(_) => RefreshStatus::Failure,
            })
    }

    pub(crate) const fn projection_status(&self) -> ClientProjectionStatus {
        self.projection_status
    }

    /// The focus pane's projection — kept for single-pane consumers; paned
    /// rendering uses [`Self::pane_projection`] per leaf.
    pub(crate) fn projection(&self) -> Option<&'a TerminalProjection> {
        self.focus.and_then(|panel| self.pane_projection(panel))
    }

    /// The settlement this panel presents. A held normal exit presents none while Server's Close
    /// normally removes the pane; decisions about the terminal use [`Self::settled_end`].
    pub(crate) fn terminal_end(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<crate::terminal_projection::TerminalEnd> {
        if self.normal_exit_held(panel) {
            return None;
        }
        self.settled_end(panel)
    }

    /// The Host settlement of this panel's exact pane, whether or not it is presented.
    pub(crate) fn settled_end(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<crate::terminal_projection::TerminalEnd> {
        self.pane_projection(panel)?.end()
    }

    /// Whether this exact attachment reported a Host settlement of its terminal.
    fn pane_settled(&self, pane: &PaneRef) -> bool {
        self.panes
            .iter()
            .any(|projection| &projection.key == pane && projection.value.end().is_some())
    }

    /// Whether this panel's exact pane holds its closing presentation after exit code 0.
    pub(crate) fn normal_exit_held(&self, panel: &WorkbenchPanelId) -> bool {
        let (Some(holds), Some(state)) = (self.normal_exits, self.state.as_ref()) else {
            return false;
        };
        state
            .pane_by_panel(panel)
            .is_some_and(|record| holds.holds(&record.pane_ref()))
    }

    /// Whether any pane holds its closing presentation, which suppresses automatic status cues.
    pub(crate) fn normal_exit_closing(&self) -> bool {
        self.normal_exits
            .is_some_and(super::normal_exit_hold::NormalExitHolds::active)
    }

    /// The live projection installed for one panel's exact pane incarnation,
    /// or `None` while that pane has no viewer content yet.
    pub(crate) fn pane_projection(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<&'a TerminalProjection> {
        let state = self.state.as_ref()?;
        let record = state.pane_by_panel(panel)?;
        self.panes
            .iter()
            .find(|projection| projection.key == record.pane_ref())
            .map(|projection| &projection.value)
    }

    /// Retained live pixels for this exact canonical terminal while a new
    /// viewer is connecting. The renderer must keep cursor and interaction off.
    pub(crate) fn retained_pane_frame(
        &self,
        panel: &WorkbenchPanelId,
        columns: u16,
        rows: u16,
    ) -> Option<&'a orchbee_terminal_protocol::TerminalTextFrame> {
        if self.retirement.is_some()
            || !matches!(
                self.pane_projection_status(panel),
                ClientProjectionStatus::Empty | ClientProjectionStatus::WaitingForFullFrame
            )
        {
            return None;
        }
        let frame = self.retained_frames.as_ref()?.frame(
            panel,
            columns,
            rows,
            self.normal_exit_held(panel),
        )?;
        if self
            .pane_projection(panel)
            .is_some_and(|live| *live.epoch() != frame.route.host_epoch)
        {
            return None;
        }
        Some(frame)
    }

    /// The last picture of `panel`'s main terminal while the Panel shows a child terminal over it,
    /// which the child's drawer leaves in view above itself. It is never live content.
    pub(crate) fn main_terminal_frame(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<&'a orchbee_terminal_protocol::TerminalTextFrame> {
        if self.retirement.is_some() || !self.shows_child(panel) {
            return None;
        }
        self.retained_frames.as_ref()?.primary(panel)
    }

    /// Whether the active Tab's `panel` shows one of its child terminals, in the drawer over its
    /// main terminal.
    pub(crate) fn shows_child(&self, panel: &WorkbenchPanelId) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.shows_child(panel))
    }

    /// Where the drawer over `panel` starts: where a drag on its top edge has it, else where every
    /// drawer starts.
    pub(crate) fn child_drawer_start(
        &self,
        panel: &WorkbenchPanelId,
    ) -> crate::child_drawer::DrawerStart {
        self.resize
            .and_then(|resize| resize.child_drawer_start(panel))
            .unwrap_or(self.child_drawer_start)
    }

    /// Host-owned endpoints for this exact panel incarnation, projected by the painter.
    pub(crate) fn pane_selection(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<&'a orchbee_terminal_protocol::SelectionChangedState> {
        let record = self.state.as_ref()?.pane_by_panel(panel)?;
        self.panes
            .iter()
            .find(|projection| projection.key == record.pane_ref())?
            .selection
            .as_ref()
            .map(super::terminal_selection::Driver::selection)
    }

    /// The exact live incarnation bound to one panel — anchor generation,
    /// stable panel, and incarnation — or `None` while the panel has no
    /// record. Pane hit regions record this so a click can never migrate
    /// onto a re-minted record of the same logical pane.
    pub(crate) fn pane_ref_for_panel(&self, panel: &WorkbenchPanelId) -> Option<PaneRef> {
        self.state
            .as_ref()?
            .pane_by_panel(panel)
            .map(|record| record.pane_ref())
    }

    /// The draw status of one panel's projection — `Empty` when the pane has
    /// no installed projection at all.
    pub(crate) fn pane_projection_status(
        &self,
        panel: &WorkbenchPanelId,
    ) -> ClientProjectionStatus {
        let Some(state) = self.state.as_ref() else {
            return ClientProjectionStatus::Empty;
        };
        let Some(record) = state.pane_by_panel(panel) else {
            return ClientProjectionStatus::Empty;
        };
        self.panes
            .iter()
            .find(|projection| projection.key == record.pane_ref())
            .map_or(ClientProjectionStatus::Empty, |projection| {
                projection.status
            })
    }

    /// One panel's retained-history surface, or `None` while its pane is
    /// Live. The returned window is already fenced to the pane's current
    /// generation and column geometry — the renderer only clips it to the
    /// leaf bounds.
    pub(crate) fn pane_viewport(&self, panel: &WorkbenchPanelId) -> Option<ViewportSurface<'_>> {
        let state = self.state.as_ref()?;
        let record = state.pane_by_panel(panel)?;
        let projection = self
            .panes
            .iter()
            .find(|projection| projection.key == record.pane_ref())?;
        if projection.tail.is_some() {
            return None;
        }
        let viewport = projection.viewport.as_ref()?;
        Some(match viewport.surface() {
            terminal_viewport::ViewportSurface::Window(window) => {
                ViewportSurface::Window { window }
            }
            terminal_viewport::ViewportSurface::Entering => ViewportSurface::Entering,
            terminal_viewport::ViewportSurface::AwaitingWindow => ViewportSurface::AwaitingWindow,
            terminal_viewport::ViewportSurface::Recovering => ViewportSurface::Recovering,
        })
    }

    /// The bookmark image a pane paints while its saved reading position waits for restoration,
    /// so a return shows the last reading screen instead of the live tail. Render-only: input,
    /// selection, links and copy keep reading the live projection or the viewport core.
    pub(crate) fn pane_history_stand_in(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<&ViewportWindow> {
        let history = self.history_positions?;
        if self.copy_mode().is_some() {
            return None;
        }
        let key = self.state.as_ref()?.pane_by_panel(panel)?.pane_ref();
        let Some(projection) = self.panes.iter().find(|projection| projection.key == key) else {
            // The returning viewer is still connecting.
            return self.saved_reading_image(panel, None);
        };
        if projection.tail.is_some() {
            return None;
        }
        match &projection.viewport {
            // Restoration started: the image stays until a window paints or recovery begins.
            Some(viewport) => (viewport.resuming()
                && matches!(
                    viewport.surface(),
                    terminal_viewport::ViewportSurface::Entering
                        | terminal_viewport::ViewportSurface::AwaitingWindow
                ))
            .then(|| history.restoring_image(&key))
            .flatten(),
            // Not yet examined: the same bookmark the restore driver would accept.
            None if !history.examined(&key) => {
                let Some(frame) = projection.value.frame() else {
                    return self.saved_reading_image(panel, projection.value.host_terminal_id());
                };
                let source = self.painted_content_source(panel)?;
                let saved = history.bank.get(&source.member)?;
                saved.restorable(&source, frame)?;
                saved.image().map(AsRef::as_ref)
            }
            None => None,
        }
    }

    /// Before the returning viewer's first live frame nothing proves the live tail current
    /// either, so a member saved at a reading position shows that reading screen instead of
    /// retained live pixels. The first frame then decides restoration as usual.
    fn saved_reading_image(
        &self,
        panel: &WorkbenchPanelId,
        host_terminal: Option<&str>,
    ) -> Option<&ViewportWindow> {
        // A failed or retired viewer shows its failure, never an old reading screen.
        let record = self.state.as_ref()?.pane_by_panel(panel)?;
        if self.retirement.is_some()
            || record.fault().is_some()
            || matches!(record.provenance(), CreateTerminalProvenance::Failed(_))
        {
            return None;
        }
        let saved = self
            .history_positions?
            .bank
            .get(&self.painted_member(panel)?)?;
        if !matches!(saved.choice, history_positions::Choice::History(_))
            || host_terminal.is_some_and(|id| {
                orchbee_client_server_protocol::HostTerminalId::parse(id)
                    .ok()
                    .as_ref()
                    != Some(&saved.source.host_terminal)
            })
        {
            return None;
        }
        saved.image().map(AsRef::as_ref)
    }

    /// Capture the exact canonical member and terminal row surface this view
    /// would paint for one panel. Loading indicators and unbound panes expose
    /// no link source.
    pub(crate) fn painted_content_source(
        &self,
        panel_id: &WorkbenchPanelId,
    ) -> Option<crate::terminal_content::ContentSource> {
        self.content_source(panel_id, true)
    }

    /// Copy owns a local view of the complete admitted grid, independent of the live crop.
    pub(crate) fn copy_content_source(
        &self,
        panel_id: &WorkbenchPanelId,
    ) -> Option<crate::terminal_content::ContentSource> {
        self.content_source(panel_id, false)
    }

    /// The canonical member this view paints for one panel: the active Tab's selected
    /// presentation, bound to the panel's current record.
    fn painted_member(
        &self,
        panel_id: &WorkbenchPanelId,
    ) -> Option<crate::terminal_content::SnapshotMember> {
        let state = self.state.as_ref()?;
        let record = state.pane_by_panel(panel_id)?;
        let tab = self.tab(self.active_position()?.checked_sub(1)?)?;
        if tab.tab_id() != record.pane_ref().anchor().tab_id() {
            return None;
        }
        let panel = (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .find(|panel| panel.panel_id() == panel_id)?;
        let selected = self.selected_presentation(panel)?;
        let binding = selected.binding()?;
        if record.binding() != binding {
            return None;
        }
        Some(crate::terminal_content::SnapshotMember {
            session: state.session_id().clone(),
            context: state.terminal_context_id()?.clone(),
            tab: tab.tab_id().clone(),
            panel: panel_id.clone(),
            presentation: selected.presentation_id().clone(),
            worker: binding.worker_id().clone(),
            terminal: binding.terminal_id().clone(),
        })
    }

    fn content_source(
        &self,
        panel_id: &WorkbenchPanelId,
        crop_live: bool,
    ) -> Option<crate::terminal_content::ContentSource> {
        use crate::terminal_content::{ContentSource, PaintedRows, TerminalScreen};

        let state = self.state.as_ref()?;
        let record = state.pane_by_panel(panel_id)?;
        let pane = record.pane_ref();
        let member = self.painted_member(panel_id)?;
        let projection = self.pane_projection(panel_id)?;
        if self
            .panes
            .iter()
            .any(|pane| pane.key == record.pane_ref() && pane.tail.is_some())
            && self.pane_tail_window(panel_id).is_none()
        {
            return None;
        }
        let host_terminal =
            orchbee_client_server_protocol::HostTerminalId::parse(projection.host_terminal_id()?)
                .ok()?;
        let (screen, rows) = match self.pane_viewport(panel_id).or_else(|| {
            self.pane_tail_window(panel_id)
                .map(|(window, _)| ViewportSurface::Window { window })
        }) {
            Some(ViewportSurface::Window { window, .. }) => (
                TerminalScreen::Primary,
                PaintedRows {
                    attachment: window.route.attachment_id,
                    host_epoch: window.route.host_epoch,
                    sequence: window.route.sequence,
                    generation: window.route.generation,
                    revision: window.route.revision,
                    columns: window.route.columns,
                    start_column: 0,
                    total_rows: window.route.total_rows,
                    start_row: window.route.start_row,
                    row_count: window.route.row_count,
                    history: true,
                },
            ),
            Some(
                ViewportSurface::Entering
                | ViewportSurface::AwaitingWindow
                | ViewportSurface::Recovering,
            ) => return None,
            None => {
                let frame = projection.frame()?;
                let mut rows = PaintedRows::live(frame)?;
                if crop_live && let Some(crop) = self.pane_live_view(panel_id) {
                    rows.start_column = crop.column;
                    rows.start_row = rows.start_row.checked_add(u64::from(crop.row))?;
                    rows.row_count = crop.rows;
                }
                (TerminalScreen::from_frame(frame), rows)
            }
        };
        Some(ContentSource {
            pane,
            member,
            host_terminal,
            screen,
            rows,
        })
    }

    pub(crate) fn painted_link_source(
        &self,
        panel_id: &WorkbenchPanelId,
    ) -> Option<crate::terminal_link_activation::PaintedLinkSource> {
        // A bookmark image paints rows the live source does not describe.
        if self.pane_history_stand_in(panel_id).is_some() {
            return None;
        }
        self.painted_content_source(panel_id)
    }

    /// The same local live rectangle used by paint, selection and content inspection.
    pub(crate) fn pane_live_view(
        &self,
        panel: &WorkbenchPanelId,
    ) -> Option<crate::terminal_live_view::LiveView> {
        let record = self.state.as_ref()?.pane_by_panel(panel)?;
        let projection = self.panes.iter().find(|p| p.key == record.pane_ref())?;
        if projection.viewport.is_some() {
            return None;
        }
        let frame = projection.value.frame()?;
        let geometry = record.observed_geometry();
        Some(crate::terminal_live_view::LiveView::new(
            frame,
            geometry.columns(),
            geometry.rows(),
        ))
    }

    /// The panel identity of the focus pane — the leaf that takes input,
    /// resize and the focused-frame chrome.
    pub(crate) const fn focus_panel_id(&self) -> Option<&'a WorkbenchPanelId> {
        self.focus
    }
    pub fn focused_member(&self) -> Option<super::ClientMemberTarget> {
        if self.retirement.is_some() {
            return None;
        }
        self.shown_member()
    }

    /// The member the view focuses, as it last showed it, even once its Client retired.
    fn shown_member(&self) -> Option<super::ClientMemberTarget> {
        let tab = self.tab(self.active_position()?.checked_sub(1)?)?;
        let panel = (0..tab.panel_count())
            .filter_map(|i| tab.panel(i))
            .find(|p| Some(p.panel_id()) == self.focus_panel_id())?;
        Some(super::ClientMemberTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            presentation: self.selected_presentation(panel)?.presentation_id().clone(),
        })
    }

    /// The active Tab renders zoomed: the focused leaf draws across the
    /// whole pane content area while hidden leaves stay attached but
    /// undrawn. Volatile Client-local Client state.
    pub fn zoom_active(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(ClientStateView::zoom_active)
    }

    pub const fn retirement(&self) -> Option<DisplayRetirement> {
        self.retirement
    }

    /// Whether the shell is bringing this retired local connection back.
    pub const fn rejoining(&self) -> bool {
        self.rejoining && self.retirement.is_some()
    }

    /// The Start Agent picker's read handle — `Some` only while the picker is
    /// open, so a closed picker never paints and never claims hits.
    pub const fn agent_board(&self) -> Option<&AgentBoardView<'a>> {
        self.board.as_ref()
    }

    pub(crate) fn copy_mode(&self) -> Option<crate::terminal_copy_mode::CopyModeView<'a>> {
        self.copy_mode
            .and_then(super::copy_episode::CopyModeEpisodes::view)
    }

    /// The crop origin the copy episode's last presented frame painted.
    pub(crate) fn copy_crop(&self) -> Option<crate::terminal_copy_mode::CopyModeCursor> {
        self.copy_mode
            .and_then(super::copy_episode::CopyModeEpisodes::crop)
    }

    /// The open Find bar, the pane it searches and the token its painted targets carry.
    pub(crate) fn find_bar(
        &self,
    ) -> Option<(
        &'a PaneRef,
        &'a crate::terminal_find::FindBar,
        crate::terminal_find::FindToken,
    )> {
        let episodes = self.copy_mode?;
        Some((
            episodes.key()?,
            episodes.find()?,
            crate::terminal_find::FindToken(episodes.id()?),
        ))
    }
}

#[cfg(any(test, feature = "test-support"))]
impl<'a> WorkbenchClientView<'a> {
    /// Empty, unobstructed Native surface for consumers whose test owns no Client state.
    pub fn notification_test_view() -> Self {
        Self {
            child_drawer_start: crate::child_drawer::DrawerStart::Initial,
            worktree: None,
            menu: None,
            settings: None,
            duplication: None,
            held_restore: None,
            confirmation_offer: None,
            quota_resume: None,
            left_worktrees: None,
            completion_reminder: None,
            state: None,
            close_question: None,
            resize: None,
            panes: &[],
            retained_frames: None,
            titles: None,
            history_positions: None,
            normal_exits: None,
            focus: None,
            projection_status: ClientProjectionStatus::Empty,
            retirement: None,
            retirement_requested: false,
            rejoining: false,
            board: None,
            copy_mode: None,
            attention: None,
            reports: None,
            graphics: None,
            graphics_surface: None,
            command_notice: None,
            notice_context: None,
            popup: None,
            pictures: None,
            panel_views: None,
            content_drags: false,
            update: None,
            terminal_runtime: TerminalRuntimeState::Serving,
            terminal_machines: &[],
            terminal_stops: &[],
            machines: None,
            machine_facts: None,
            new_tab_menu: None,
            child_closes_alone: false,
            desktop: DesktopButton::Checking,
            unsaved_contents: &[],
            link_box: None,
            processes: None,
            usage: None,
        }
    }

    /// Test-only view over a bare Client state: the caller supplies the
    /// live projections and the focus draw status the paint pass would
    /// report — the exact shape `pane_geometries`, `arranged_pane_area`, and
    /// the renderer consume.
    #[cfg(test)]
    pub(crate) fn test_view(
        state: &'a WorkbenchClientState,
        panes: &'a [KeyedProjection],
        projection_status: ClientProjectionStatus,
    ) -> Self {
        Self {
            child_drawer_start: crate::child_drawer::DrawerStart::Initial,
            worktree: None,
            menu: None,
            settings: None,
            duplication: None,
            held_restore: None,
            confirmation_offer: None,
            quota_resume: None,
            left_worktrees: None,
            completion_reminder: None,
            state: Some(state.view()),
            close_question: None,
            resize: None,
            panes,
            retained_frames: None,
            titles: None,
            history_positions: None,
            normal_exits: None,
            focus: state.focus_panel_id(),
            projection_status,
            retirement: None,
            retirement_requested: false,
            rejoining: false,
            board: None,
            copy_mode: None,
            attention: None,
            reports: None,
            graphics: None,
            graphics_surface: None,
            command_notice: None,
            notice_context: None,
            popup: None,
            pictures: None,
            panel_views: None,
            content_drags: false,
            update: None,
            terminal_runtime: TerminalRuntimeState::Serving,
            terminal_machines: &[],
            terminal_stops: &[],
            machines: None,
            machine_facts: None,
            new_tab_menu: None,
            child_closes_alone: false,
            desktop: DesktopButton::Checking,
            unsaved_contents: &[],
            link_box: None,
            processes: None,
            usage: None,
        }
    }
}

/// One pane's installed projection plus its draw status, keyed by the exact
/// incarnation the `Attached` event settled.
pub(crate) struct KeyedProjection {
    key: PaneRef,
    value: TerminalProjection,
    status: ClientProjectionStatus,
    /// The Server reported something to Poll, or a new viewer is about to have its first frame.
    record_ready: bool,
    /// The retained-row lease for manual history or a verified automatic tail window.
    /// No core exists before its `Enter` step is admitted; `tail` identifies live-input use.
    viewport: Option<TerminalViewport>,
    /// Automatic tail holds the same history lease, but never captures ordinary input.
    tail: Option<super::terminal_tail::Target>,
    tail_attempted: Option<super::terminal_tail::Target>,
    tail_trim: super::terminal_tail::Trim,
    /// Rows above the seam of the last acknowledged tail window, painted over newer live frames.
    tail_retained: Option<super::terminal_tail::RetainedTail>,
    /// Strict per-incarnation kind-53 sequence cursor: the next
    /// `HistoryChanged` must exceed this or the stream is malformed.
    history_sequence: u64,
    /// Resyncs after refused records since the last applied frame; see `projection_resync`.
    resyncs: u8,
    /// Per-incarnation history read watermark: the highest `request_sequence`
    /// ever staged for this attachment. The host's
    /// `last_row_request_sequence` is attachment-scoped and survives
    /// viewport episodes, so a re-entered history episode resumes above it;
    /// a re-minted `KeyedProjection` starts at 0 because a new attachment
    /// legitimately resets the space.
    read_watermark: u64,
    selection: Option<super::terminal_selection::Driver>,
    effect_stream: super::terminal_effects::Stream,
}

impl KeyedProjection {
    /// The draw facts that the retained-frame bank reads from this pane.
    fn drawn(&self) -> retained_frames::DrawnPane<'_> {
        retained_frames::DrawnPane {
            key: &self.key,
            status: self.status,
            history: self.viewport.is_some(),
            projection: &self.value,
        }
    }
}

#[cfg(test)]
impl KeyedProjection {
    /// Test-only record for [`WorkbenchClientView::test_view`]: a live
    /// projection bound to an exact pane incarnation.
    pub(crate) fn for_test(
        key: PaneRef,
        value: TerminalProjection,
        status: ClientProjectionStatus,
    ) -> Self {
        Self {
            effect_stream: super::terminal_effects::Stream::new(
                *value.attachment(),
                *value.epoch(),
            ),
            key,
            value,
            status,
            record_ready: false,
            viewport: None,
            tail: None,
            tail_attempted: None,
            tail_trim: super::terminal_tail::Trim::default(),
            tail_retained: None,
            history_sequence: 0,
            resyncs: 0,
            read_watermark: 0,
            selection: None,
        }
    }
}

struct PendingDraw {
    poll_key: super::mailbox::PollKey,
    settlement: CausalSettlement,
    frame: Option<FrameIdentity>,
    ordinary: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum ActionBuildError {
    Busy,
    NoOp,
    OutOfRange(u8),
    Protocol,
}

pub struct WorkbenchClientUi {
    capabilities: crate::tui_capabilities::Capabilities,
    notice_timer: crate::transient_notice::NoticeTimer<WorkbenchClientNotice>,
    setup_notice_timer: crate::transient_notice::NoticeTimer<SetupStatus>,
    /// Keyed by the Closed operation's generation; the receipt outlives the notice.
    workspace_closed_timer: crate::transient_notice::NoticeTimer<u64>,
    /// A hidden Opened worktree result states its success like any one-shot notice.
    worktree_opened_timer: crate::transient_notice::NoticeTimer<()>,
    settings: settings::Coordinator,
    duplication: tab_duplication::Duplication,
    held_restore: held_restore::HeldRestore,
    /// The focus the Client this one replaces showed, which this one's start could not name.
    rejoin_focus: Option<rejoin_focus::RejoinFocus>,
    agent_confirmations: agent_confirmations::AgentConfirmations,
    quota_resumes: quota_resumes::QuotaResumes,
    left_worktrees: left_worktrees::LeftWorktrees,
    completion_acknowledgements: agent_completion::CompletionAcknowledgements,
    machine_release: machine_release::MachineRelease,
    /// The Server's resume facts this Client already decided to show or not.
    agent_not_resumed: agent_not_resumed::AgentNotResumedNotices,
    /// The Server's start facts this Client already decided to show or not.
    agent_start_failure: agent_start_failure::AgentStartFailureNotices,
    launch_profiles: launch_profiles::Coordinator,
    preferences: orchbee_workbench_protocol::UserSettingsValues,
    completion_reminders: super::completion_reminders::State,
    notification_base: (
        u64,
        orchbee_user_settings::notification_policy::NotificationSettings,
    ),
    /// Whether the `ClientView` card announces an Agent now; composition writes it from that
    /// owner's answer on every automatic-notification tick.
    notification_target: bool,
    /// What an Agent's row shows at its end, which the menus' rows name.
    sidebar_row_end: crate::client_view::sidebar_rows::RowEnd,
    /// The version the Update control offers while it is Ready; composition writes it on every
    /// tick from the release store watcher.
    update_version: Option<String>,
    /// Where every child terminal drawer starts, which a person moves with a drawer's top edge;
    /// kept until this Client exits.
    child_drawer_start: crate::child_drawer::DrawerStart,
    menus: action_menus::MenuEpisode,
    /// What Search lists of the sidebar's places; composition hands them over on every tick.
    search: action_menus::SearchSources,
    /// The installed configured commands the global menu lists, from the applied key profile,
    /// each with the Server's name for it.
    configured_commands: Vec<(String, Option<String>)>,
    /// The machine manager's newest facts for Change machine; `None` until it hands any over.
    machine_facts: Option<crate::machine_change::Facts>,
    /// Where remote nodes run, the change of a level's machine under way.
    machine_placement: machine_placement::MachinePlacement,
    /// A move a drag carried on to another Workspace, on its way.
    carried_moves: carried_moves::CarriedMoves,
    mailbox: Option<Arc<CommandMailbox>>,
    clock: Clock,
    outer_focused: Option<bool>,
    focus_control: control_takeover::FocusControl,
    state: Option<WorkbenchClientState>,
    /// The Start Agent picker's owner.
    board: crate::agent_board::AgentBoard,
    /// The picker's startup jobs; they settle into `board`'s start state.
    start_jobs: crate::agent_board::start::jobs::Jobs,
    /// The Session's Agent catalog stream; its reports settle into `board`'s start state.
    agent_catalog: super::agent_catalog::Lane,
    /// The Session's terminal-runtime stream and the state it last reported.
    terminal_runtime: super::terminal_runtime::Lane,
    terminal_runtime_state: TerminalRuntimeState,
    /// The machines whose remote node serves none of the Session's terminals, as the stream last
    /// reported them.
    terminal_machines: Vec<TerminalRuntimeMachine>,
    /// The Presentations whose terminal a machine stopped for good, as the stream last reported
    /// them.
    terminal_stops: Vec<TerminalRuntimeStop>,
    /// The Server serves again after a replacement: the shown Tab re-attaches at once.
    runtime_reattach: bool,
    /// The Server serves again: the composition reopens the title streams it closed.
    runtime_served: bool,
    worktrees: worktree_launch::Coordinator,
    attention: super::agent_attention::AgentAttention,
    reports: super::panel_reports::PanelReports,
    graphics: super::pane_graphics::Driver,
    overlays: Option<Box<dyn super::plugin_overlay_port::PluginOverlays>>,
    links: crate::terminal_link_activation::Driver,
    /// Where the link setting sends clicked web addresses.
    link_opening: crate::link_opening::LinkOpening,
    /// The hint whose page the person opened, until composition hands it to the view.
    opened_hint_page: Option<crate::one_time_hint::OneTimeHint>,
    /// Work that a person started went to its Workspace, until composition has the view give the
    /// keyboard to the terminal there.
    workspace_entered: bool,
    link_boxes: link_box::LinkBoxes,
    page_commands: page_commands::PageCommands,
    processes: processes_page::ProcessesPages,
    usage: usage_page::UsagePages,
    copy_mode: super::copy_episode::CopyModeEpisodes,
    /// The copy motion and search driver whose answers settle into `copy_mode`.
    copy_query: crate::terminal_copy_query::driver::Driver,
    popup: crate::independent_popup::Driver,
    /// The read-only views behind the pictures-in-picture' last lines, which follow what the last
    /// frame drew.
    pictures: crate::read_only_view::ReadOnlyViews,
    /// The read-only views behind the panes of the Areas this window shows without the focus,
    /// which follow what the last frame drew.
    panel_views: crate::read_only_view::ReadOnlyViews,
    command_notice: super::command_notice::CommandNotice,
    /// The terminal this window types into, and whether typing stopped once it moved elsewhere.
    typing: typing_hold::TypingHold,
    /// Images pasted into a terminal on their way to its machine.
    image_pastes: super::image_pastes::ImagePastes,
    /// Whether closing one Tab or Panel first asks the Server if it may close unasked. Harnesses
    /// that script every Server exchange present each confirmation instead.
    idle_close: bool,
    /// `presentation_id → workbench placement` over the freshest observed
    /// canonical snapshot — a pure function of that snapshot, rebuilt
    /// whole on every snapshot-bearing event.
    agent_index: crate::agent_board::PresentationIndex,
    projections: Vec<KeyedProjection>,
    retained_frames: retained_frames::RetainedFrames,
    /// What each Presentation's terminal title names it, by the rule both Clients share.
    presentation_titles: presentation_titles::PresentationTitles,
    normal_exits: super::normal_exit_hold::NormalExitHolds<PaneRef>,
    navigation_draw: navigation_draw::NavigationDraw,
    history_positions: history_positions::Coordinator,
    effects: super::terminal_effects::Queue,
    terminal_effect: Option<super::terminal_effects::Job>,
    desktop: desktop_show::DesktopShow,
    clipboard: Option<Box<dyn super::clipboard_port::ClipboardWriter>>,
    diagnostics: Option<Box<dyn super::diagnostics_port::Diagnostics>>,
    host: super::host_facts::HostFacts,
    pending_draws: Vec<PendingDraw>,
    poll_cursor: usize,
    ordinary_poll_serial: Option<u64>,
    /// The settlement read of a followed Workspace or Project close that is queued, executing,
    /// or whose observation the UI has not applied yet. At most one is outstanding.
    workspace_close_read: Option<u64>,
    next_empty_poll: Option<orchbee_client_exchange::time::Instant>,
    next_fallback_poll: Option<orchbee_client_exchange::time::Instant>,
    publications: Option<Box<dyn crate::workbench_port::ChangeWatch>>,
    held_intents: held_intent::HeldIntents,
    close_question: close_question::OpenCloseQuestion,
    /// The Panel focus history Last Panel steps back through.
    panel_focus_history: last_panel::PanelFocusHistory,
    viewer_recovery: viewer_recovery::ViewerRecovery,
    retirement_failure: Option<CarrierFailure>,
    retirement_finalized: bool,
    retirement: Option<DisplayRetirement>,
    /// The shell is bringing this retired local connection back.
    rejoining: bool,
    retired_mailbox_seed: Option<super::mailbox::RetiredMailboxSeed>,
    retirement_poll_serial: Option<u64>,
    retired_peer: Option<crate::workbench_state::retired_membership::RetiredMembershipOrigin>,
    retired_peer_attempt: Option<retired_membership::RetiredMembershipAttempt>,
    /// The shell areas the last frame laid the current Workspace's Areas of Tabs out in.
    layout_areas: Option<crate::tui_layout::ShellAreas>,
}

mod scrollbar;

mod area_moves;
mod carried_moves;
mod child_drawer;
mod client_presentation;
mod client_viewport;
mod companion_areas;
mod completion_reminders;
mod content_close;
mod content_moves;
pub mod control_steps;
mod desktop_show;
mod floating_areas;
mod hint_pages;
mod independent_popup;
mod input_capture;
mod input_routing;
mod link_activation;
mod link_box;
mod navigation_draw;
mod page_commands;
mod pane_arrangement;
mod processes_page;
mod terminal_tail;
mod typing_hold;
mod usage_page;
mod viewer_recovery;

impl WorkbenchClientUi {
    pub fn set_ui_wakeup(&self, wakeup: Option<Box<dyn super::mailbox::UiWake>>) {
        if let Some(mailbox) = &self.mailbox {
            mailbox.set_ui_wakeup(wakeup);
        }
    }

    pub fn next_poll_delay(&self) -> Option<std::time::Duration> {
        if self.retirement_failure.is_some() {
            return None;
        }
        // Without a pane to poll the timer has nobody to wake for: what brings one back is an event
        // of its own.
        let ordinary = self
            .next_unhinted_poll()
            .filter(|_| self.ordinary_poll_serial.is_none() && !self.poll_turns().is_empty());
        let close = self
            .state
            .as_ref()
            .and_then(|state| state.close_set_wake(self.clock.now()));
        let summary = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::close_set_summary_deadline);
        let pending = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::close_pending_deadline);
        ordinary
            .into_iter()
            .chain(close)
            .chain(summary)
            .chain(pending)
            .chain(self.duplication.wake())
            .chain(self.held_restore.wake())
            .chain(self.machine_placement.wake())
            .chain(self.carried_moves.wake())
            .chain(self.link_boxes.wake())
            .chain(self.page_commands.wake())
            .chain(self.processes.wake())
            .chain(self.usage.wake())
            .chain(self.agent_confirmations.wake())
            .chain(self.quota_resumes.wake())
            .chain(self.left_worktrees.wake())
            .chain(self.completion_acknowledgements.wake())
            .chain(self.machine_release.wake())
            .chain(self.held_intent_wake())
            .chain(self.find_wake())
            .chain(self.worktrees.reads_wake(self.clock.now()))
            .chain(self.menus.typed_wake())
            .chain(self.image_pastes.wake(self.clock.now()))
            .min()
            .map(|at| at.saturating_duration_since(self.clock.now()))
    }

    pub fn host_focus(&self) -> Option<bool> {
        self.outer_focused
    }
    pub fn outer_title_focused(&self) -> bool {
        self.outer_focused.unwrap_or(false)
    }
    /// Installs the writer that copied text reaches; without one, every copy settles as
    /// unsupported.
    pub fn set_clipboard(&mut self, writer: Box<dyn super::clipboard_port::ClipboardWriter>) {
        self.clipboard = Some(writer);
    }
    /// Installs the diagnostic log the UI writes its records to; without one, it records nothing.
    pub fn set_diagnostics(&mut self, diagnostics: Box<dyn super::diagnostics_port::Diagnostics>) {
        self.diagnostics = Some(diagnostics);
    }
    /// Installs how this computer's System shell resolves; without it, no launch profile starts
    /// the System shell here.
    pub fn set_system_shell(&mut self, resolve: launch_profiles::SystemShell) {
        self.launch_profiles.set_system_shell(resolve);
    }
    /// Installs what the UI reads about its host; until then it reads a host that reports none.
    pub fn set_host_facts(&mut self, facts: super::host_facts::HostFacts) {
        self.settings
            .editor
            .configure_environment(facts.environment);
        self.host = facts;
    }
    pub fn configuration_clock(&self) -> Clock {
        self.clock.clone()
    }

    /// Follows what an Agent's row shows at its end, which the menus' rows say the opposite of.
    pub(crate) fn observe_sidebar_row_end(
        &mut self,
        end: crate::client_view::sidebar_rows::RowEnd,
    ) {
        self.sidebar_row_end = end;
    }

    /// A UI for test harnesses: every capability, and every close confirmed without asking the
    /// Server.
    #[cfg(any(test, feature = "test-support"))]
    pub fn new(mailbox: Arc<CommandMailbox>, clock: Clock) -> Self {
        Self::with_capabilities(mailbox, clock, crate::tui_capabilities::Capabilities::all())
            .confirming_every_close()
    }

    /// Presents every Tab and Panel close confirmation without asking the Server first, for
    /// harnesses that script each Server exchange.
    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn confirming_every_close(mut self) -> Self {
        self.idle_close = false;
        self
    }
    pub fn with_capabilities(
        mailbox: Arc<CommandMailbox>,
        clock: Clock,
        capabilities: crate::tui_capabilities::Capabilities,
    ) -> Self {
        Self {
            capabilities,
            mailbox: Some(mailbox),
            board: crate::agent_board::AgentBoard::new(
                capabilities.supports(crate::tui_capabilities::Capability::AgentLaunch),
            ),
            start_jobs: Default::default(),
            agent_catalog: Default::default(),
            terminal_runtime: Default::default(),
            terminal_runtime_state: TerminalRuntimeState::Serving,
            terminal_machines: Vec::new(),
            terminal_stops: Vec::new(),
            runtime_reattach: false,
            runtime_served: false,
            worktrees: worktree_launch::Coordinator::default(),
            menus: action_menus::MenuEpisode::default(),
            search: action_menus::SearchSources::default(),
            configured_commands: Vec::new(),
            machine_facts: None,
            machine_placement: machine_placement::MachinePlacement::default(),
            carried_moves: carried_moves::CarriedMoves::default(),
            settings: settings::Coordinator::new(
                capabilities.login_shell,
                capabilities.supports(crate::tui_capabilities::Capability::SavedMachines),
                hint_pages::page_route(capabilities),
            ),
            duplication: tab_duplication::Duplication::default(),
            held_restore: held_restore::HeldRestore::default(),
            rejoin_focus: None,
            agent_confirmations: agent_confirmations::AgentConfirmations::default(),
            quota_resumes: quota_resumes::QuotaResumes::default(),
            left_worktrees: left_worktrees::LeftWorktrees::default(),
            completion_acknowledgements: agent_completion::CompletionAcknowledgements::default(),
            machine_release: machine_release::MachineRelease::default(),
            agent_not_resumed: agent_not_resumed::AgentNotResumedNotices::default(),
            agent_start_failure: agent_start_failure::AgentStartFailureNotices::default(),
            notice_timer: Default::default(),
            setup_notice_timer: Default::default(),
            workspace_closed_timer: Default::default(),
            worktree_opened_timer: Default::default(),
            launch_profiles: launch_profiles::Coordinator::default(),
            preferences: orchbee_workbench_protocol::UserSettingsValues::default(),
            completion_reminders: super::completion_reminders::State::default(),
            notification_base: (
                0,
                orchbee_user_settings::notification_policy::NotificationSettings::default(),
            ),
            attention: super::agent_attention::AgentAttention::new(clock.clone()),
            reports: super::panel_reports::PanelReports::new(clock.clone()),
            graphics: super::pane_graphics::Driver::new(clock.clone()),
            overlays: None,
            links: crate::terminal_link_activation::Driver::new(clock.clone()),
            link_opening: crate::link_opening::LinkOpening::default(),
            opened_hint_page: None,
            workspace_entered: false,
            link_boxes: link_box::LinkBoxes::default(),
            page_commands: page_commands::PageCommands::default(),
            processes: processes_page::ProcessesPages::default(),
            usage: usage_page::UsagePages::default(),
            copy_mode: super::copy_episode::CopyModeEpisodes::default(),
            copy_query: crate::terminal_copy_query::driver::Driver::new(clock.clone()),
            popup: crate::independent_popup::Driver::default(),
            pictures: crate::read_only_view::ReadOnlyViews::new(
                crate::read_only_view::MAXIMUM_PICTURE_VIEWS,
            ),
            panel_views: crate::read_only_view::ReadOnlyViews::new(
                crate::read_only_view::MAXIMUM_PANEL_VIEWS,
            ),
            command_notice: super::command_notice::CommandNotice::default(),
            typing: typing_hold::TypingHold::default(),
            image_pastes: super::image_pastes::ImagePastes::default(),
            idle_close: true,
            agent_index: crate::agent_board::PresentationIndex::default(),
            clock,
            state: None,
            outer_focused: None,
            focus_control: control_takeover::FocusControl::default(),
            projections: Vec::new(),
            retained_frames: retained_frames::RetainedFrames::default(),
            presentation_titles: presentation_titles::PresentationTitles::default(),
            normal_exits: super::normal_exit_hold::NormalExitHolds::default(),
            navigation_draw: navigation_draw::NavigationDraw::default(),
            history_positions: history_positions::Coordinator::default(),
            effects: super::terminal_effects::Queue::default(),
            terminal_effect: None,
            desktop: desktop_show::DesktopShow::default(),
            clipboard: None,
            diagnostics: None,
            host: super::host_facts::HostFacts::default(),

            pending_draws: Vec::new(),
            poll_cursor: 0,
            ordinary_poll_serial: None,
            workspace_close_read: None,
            next_empty_poll: None,
            next_fallback_poll: None,
            publications: None,
            held_intents: held_intent::HeldIntents::default(),
            close_question: close_question::OpenCloseQuestion::default(),
            panel_focus_history: last_panel::PanelFocusHistory::default(),
            viewer_recovery: viewer_recovery::ViewerRecovery::default(),
            retirement_failure: None,
            notification_target: false,
            sidebar_row_end: Default::default(),
            update_version: None,
            child_drawer_start: crate::child_drawer::DrawerStart::Initial,
            retirement_finalized: false,
            retirement: None,
            rejoining: false,
            retired_mailbox_seed: None,
            retirement_poll_serial: None,
            retired_peer: None,
            retired_peer_attempt: None,
            layout_areas: None,
        }
    }

    /// The language of the copy this Client writes: the confirmed setting, or under System this
    /// process's locale.
    pub(super) fn authored_locale(&self) -> crate::localization::Locale {
        use orchbee_workbench_protocol::NativeCopyLocale;
        match self.preferences.locale.native_copy() {
            NativeCopyLocale::EnUs => crate::localization::Locale::EnUs,
            NativeCopyLocale::ZhCn => crate::localization::Locale::ZhCn,
            NativeCopyLocale::System => self.host.locale,
        }
    }

    pub fn view(&self) -> WorkbenchClientView<'_> {
        let command_notice = self.settings.notice().map(WorkbenchClientNotice::Settings);
        let command_notice = command_notice
            .or_else(|| self.links.notice().and_then(link_notice))
            .or_else(|| self.command_notice.current(self.clock.now()))
            .or_else(|| self.image_paste_notice());
        let state = self.state.as_ref();
        let focus = state.and_then(WorkbenchClientState::focus_panel_id);
        // Drop projections whose exact incarnation no longer exists — the
        // settle paths normally remove them, this filter is the last fence.
        let focus_status = focus
            .and_then(|panel| {
                state
                    .and_then(|state| state.pane_by_panel(panel))
                    .map(|record| record.pane_ref())
            })
            .and_then(|key| {
                self.projections
                    .iter()
                    .find(|projection| projection.key == key)
            })
            .map_or(ClientProjectionStatus::Empty, |projection| {
                projection.status
            });
        WorkbenchClientView {
            resize: None,
            child_drawer_start: self.child_drawer_start,
            state: state.map(WorkbenchClientState::view),
            close_question: Some(&self.close_question),
            panes: &self.projections,
            retained_frames: state.map(|state| self.retained_frames.view(state)),
            titles: Some(&self.presentation_titles),
            history_positions: Some(&self.history_positions),
            normal_exits: Some(&self.normal_exits),
            focus,
            projection_status: focus_status,
            retirement: self.retirement,
            retirement_requested: self.retirement_failure.is_some(),
            rejoining: self.rejoining,
            board: self.agent_board_view(),
            copy_mode: Some(&self.copy_mode),
            attention: Some(&self.attention),
            reports: state
                .filter(|s| self.reports.matches(s))
                .map(|_| &self.reports),
            graphics: state
                .filter(|_| self.retirement.is_none())
                .map(|_| &self.graphics),
            graphics_surface: None,
            command_notice,
            notice_context: self.command_notice.context(),
            popup: Some(&self.popup),
            pictures: Some(&self.pictures),
            panel_views: Some(&self.panel_views),
            content_drags: self.serves_area_commands(),
            update: self.update_version.as_deref(),
            terminal_runtime: self.terminal_runtime_state,
            terminal_machines: &self.terminal_machines,
            terminal_stops: &self.terminal_stops,
            machines: None,
            machine_facts: self.machine_facts.as_ref(),
            // `[v]` is painted only beside a current Workspace's `[+]`, so this skips the
            // new-Tab menu's own Workspace check, which reads this view. On another machine the
            // menu holds that machine's System shell alone, `[+]`'s own click.
            new_tab_menu: (!self.starts_elsewhere(launch_profiles::NewTerminal::Tab)).then(|| {
                NewTabMenu {
                    shells: self.preferences.launch_profiles.profiles.len(),
                    agents: self.menu_agent_board(),
                }
            }),
            child_closes_alone: self.child_terminal_actions(),
            desktop: self.desktop_button(),
            unsaved_contents: self.unsaved_contents(),
            link_box: self.link_boxes.card(),
            processes: Some(&self.processes),
            usage: Some(&self.usage),
            worktree: Some(&self.worktrees.launcher),
            menu: Some(&self.menus),
            settings: Some(&self.settings),
            duplication: self.duplication.progress(),
            held_restore: Some(&self.held_restore),
            confirmation_offer: self.confirmation_offer(),
            quota_resume: self.quota_resume_line(),
            left_worktrees: self.left_worktrees_line(),
            completion_reminder: self
                .retirement
                .is_none()
                .then(|| self.completion_reminders.reminder(self.clock.now()))
                .flatten(),
        }
    }

    pub fn retained_frame_bank(&self) -> RetainedFrameBank {
        RetainedFrameBank {
            frames: self.retained_frames.clone(),
            history: self.history_positions.bank.clone(),
            titles: self.presentation_titles.clone(),
            floating: self
                .state
                .as_ref()
                .map(WorkbenchClientState::floating_memory)
                .unwrap_or_default(),
            navigation: self
                .state
                .as_ref()
                .map(WorkbenchClientState::navigation_memory)
                .unwrap_or_default(),
            processes: self.processes_bank(),
            usage: self.usage_bank(),
        }
    }

    pub fn inherit_retained_frame_bank(&mut self, older: RetainedFrameBank) {
        let mut focus = None;
        if let Some(state) = &mut self.state {
            state.inherit_floating_memory(older.floating);
            focus = state.inherit_navigation_memory(older.navigation);
        }
        if let Some(state) = &self.state {
            self.presentation_titles.inherit_older(older.titles);
            self.presentation_titles
                .follow(state.cache().session_id(), |presentation| {
                    self.agent_index.binding(presentation)
                });
            self.retained_frames.inherit_older(older.frames, state);
            {
                self.history_positions
                    .bank
                    .inherit_older(older.history, state);
                self.history_positions.projections_cleared();
            }
        }
        self.inherit_processes_bank(older.processes);
        self.inherit_usage_bank(older.usage);
        // The Tab, Panel and content the replaced Client showed show again.
        if let Some(focus) = focus {
            self.owe_rejoin_focus(focus);
        }
    }

    /// Adopts the index of a newly accepted snapshot; each Presentation's title then follows the
    /// terminal that snapshot binds it to.
    fn install_agent_index(&mut self, index: crate::agent_board::PresentationIndex) {
        self.agent_index = index;
        if let Some(state) = &self.state {
            self.presentation_titles
                .follow(state.cache().session_id(), |presentation| {
                    self.agent_index.binding(presentation)
                });
        }
    }

    /// Every bound Presentation of the Session, in canonical order, whose published title this
    /// Client follows.
    pub fn title_presentations(&self) -> &[orchbee_workbench_protocol::TerminalPresentationId] {
        self.agent_index.bound_presentations()
    }

    /// Rows of the Server's `presentation-titles` streams. Reports whether a shown title changed;
    /// a title never marks anything unread, notifies or changes an Agent state.
    pub fn receive_presentation_titles(
        &mut self,
        rows: Vec<orchbee_workbench_protocol::PresentationTitleRow>,
    ) -> bool {
        if rows.is_empty() || self.retirement.is_some() {
            return false;
        }
        let Some(state) = &self.state else {
            return false;
        };
        self.presentation_titles
            .receive(state.cache().session_id(), rows, |presentation| {
                self.agent_index.binding(presentation).flatten()
            })
    }

    /// Records the live frame titles this draw used, so a Tab keeps its name after it leaves.
    fn record_live_titles(&mut self) {
        let Some(session) = self
            .state
            .as_ref()
            .map(|state| state.cache().session_id().clone())
        else {
            return;
        };
        for (presentation, binding, title) in self.view().live_titles() {
            self.presentation_titles.observe_surface(
                &session,
                &presentation,
                binding.as_ref(),
                title.as_deref(),
            );
        }
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn projection(&self) -> Option<&TerminalProjection> {
        self.view().projection()
    }

    pub fn status(&self) -> super::TerminalStatus {
        use super::TerminalStatus;
        let Some(state) = self.state.as_ref() else {
            return match self.retirement {
                Some(DisplayRetirement::OutcomeUnknown) => TerminalStatus::OutcomeUnknown,
                Some(DisplayRetirement::Unavailable | DisplayRetirement::LaunchRequestTooLarge) => {
                    TerminalStatus::Unavailable
                }
                None => TerminalStatus::Connecting,
            };
        };
        match self.view().projection_status() {
            ClientProjectionStatus::Blocked => return TerminalStatus::Blocked,
            ClientProjectionStatus::Stopped => return TerminalStatus::Unavailable,
            _ => {}
        }
        match (state.phase_kind(), state.controller_mode()) {
            (
                ClientPhaseKind::Ready | ClientPhaseKind::RenameProjectionUnavailable,
                Some(ControllerMode::Controlling(_)),
            ) => TerminalStatus::Controlling,
            (
                ClientPhaseKind::Ready | ClientPhaseKind::RenameProjectionUnavailable,
                Some(ControllerMode::ReadOnly),
            ) => TerminalStatus::ReadOnly,
            (ClientPhaseKind::Retired, _) => match self.retirement {
                Some(DisplayRetirement::OutcomeUnknown) => TerminalStatus::OutcomeUnknown,
                Some(DisplayRetirement::Unavailable | DisplayRetirement::LaunchRequestTooLarge)
                | None => TerminalStatus::Unavailable,
            },
            (
                ClientPhaseKind::SelectedWithoutAttachment
                | ClientPhaseKind::RetryableAttachUnavailable
                | ClientPhaseKind::ProjectionUnavailable,
                _,
            ) => TerminalStatus::Unavailable,
            _ => TerminalStatus::Connecting,
        }
    }

    pub fn startup_draw_ready(&self) -> bool {
        self.retirement_failure.is_none()
            && (!self.pending_draws.is_empty()
                || self.state.as_ref().is_some_and(|state| {
                    matches!(
                        state.phase_kind(),
                        ClientPhaseKind::Empty
                            | ClientPhaseKind::SelectedWithoutAttachment
                            | ClientPhaseKind::RetryableAttachUnavailable
                    )
                }))
    }

    /// Whether the lost connection's status says it is coming back; true when that changed.
    pub fn set_rejoining(&mut self, rejoining: bool) -> bool {
        let changed = self.rejoining != rejoining;
        self.rejoining = rejoining;
        changed && self.retirement.is_some()
    }

    pub const fn retirement_requested(&self) -> bool {
        self.retirement_failure.is_some() && !self.retirement_finalized
    }

    pub fn release_mailbox(&mut self) {
        if let Some(mailbox) = &self.mailbox {
            self.retired_mailbox_seed = Some(mailbox.retired_seed());
        }
        self.mailbox.take();
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn committed_target_retained_for_test(&self) -> bool {
        self.state
            .as_ref()
            .and_then(WorkbenchClientState::committed_target)
            .is_some()
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn latest_geometry_for_test(&self) -> Option<Geometry> {
        self.state
            .as_ref()
            .map(WorkbenchClientState::latest_geometry)
    }

    /// The installed Context location, which receives input, rather than the drawn mark.
    #[cfg(test)]
    pub(super) fn current_location_for_test(
        &self,
    ) -> Option<crate::client_context::ClientContextLocation> {
        self.state
            .as_ref()
            .map(|state| state.cache().location().clone())
    }

    pub fn close(&mut self, failure: CarrierFailure) {
        self.retire(failure);
    }

    /// Process exit: closes the mailbox and asks every UI-owned background thread to stop. Never
    /// waits; Client state is not settled because nothing draws it again.
    pub fn request_stop(&mut self) {
        if let Some(mailbox) = &self.mailbox {
            let _closed = mailbox.close(CarrierFailure::Closed);
        }
        self.start_jobs.request_stop();
        self.agent_catalog.close();
        self.terminal_runtime.close();
        self.attention.request_stop();
        self.reports.request_stop();
        self.graphics.request_stop();
        if let Some(overlays) = &mut self.overlays {
            overlays.request_stop();
        }
        self.links.request_stop();
        self.copy_query.request_stop();
        self.popup.request_stop();
        self.pictures.request_stop();
        self.panel_views.request_stop();
        self.usage.request_stop();
        if let Some(clipboard) = &mut self.clipboard {
            clipboard.request_stop();
        }
        self.worktrees.request_stop();
    }

    /// Process exit: after every owner was asked to stop, observes each against one deadline.
    /// Every owner is observed even after a failure; the first failure is reported.
    pub fn stop_before(
        &mut self,
        deadline: orchbee_client_exchange::time::Instant,
    ) -> std::io::Result<()> {
        self.request_stop();
        [
            self.start_jobs.stop_before(deadline),
            self.attention.stop_before(deadline),
            self.reports.stop_before(deadline),
            self.graphics.stop_before(deadline),
            self.overlays
                .as_mut()
                .map_or(Ok(()), |overlays| overlays.stop_before(deadline)),
            self.links.stop_before(deadline),
            self.copy_query.stop_before(deadline),
            self.popup.stop_before(deadline),
            self.pictures.stop_before(deadline),
            self.panel_views.stop_before(deadline),
            self.usage.stop_before(deadline),
            self.clipboard
                .as_mut()
                .map_or(Ok(()), |clipboard| clipboard.stop_before(deadline)),
            self.worktrees.stop_before(deadline),
        ]
        .into_iter()
        .fold(Ok(()), std::io::Result::and)
    }

    pub fn finalize_retirement(
        &mut self,
        pending_create: Option<PendingCreateCommit>,
        pending_panel: Option<PendingPanelCommit>,
        close_return: crate::workbench_state::CloseWorkerReturn,
    ) -> bool {
        if self.retirement_finalized {
            return pending_create.is_none()
                && pending_panel.is_none()
                && matches!(
                    close_return,
                    crate::workbench_state::CloseWorkerReturn::Returned(None)
                );
        }
        let failure = self
            .retirement_failure
            .or_else(|| {
                self.mailbox
                    .as_ref()
                    .and_then(|mailbox| mailbox.is_closed())
            })
            .unwrap_or(CarrierFailure::WorkerExited);
        let accepted = match self.state.as_mut() {
            Some(state) => {
                let panel_accepted =
                    pending_panel.is_none_or(|pending| state.retain_pending_panel(pending));
                let close_accepted = state.finalize_close_worker(close_return).is_ok();
                state.release_joined_close_references();
                state.finalize_retirement(failure, pending_create)
                    && panel_accepted
                    && close_accepted
            }
            None => pending_create.is_none() && pending_panel.is_none(),
        };
        let failure = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::retired_failure)
            .unwrap_or(failure);
        self.retirement_failure = Some(failure);
        self.retained_frames.clear();
        {
            self.history_positions = history_positions::Coordinator::default();
        }
        self.clear_projections();
        self.retirement_finalized = true;
        self.retirement = Some(match failure {
            CarrierFailure::OutcomeUnknown => DisplayRetirement::OutcomeUnknown,
            CarrierFailure::LaunchRequestTooLarge => DisplayRetirement::LaunchRequestTooLarge,
            _ => DisplayRetirement::Unavailable,
        });
        accepted
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn tick(&mut self) -> bool {
        self.tick_with_client_capture(crate::tui_composition::ClientCaptureClaims::default())
    }

    /// Advances native domain work while honoring the same client-over-native
    /// capture projection used by paint and input dispatch.
    pub fn tick_with_client_capture(
        &mut self,
        client_capture: crate::tui_composition::ClientCaptureClaims,
    ) -> bool {
        let duplicate_changed = self.duplication.expire(self.clock.now());

        if let Some(state) = &self.state {
            self.retained_frames.prune(state);
        }
        let state = self.state.as_ref();
        let exit_hold_released = self.normal_exits.release(self.clock.now(), |key| {
            state.is_some_and(|state| state.pane_present(key))
        });
        let command_notice_changed =
            self.command_notice.expire(self.clock.now()) | self.image_pastes.tick(self.clock.now());

        let effect_changed = self.settle_effect_delivery();
        if self.retirement_failure.is_some() {
            return command_notice_changed || duplicate_changed || exit_hold_released;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return command_notice_changed || duplicate_changed || exit_hold_released;
        };
        let acknowledged = if let Some(ack) = mailbox.take_close_acknowledgement()
            && let Some(state) = &mut self.state
        {
            state.acknowledge_close_lease(ack);
            true
        } else {
            false
        };
        if let Some(failure) = mailbox.is_closed() {
            self.retire(failure);
            return true;
        }
        let taken = match mailbox.take_event_before(&self.clock) {
            Ok(taken) => taken,
            Err(EventError::ForwardExpired) => {
                return command_notice_changed
                    || exit_hold_released
                    || acknowledged
                    || !self.pending_draws.is_empty();
            }
            Err(EventError::Closed(closed)) => {
                self.retire(closed.failure());
                return true;
            }
        };
        let mut changed = match taken {
            Some(taken) => self.apply_event(&mailbox, taken),
            None => false,
        };
        changed |= duplicate_changed;
        // An armed membership-recovery attempt owns the mailbox until its
        // candidate installs or the attempt settles: suppress the ordinary
        // post-event scheduler block so the queue carries the Refresh alone.
        if self.retirement_failure.is_none() && !self.retired_membership_attempt_active() {
            changed |= self
                .state
                .as_mut()
                .is_some_and(|state| state.settle_stale_close_confirmations());
            self.reconcile_ordinary_poll(&mailbox);
            changed |= self.reconcile_image_paste(&mailbox);
            changed |= self.state.as_mut().is_some_and(|state| {
                state.settle_stale_workspace_close()
                    | state.settle_stale_quick_workspace()
                    | state.settle_stale_project_rename()
                    | state.tick_workspace_close_pending(self.clock.now())
                    | state.tick_takeover(self.clock.now())
                    | state.settle_close_set(self.clock.now())
                    | state.settle_close_pending(self.clock.now())
            });
            // A held invocation takes the refresh slot its background read just released,
            // before the next background read can.
            changed |= self.replay_held_intent();
            changed |= self.drive_terminal_runtime();
            changed |= self.settle_machine_stops();
            // A lost focused viewer re-attaches before a background read can take the slot.
            changed |= self.drive_viewer_recovery(&mailbox);
            changed |= self.drive_room_wait(&mailbox);
            // So does the selection leaving a Tab whose close the Server accepted, and a Panel
            // leaving a child terminal whose close it accepted.
            changed |= self.follow_leaving_selection(&mailbox);
            changed |= self.follow_leaving_area();
            changed |= self.follow_leaving_child();
            changed |= self.follow_shown_terminal(&mailbox);
            changed |= self.follow_rejoin_focus();
            changed |= self.observe_typed_terminal();
            changed |= self.follow_moved();
            if crate::tui_composition::project_capture(client_capture, self.capture_claims())
                .is_none()
            {
                changed |= self.drive_focus_control();
            }
            changed |= self.drain_focus_input();
            if self
                .publications
                .as_ref()
                .is_some_and(|changes| changes.changed().unwrap_or(true))
                && let Some(state) = self.state.as_mut()
            {
                state.note_publication_hint();
            }
            self.drain_publication_refresh(&mailbox);
            self.schedule_close_reconciliation(&mailbox);
            self.schedule_close_read(&mailbox);
            changed |= self.schedule_workspace_close_read(&mailbox);
            changed |= self.schedule_close_set(&mailbox);
            self.schedule_pane_reconcile(&mailbox);
            // The companion lane attaches what the focused Area no longer claims room for.
            self.schedule_companion_reconcile(&mailbox);
            self.schedule_poll(&mailbox);
            changed |= self.drive_agent_board();
            {
                if let Some(state) = self.state.as_mut()
                    && self
                        .overlays
                        .as_mut()
                        .is_some_and(|overlays| overlays.tick(state))
                {
                    state.note_publication_hint();
                    changed = true;
                }
                changed |= self.drive_worktree();
                changed |= self.drive_action_menu();
                changed |= self.links.tick();
                if let Some((member, url)) = self.links.take_link_box() {
                    self.open_link_box(member, url);
                    changed = true;
                }
                changed |= self.follow_popup();
                changed |= self.pictures.tick();
                changed |= self.panel_views.tick();
                changed |= self.graphics.tick(self.state.as_ref());
                changed |= self.reports.tick(
                    self.state
                        .as_ref()
                        .and_then(super::panel_reports::Scope::capture),
                );
            }
            // Viewport deadline episodes and staged steps advance on the
            // same fair tick as the ordinary schedulers.
            changed |= self.drive_settings();
            changed |= self.drive_duplication();
            changed |= self.drive_held_restore();
            changed |= self.drive_machine_placement();
            changed |= self.drive_carried_moves();
            changed |= self.drive_link_box();
            changed |= self.settle_page_openings();
            changed |= self.drive_processes_pages();
            changed |= self.drive_usage_pages();
            changed |= self.drive_agent_confirmations();
            changed |= self.drive_quota_resumes();
            self.completion_acknowledgements.drive(self.clock.now());
            changed |= self.attention.tick();
            changed |= self.drive_completion_reminders();
            {
                changed |= self.drive_history_positions();
            }
            changed |= self.drive_terminal_tails(&mailbox);
            changed |= self.tick_viewports(&mailbox);
            self.admit_selections(&mailbox);
            {
                changed |= self.tick_copy_mode();
            }
        }
        changed |= self.expire_status_notices();
        acknowledged
            || command_notice_changed
            || exit_hold_released
            || changed
            || effect_changed
            || self.effects.has_pending()
            || !self.pending_draws.is_empty()
    }

    pub fn after_draw(&mut self) {
        // The shell calls this only after Backend::flush closed the frame.
        self.remember_navigation_draw();
        self.remember_history_positions();
        self.remember_panel_focus();
        if let Some(state) = &self.state {
            self.retained_frames
                .after_draw(state, self.projections.iter().map(KeyedProjection::drawn));
        }
        self.record_live_titles();
        self.dispatch_effect_after_draw();
        self.settle_pending_polls(true);
    }

    fn settle_pending_polls(&mut self, presented: bool) {
        if self.pending_draws.is_empty() {
            return;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        // Each pane's poll keeps its own causal slot. A held navigation frame
        // settles only non-frame events; live pixels still require a completed draw.
        let pending_draws = std::mem::take(&mut self.pending_draws);
        for pending in pending_draws {
            if !presented
                && pending.frame.is_some()
                && self
                    .state
                    .as_ref()
                    .is_some_and(|state| state.pane_projected(pending.poll_key.pane_ref()))
            {
                self.pending_draws.push(pending);
                continue;
            }
            // The settlement claims this draw's proof: a frame that was never
            // staged into a live, non-departing leaf settles as `NoFeedback` —
            // the poll-time `FrameApplied` is never forwarded for a frame the
            // screen never showed.
            let settlement = match pending.frame {
                Some(frame) => {
                    let staged = presented
                        && self.state.as_mut().is_some_and(|state| {
                            state.stage_drawn_frame(pending.poll_key.pane_ref(), frame)
                        });
                    if staged {
                        pending.settlement
                    } else {
                        CausalSettlement::NoFeedback
                    }
                }
                None => pending.settlement,
            };
            if pending.ordinary && pending.frame.is_none() {
                self.ordinary_poll_serial = None;
            }
            if let Err(closed) = mailbox.deposit_causal(&pending.poll_key, settlement) {
                self.retire(closed.failure());
                return;
            }
        }
    }

    pub fn observe_focus(&mut self, focused: bool) {
        if focused {
            self.observe_foreground(false);
        } else {
            self.inherit_host_focus(Some(false));
        }
    }
    pub fn observe_keyboard(&mut self) {
        // Windows Terminal can route keys before its FocusIn bytes. A later identical report
        // must preserve this activation and its unsent keys.
        self.observe_foreground(true);
        if self.retirement_failure.is_none()
            && let Some(state) = self.state.as_mut()
        {
            state.dismiss_unknown_outcome_notices();
        }
    }
    pub fn observe_pointer_press(&mut self) {
        self.observe_foreground(true);
        self.release_typing();
        self.forget_moved();
    }
    pub fn inherit_host_focus(&mut self, focused: Option<bool>) {
        if self.outer_focused != focused {
            self.outer_focused = focused;
            self.focus_control.activate(focused == Some(true));
            self.attention.focus_changed();
        }
    }

    fn observe_focus_geometry(&mut self, geometry: Geometry) {
        self.observe_action_menu_geometry(geometry);
        if self
            .state
            .as_ref()
            .is_some_and(|state| state.latest_geometry() != geometry)
        {
            self.invalidate_close_display();
            self.invalidate_rename_display();
            self.invalidate_setup_display();
            {
                self.after_worktree_draw(None);
            }
        }
        if self.retirement_failure.is_some() {
            return;
        }
        if let Some(state) = self.state.as_mut() {
            state.observe_geometry(geometry);
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        if let Err(closed) = mailbox.observe_geometry(geometry) {
            self.retire(closed.failure());
        }
    }

    pub fn expedite_agent_reads(&mut self) {
        self.attention.expedite();
        self.reports.expedite();
    }

    /// Publishes effective Client colors for the terminals it controls.
    pub fn observe_host_colors(&mut self, colors: Option<crate::client_view::TerminalQueryColors>) {
        if self.retirement_failure.is_some() {
            return;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        if let Err(closed) = mailbox.observe_host_colors(colors) {
            self.retire(closed.failure());
        }
    }

    pub fn observe_geometry(&mut self, geometry: Geometry) {
        self.observe_focus_geometry(geometry);
        // A whole-session observation on a single-leaf tab is exactly that
        // leaf's geometry — route it through the pane path so the focus
        // viewer's resize is emitted; multi-leaf tabs own per-leaf geometry
        // through `observe_panes`.
        let single_leaf = self.state.as_ref().and_then(|state| {
            let active = state.active()?;
            state
                .cache()
                .tabs()
                .get(active.index())
                .filter(|tab| tab.panel_count() == 1)?;
            Some((state.focus_panel_id()?.clone(), active.panel_index()))
        });
        if let Some((panel_id, panel_index)) = single_leaf {
            self.observe_panes(&[(panel_id, panel_index, geometry)]);
        }
    }

    /// The leaf-geometry report the shell paints with: each `(panel_id,
    /// panel_index, content geometry)` entry syncs one pane's record. The
    /// report installs/departs records, resizes visible controlling panes when a leaf
    /// moved, and schedules the reconcile snapshot that converges viewers.
    pub fn observe_panes(&mut self, observed: &[(WorkbenchPanelId, usize, Geometry)]) {
        if self.retirement_failure.is_some() {
            return;
        }
        let focus_geometry = self.state.as_ref().and_then(|state| {
            let focus = state.focus_panel_id()?;
            observed
                .iter()
                .find(|(panel, _, _)| panel == focus)
                .map(|(_, _, geometry)| *geometry)
        });
        if let Some(geometry) = focus_geometry {
            self.observe_focus_geometry(geometry);
            if self.retirement_failure.is_some() {
                return;
            }
        }
        // An armed membership-recovery attempt owns the mailbox: pane records
        // are epoch-owned canonical facts, so the observation's record sync,
        // Resize admission, and reconcile enqueue all stay outside the window.
        // The recovery mailbox carries the Refresh alone and the install-time
        // origin check still sees the untouched canonical pane set.
        if self.retired_membership_attempt_active() {
            return;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        let sampled_at = self.clock.now();
        let resizes = {
            let Some(state) = self.state.as_mut() else {
                return;
            };
            // A non-Client close carrier — status-only recovery, or the
            // pending membership handoff before its atomic install — owns the
            // window the same way: the carrier mailbox holds no canonical pane
            // set, so the observation's record sync would mint pane facts the
            // Retired-phase shape forbids, and Resize admission has no
            // attached record to carry it. Legitimate close scheduling is
            // unaffected; the predicate releases with the carrier's own
            // settlement commit.
            if state.close_status_only() {
                return;
            }
            state.sync_pane_set(observed, sampled_at);
            // First-Starting records the observation but admits no ordinary
            // Resize: the focus leaf's setup pipeline owns its geometry
            // convergence, and the ordinary queue must stay empty for the
            // startup allocator. Post-Ready observations admit the latest
            // recorded geometry normally.
            if state.phase_kind() == ClientPhaseKind::Starting {
                Vec::new()
            } else {
                state.admit_observed_geometries(observed)
            }
        };
        for (key, geometry) in resizes {
            let Some(state) = self.state.as_mut() else {
                return;
            };
            if state.close_suppresses_attachment(key.pane().anchor()) {
                continue;
            }
            match mailbox.try_enqueue(QueuedCommand::Resize(Tagged::new(key.clone(), geometry))) {
                Ok(_serial) => {
                    if !state.record_admitted_geometry(&key, geometry) {
                        self.retire(CarrierFailure::Protocol);
                        return;
                    }
                    // The host applies the emitted geometry to this
                    // incarnation: a non-Live core's window can never paint
                    // under it again, so its geometry tracks the request.
                    if let Some(viewport) = self
                        .projections
                        .iter_mut()
                        .find(|projection| projection.key == key)
                        .and_then(|projection| projection.viewport.as_mut())
                    {
                        let effect =
                            viewport.resize(geometry.columns(), geometry.rows(), sampled_at);
                        self.settle_viewport_effect(&mailbox, &key, effect);
                        if self.retirement_failure.is_some() {
                            return;
                        }
                    }
                }
                Err(AdmissionError::Full | AdmissionError::Busy) => {}
                Err(AdmissionError::Closed(closed)) => {
                    self.retire(closed.failure());
                    return;
                }
                Err(
                    AdmissionError::BootstrapPending
                    | AdmissionError::StaleAttachment
                    | AdmissionError::AttachmentGenerationExhausted
                    | AdmissionError::RefreshGenerationExhausted
                    | AdmissionError::Build(_),
                ) => {
                    self.retire(CarrierFailure::Protocol);
                    return;
                }
            }
        }
        self.schedule_pane_reconcile(&mailbox);
    }

    /// Enqueues the reconcile snapshot the state computed when its desired
    /// pane set diverged from live attachments. Dedup is the mailbox's.
    /// The first Starting phase defers this ordinary convergence work: the
    /// divergence `sync_pane_set` recorded (and its minted episode budget)
    /// stays visible through `reconcile_pending` while the queue the startup
    /// allocator requires empty carries nothing. Ready's first schedule
    /// delivers the same `PaneRef` targets under that original deadline. An
    /// armed membership-recovery attempt suppresses the enqueue from every
    /// caller: its mailbox carries the recovery Refresh alone. A non-Client
    /// close carrier suppresses it the same way until the carrier's own
    /// settlement commits: the status mailbox's desired anchor is not the
    /// session's retained anchor, so an ordinary admission would mint work it
    /// must reject as stale.
    fn schedule_pane_reconcile(&mut self, mailbox: &Arc<CommandMailbox>) {
        if self.retired_membership_attempt_active() {
            return;
        }
        let now = self.clock.now();
        let Some(state) = self.state.as_mut() else {
            return;
        };
        if state.phase_kind() == ClientPhaseKind::Starting || state.close_status_only() {
            return;
        }
        if let Err(failure) = state.retry_refused_panes(now) {
            self.retire(failure);
            return;
        }
        let Some((anchor, targets, deadlines)) = state.reconcile_targets(now) else {
            return;
        };
        match mailbox.try_enqueue_reconcile(anchor, targets, deadlines) {
            Ok(_) | Err(AdmissionError::Full | AdmissionError::Busy) => {}
            Err(AdmissionError::Closed(closed)) => self.retire(closed.failure()),
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::StaleAttachment
                | AdmissionError::AttachmentGenerationExhausted
                | AdmissionError::RefreshGenerationExhausted
                | AdmissionError::Build(_),
            ) => self.retire(CarrierFailure::Protocol),
        }
    }

    /// Whether an armed retired-membership recovery attempt currently owns the
    /// mailbox: ordinary scheduled admissions stay suppressed until the
    /// candidate installs or the attempt settles.
    fn retired_membership_attempt_active(&self) -> bool {
        self.retired_peer_attempt.is_some()
    }

    /// Whether the machine the focused terminal runs on, its own or else its Workspace's, serves
    /// none of the Session's terminals now.
    fn shown_machine_unreachable(&self) -> bool {
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        let (Some(presentation), Some(context)) = (
            state
                .focus_panel_id()
                .and_then(|panel| state.shown_presentation_id(panel)),
            state.cache().terminal_context_id(),
        ) else {
            return false;
        };
        crate::machine_marks::Placements::of(state.cache().canonical_snapshot(), context)
            .terminal(presentation)
            .and_then(|(machine, _)| machine.machine())
            .is_some_and(|machine| {
                self.terminal_machines
                    .iter()
                    .any(|named| &named.machine == machine)
            })
    }

    /// Whether a machine stopped the terminal of the focused Panel for good.
    pub(super) fn focused_machine_stopped(&self) -> bool {
        self.state.as_ref().is_some_and(|state| {
            state
                .focus_panel_id()
                .and_then(|panel| state.shown_presentation_id(panel))
                .is_some_and(|presentation| {
                    self.terminal_stops
                        .iter()
                        .any(|stop| &stop.presentation_id == presentation)
                })
        })
    }

    pub fn forward(&mut self, input: &[u8]) -> bool {
        // A held restore has no terminal; its focused placeholder owns its own keys.
        if let Some(consumed) = self.held_restore_key(input) {
            return consumed;
        }
        if self.focus_input_dropped() || self.typing_stopped() {
            return true;
        }
        if !input.is_empty() {
            self.note_typed();
        }
        if let Some(admitted) = self.hold_focus_input(input) {
            return admitted;
        }
        let Some(desired) = self.focus_input_target(!input.is_empty()) else {
            return false;
        };
        let Ok(input) = ControlInput::new(input.to_vec()) else {
            return false;
        };
        self.enqueue_focus_input(desired, |key| QueuedCommand::Input(Tagged::new(key, input)))
    }

    /// Sends one paste to the focused terminal as one paste, which its terminal writes in the mode
    /// its program asked for, under the admission typed input meets. A paste is never a held
    /// placeholder's key, and while focus is still taking control of the terminal it is refused
    /// rather than held behind the typed bytes held there.
    pub fn paste(&mut self, text: &str) -> bool {
        if self.focus_input_dropped() || self.typing_stopped() {
            return true;
        }
        self.note_typed();
        if self.hold_focus_input(&[]).is_some() {
            return false;
        }
        let Some(desired) = self.focus_input_target(true) else {
            return false;
        };
        let Ok(content) = PasteContent::new(text.as_bytes().to_vec()) else {
            return false;
        };
        self.enqueue_focus_input(desired, |key| {
            QueuedCommand::Paste(Tagged::new(key, content))
        })
    }

    /// While the Server replaces its Worker, whether or not its attempts fail, or while the focused
    /// terminal's machine serves none of its terminals, or once a machine stopped the focused
    /// terminal for good, what is typed or pasted is dropped, never held or sent; the status already
    /// says why, so no refusal notice follows.
    fn focus_input_dropped(&self) -> bool {
        self.terminal_runtime_state != TerminalRuntimeState::Serving
            || self.shown_machine_unreachable()
            || self.focused_machine_stopped()
    }

    /// The focus pane that input may reach now: a controlled, settled pane whose Tab no close
    /// suppresses. `dismisses_notices` takes away the notices about actions of unknown outcome.
    fn focus_input_target(&mut self, dismisses_notices: bool) -> Option<PaneRef> {
        if self.retirement_failure.is_some() || self.navigation_pending() {
            return None;
        }
        if dismisses_notices && let Some(state) = self.state.as_mut() {
            state.dismiss_unknown_outcome_notices();
        }
        self.settled_focus_input_target()
    }

    /// [`Self::focus_input_target`] without taking any notice away.
    fn settled_focus_input_target(&self) -> Option<PaneRef> {
        if self.retirement_failure.is_some() || self.navigation_pending() {
            return None;
        }
        let state = self.state.as_ref()?;
        if self.workspace_creation_replaces_content() || !state.takeover_input_ready() {
            return None;
        }
        if !matches!(state.ready()?.mode(), ControllerMode::Controlling(_)) {
            return None;
        }
        let desired = state.focus_pane_ref()?;
        if state.close_suppresses_attachment(desired.pane().anchor()) {
            return None;
        }
        Some(desired)
    }

    /// Queues one input command for `desired` behind any history recovery it needs first.
    fn enqueue_focus_input(
        &mut self,
        desired: PaneRef,
        command: impl FnOnce(PaneRef) -> QueuedCommand,
    ) -> bool {
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return false;
        };
        // A non-Live focus pane never receives raw bytes: Entering/Viewing
        // stage `Recover` first and the byte follows only once that step is
        // admitted onto the wire queue; Recovering already holds its
        // admission and forwards immediately. A byte that cannot get behind
        // an admitted Recover is dropped — never replayed, never forwarded
        // while the pane still scrolls.
        let recovering = self
            .projections
            .iter()
            .find(|projection| projection.key == desired)
            .and_then(|projection| projection.viewport.as_ref())
            .is_some_and(TerminalViewport::recovering);
        if !recovering
            && let Some(viewport) = self
                .projections
                .iter_mut()
                .find(|projection| projection.key == desired && projection.tail.is_none())
                .and_then(|projection| projection.viewport.as_mut())
        {
            viewport.typed();
            self.admit_viewport_steps(&mailbox, &desired);
            let admitted = self
                .projections
                .iter()
                .find(|projection| projection.key == desired)
                .and_then(|projection| projection.viewport.as_ref())
                .is_some_and(TerminalViewport::recovering);
            if !admitted {
                return false;
            }
        }
        match mailbox.try_enqueue(command(desired.clone())) {
            Ok(_serial) => {
                self.next_empty_poll = None;
                // Typing before a saved position restores chooses Live, as it does in history.
                if !self.history_positions.examined(&desired) {
                    self.history_positions.mark_examined(desired);
                }
                true
            }
            Err(AdmissionError::Full) => false,
            Err(AdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                false
            }
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::Busy
                | AdmissionError::StaleAttachment
                | AdmissionError::AttachmentGenerationExhausted
                | AdmissionError::RefreshGenerationExhausted
                | AdmissionError::Build(_),
            ) => {
                self.retire(CarrierFailure::Protocol);
                false
            }
        }
    }

    /// Enters retained-history mode on the exact focus incarnation: the
    /// `Enter` step must be admitted before the deterministic core installs
    /// — a refused enqueue leaves the pane Live, and no input is ever
    /// replayed on its behalf.
    fn enter_history(&mut self) -> ClientActionDisposition {
        self.enter_history_rows(None)
    }

    /// Keyboard entry uses a page; pointer entry supplies its line count.
    /// Both share the same admission, incarnation and demand ownership.
    fn enter_history_rows(&mut self, rows_before: Option<u32>) -> ClientActionDisposition {
        let Some(key) = self.state.as_ref().and_then(|state| state.focus_pane_ref()) else {
            return ClientActionDisposition::KeepNavigator;
        };
        self.enter_pane_history_rows(&key, rows_before)
    }

    /// Enter the exact readable pane without changing keyboard focus or control.
    fn enter_pane_history_rows(
        &mut self,
        key: &PaneRef,
        rows_before: Option<u32>,
    ) -> ClientActionDisposition {
        if self.workspace_creation_replaces_content() {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return ClientActionDisposition::KeepNavigator;
        };
        let Some(state) = self.state.as_ref() else {
            return ClientActionDisposition::KeepNavigator;
        };
        if state.ready().is_none() {
            return ClientActionDisposition::KeepNavigator;
        }
        if !state.pane_projected(key) {
            return ClientActionDisposition::KeepNavigator;
        }
        if state.close_suppresses_attachment(key.pane().anchor()) {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(index) = self.projections.iter().position(|p| &p.key == key) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if self.viewport_admission_blocked(key) {
            return ClientActionDisposition::KeepNavigator;
        }
        if self.projections[index].viewport.is_some() {
            if self.projections[index].tail.take().is_some() {
                let rows = rows_before.unwrap_or_else(|| {
                    u32::from(
                        self.projections[index]
                            .viewport
                            .as_ref()
                            .expect("existing viewport")
                            .geometry()
                            .1,
                    )
                });
                let effect = self.projections[index]
                    .viewport
                    .as_mut()
                    .expect("existing viewport")
                    .nav(ViewportNav::Lines(i64::from(rows)));
                self.settle_viewport_effect(&mailbox, key, effect);
            }
            return ClientActionDisposition::KeepNavigator;
        }
        // Readable retained rows or a cropped current screen need a live-tail
        // anchor. An alternate screen or a missing/empty frame has no ordinary
        // history contract. Refusal reports an honest notice and emits no Enter.
        let Some(frame) = self.projections[index].value.frame() else {
            return self.history_unavailable(&mailbox);
        };
        let clipped = self
            .view()
            .pane_live_view(key.pane().panel())
            .is_some_and(|view| view.clipped);
        if (frame.scrollback_rows == 0 && !clipped)
            || frame.alternate_screen
            || frame.rows.is_empty()
        {
            return self.history_unavailable(&mailbox);
        }
        let (columns, row_count) = (frame.geometry.columns, frame.geometry.rows);
        let first_read_sequence = self.projections[index].read_watermark.saturating_add(1);
        match mailbox.try_enqueue(QueuedCommand::Viewport(Tagged::new(
            key.clone(),
            ViewportStep::Enter,
        ))) {
            Ok(_) => {
                self.projections[index].viewport = Some(TerminalViewport::entering(
                    *self.projections[index].value.attachment(),
                    *self.projections[index].value.epoch(),
                    columns,
                    row_count,
                    rows_before.unwrap_or_else(|| u32::from(row_count)),
                    first_read_sequence,
                    self.clock.now(),
                ));
            }
            Err(AdmissionError::Full | AdmissionError::Busy) => {}
            Err(AdmissionError::Closed(closed)) => self.retire(closed.failure()),
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::StaleAttachment
                | AdmissionError::AttachmentGenerationExhausted
                | AdmissionError::RefreshGenerationExhausted
                | AdmissionError::Build(_),
            ) => self.retire(CarrierFailure::Protocol),
        }
        ClientActionDisposition::KeepNavigator
    }

    /// The Enter request cannot honestly proceed: publish
    /// `HistoryUnavailable` and send nothing on the wire.
    fn history_unavailable(&mut self, mailbox: &Arc<CommandMailbox>) -> ClientActionDisposition {
        if let Some(state) = self.state.as_mut() {
            mailbox.apply_local_for(state, |state| {
                state.set_notice(WorkbenchClientNotice::HistoryUnavailable);
            });
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Whether the focus pane's non-Live core consumes this key locally.
    /// The five history keys scroll or exit, and copy mode's forward-search
    /// key opens that search over the history being read; every other key
    /// reports `false` so the ordinary byte path forwards (and exits history
    /// first). Live panes, and a core already returning to live, report
    /// `false` for the search key — their passthrough is untouched.
    pub(super) fn history_key(&mut self, event: &crate::client_view::KeyEvent) -> bool {
        if self.workspace_creation_replaces_content() {
            return false;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return false;
        };
        let Some(key) = self.state.as_ref().and_then(|state| state.focus_pane_ref()) else {
            return false;
        };
        let Some(index) = self.projections.iter().position(|p| p.key == key) else {
            return false;
        };
        if self.projections[index].tail.is_some() {
            return false;
        }
        let Some(viewport) = self.projections[index].viewport.as_mut() else {
            return false;
        };
        if crate::client_view::copy_mode_key(*event)
            == Some(crate::client_view::CopyModeKey::Search(
                crate::terminal_copy::CopySearchDirection::Forward,
            ))
        {
            if viewport.recovery_pending() {
                return false;
            }
            self.search_history();
            return true;
        }
        let (_, row_count) = viewport.geometry();
        let nav = match event.normalized() {
            (crate::client_view::KeyCode::PageUp, mods)
                if mods == crate::client_view::Modifiers::NONE =>
            {
                ViewportNav::Lines(i64::from(row_count))
            }
            (crate::client_view::KeyCode::PageDown, mods)
                if mods == crate::client_view::Modifiers::NONE =>
            {
                ViewportNav::Lines(-i64::from(row_count))
            }
            (crate::client_view::KeyCode::Home, mods)
                if mods == crate::client_view::Modifiers::NONE =>
            {
                ViewportNav::Oldest
            }
            (crate::client_view::KeyCode::End, mods) | (crate::client_view::KeyCode::Esc, mods)
                if mods == crate::client_view::Modifiers::NONE =>
            {
                ViewportNav::Exit
            }
            _ => return false,
        };
        let effect = viewport.nav(nav);
        self.settle_viewport_effect(&mailbox, &key, effect);
        true
    }

    /// A wheel notch enters eligible Live history or scrolls its existing
    /// core by three rows. Recheck the readable incarnation at this mutation boundary;
    /// the pointer layer owns content hit testing and Shift exclusion.
    pub(super) fn history_wheel(&mut self, key: &PaneRef, up: bool) -> bool {
        if self.workspace_creation_replaces_content() {
            return false;
        }
        if self.retirement_failure.is_some()
            || self.state.as_ref().is_none_or(|state| {
                state.ready().is_none()
                    || !state.pane_projected(key)
                    || state.close_suppresses_attachment(key.pane().anchor())
            })
            || self.viewport_admission_blocked(key)
        {
            return false;
        }
        if self.copy_mode.active() {
            return false;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return false;
        };
        let Some(index) = self.projections.iter().position(|p| &p.key == key) else {
            return false;
        };
        if self.projections[index].viewport.is_none() {
            let eligible = up
                && self.projections[index].value.frame().is_some_and(|frame| {
                    !frame.alternate_screen
                        && frame.interaction.mouse_tracking()
                            == orchbee_terminal_protocol::MouseTracking::None
                        && (frame.scrollback_rows > 0
                            || self
                                .view()
                                .pane_live_view(key.pane().panel())
                                .is_some_and(|view| view.clipped))
                        && !frame.rows.is_empty()
                });
            if !eligible {
                return false;
            }
            self.enter_pane_history_rows(key, Some(3));
            return self
                .projections
                .iter()
                .any(|projection| &projection.key == key && projection.viewport.is_some());
        }
        let Some(viewport) = self.projections[index].viewport.as_mut() else {
            return false;
        };
        let effect = viewport.nav(ViewportNav::Lines(if up { 3 } else { -3 }));
        self.projections[index].tail = None;
        self.settle_viewport_effect(&mailbox, key, effect);
        true
    }

    /// Whether the exact focus incarnation currently carries a non-Live
    /// core — the pointer probe's fast fact for wheel ownership.
    fn focus_viewport_non_live(&self) -> bool {
        self.state
            .as_ref()
            .and_then(|state| state.focus_pane_ref())
            .is_some_and(|key| {
                self.projections.iter().any(|projection| {
                    projection.key == key
                        && projection.viewport.is_some()
                        && projection.tail.is_none()
                })
            })
    }

    /// Admits the viewport's next staged step onto the wire queue, in FIFO
    /// order. Busy/Full keeps the step staged for a later tick; a stale
    /// admission means the incarnation left the canonical set and its core
    /// is about to be disposed with the projection anyway, so the step
    /// simply stays pending.
    fn admit_viewport_steps(&mut self, mailbox: &Arc<CommandMailbox>, key: &PaneRef) {
        loop {
            if self.viewport_admission_blocked(key) {
                return;
            }
            let Some(projection) = self.projections.iter_mut().find(|p| &p.key == key) else {
                return;
            };
            let Some(viewport) = projection.viewport.as_mut() else {
                return;
            };
            let Some(step) = viewport.peek_command() else {
                return;
            };
            if let ViewportStep::Read {
                request_sequence, ..
            } = step
            {
                // The watermark advances when the owner observes the staged
                // read — admitted or not — so a sequence the core minted is
                // never reissued to this attachment's host watermark.
                projection.read_watermark = projection.read_watermark.max(request_sequence.get());
            }
            match mailbox.try_enqueue(QueuedCommand::Viewport(Tagged::new(key.clone(), step))) {
                Ok(_) => viewport.command_admitted(),
                Err(
                    AdmissionError::Full | AdmissionError::Busy | AdmissionError::StaleAttachment,
                ) => {
                    return;
                }
                Err(AdmissionError::Closed(closed)) => {
                    self.retire(closed.failure());
                    return;
                }
                Err(
                    AdmissionError::BootstrapPending
                    | AdmissionError::AttachmentGenerationExhausted
                    | AdmissionError::RefreshGenerationExhausted
                    | AdmissionError::Build(_),
                ) => {
                    self.retire(CarrierFailure::Protocol);
                    return;
                }
            }
        }
    }

    /// Applies one core-produced effect: a protocol fault retires the
    /// carrier, a notice surfaces through the session lane, `live` retires
    /// the core back to Live, and every surviving transition tries to admit
    /// its staged steps.
    fn settle_viewport_effect(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        key: &PaneRef,
        effect: ViewportEffect,
    ) {
        if effect.protocol_error {
            self.retire(CarrierFailure::Protocol);
            return;
        }
        if let Some(notice) = effect.notice.and_then(client_notice)
            && let Some(state) = self.state.as_mut()
        {
            mailbox.apply_local_for(state, |state| state.set_notice(notice));
        }
        if effect.live {
            if let Some(projection) = self.projections.iter_mut().find(|p| &p.key == key) {
                projection.viewport = None;
                projection.tail = None;
            }
            return;
        }
        self.admit_viewport_steps(mailbox, key);
    }

    /// One fire-and-forget worker outcome applies to the exact incarnation
    /// it names. The core re-validates request sequences and staleness
    /// itself; a pane whose core already retired drops the outcome
    /// entirely.
    fn apply_viewport_outcome(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        key: PaneRef,
        outcome: ViewportOutcome,
    ) -> bool {
        let now = self.clock.now();
        let Some(index) = self.projections.iter().position(|p| p.key == key) else {
            return false;
        };
        if self.projections[index].viewport.is_none() {
            return false;
        }
        let automatic_tail = self.projections[index].tail.is_some();
        let effect = {
            let viewport = self.projections[index]
                .viewport
                .as_mut()
                .expect("viewport presence checked above");
            match outcome {
                ViewportOutcome::Enter { applied } => viewport.enter_outcome(applied),
                ViewportOutcome::Window {
                    request_sequence,
                    window,
                } => {
                    if window.route.sequence != request_sequence {
                        self.retire(CarrierFailure::Protocol);
                        return true;
                    }
                    viewport.window(*window, now)
                }
                ViewportOutcome::ReadRejected {
                    request_sequence,
                    rejection,
                } => viewport.read_outcome(request_sequence, rejection, now),
                ViewportOutcome::Ack {
                    request_sequence,
                    accepted,
                } => viewport.ack_outcome(request_sequence, accepted),
                ViewportOutcome::Recovered => {
                    viewport.recovered();
                    if automatic_tail {
                        // Frames kept coming under it, so the one in hand is the current one, and a
                        // quiet terminal draws no other.
                        viewport.frame_applied()
                    } else {
                        ViewportEffect::default()
                    }
                }
            }
        };
        self.settle_viewport_effect(mailbox, &key, effect);
        if let Some(projection) = self.projections.iter_mut().find(|p| p.key == key) {
            projection.retain_tail_rows();
        }
        true
    }

    /// Advances every live core's deadline episode and drains its staged
    /// steps — the per-tick driver that turns expired waits into recovery
    /// and idle intents into wire commands.
    fn tick_viewports(&mut self, mailbox: &Arc<CommandMailbox>) -> bool {
        let now = self.clock.now();
        let mut changed = false;
        for index in 0..self.projections.len() {
            if self.retirement_failure.is_some() {
                break;
            }
            let key = self.projections[index].key.clone();
            let Some(viewport) = self.projections[index].viewport.as_mut() else {
                continue;
            };
            let effect = viewport.tick(now);
            if effect != ViewportEffect::default() {
                changed = true;
                self.settle_viewport_effect(mailbox, &key, effect);
            } else {
                self.admit_viewport_steps(mailbox, &key);
            }
        }
        changed
    }

    /// The pointer-resolution facts the dispatcher probes per event:
    /// capture state, exact focus/desired pane identities, per-leaf
    /// incarnation facts, stable identities for hit-region resolution,
    /// and the focus pane's interaction contract. Everything is read
    /// fresh so pointer events never resolve against a snapshot taken at
    /// paint time.
    pub fn pointer_probe(&mut self) -> crate::workbench_client::input::PointerProbe {
        use crate::workbench_client::input::{
            PointerFrameFacts, PointerPane, PointerProbe, PointerTab,
        };
        // Draft probes take `&mut self`, so they run before the shared
        // view borrow.
        let input_captured = self.rename_input_context().is_some()
            || self.setup_input_context().is_some()
            || self.panel_close_confirmation_armed();
        let view = self.view();
        let mut probe = PointerProbe {
            input_captured: input_captured
                || (self.worktree_input_context().is_some() || self.action_menu_active())
                || view.close_confirmation().is_some()
                || view.workspace_close_confirmation().is_some(),
            ..PointerProbe::default()
        };
        if self.workspace_creation_replaces_content() {
            return probe;
        }
        let Some(state) = self.state.as_ref() else {
            return probe;
        };
        // `input_ready` mirrors `forward`'s own admission gate — Ready
        // phase, Controlling mode, an exact focus incarnation, and no
        // close suppression on its anchor. All are live state reads;
        // nothing is guessed from the pointer's own records.
        let focus_available = state
            .focus_pane_ref()
            .is_some_and(|focus| !state.close_suppresses_attachment(focus.pane().anchor()));
        probe.selection_ready =
            self.retirement_failure.is_none() && state.ready().is_some() && focus_available;
        probe.input_ready = self.retirement_failure.is_none()
            && state.takeover_input_ready()
            && state
                .ready()
                .is_some_and(|ready| matches!(ready.mode(), ControllerMode::Controlling(_)))
            && focus_available;
        probe.focus = state.focus_pane_ref();
        probe.desired = state.desired().cloned();
        probe.viewport_non_live = self.focus_viewport_non_live();
        probe.control_claim = self.focus_claim_settling();
        probe.panes = state
            .pane_facts()
            .map(|(record, attached, mode)| PointerPane {
                frame_available: view.pane_projection_status(record.pane().panel())
                    == ClientProjectionStatus::FrameAvailable,
                stopped: state.pane_machine_stopped(&record),
                record,
                attached,
                controlling: mode.map(|mode| matches!(mode, ControllerMode::Controlling(_))),
            })
            .collect();
        if let Some(tab) = state.active().and_then(|active| view.tab(active.index())) {
            probe.unbound = (0..tab.panel_count())
                .filter_map(|index| tab.panel(index))
                .filter_map(|panel| view.unbound_pane(panel))
                .collect();
        }
        probe.tabs = (0..view.tab_count())
            .filter_map(|index| view.tab(index))
            .map(|tab| PointerTab {
                id: tab.tab_id().clone(),
                position: tab.position(),
            })
            .collect();

        probe.frame = view
            .projection()
            .and_then(|projection| projection.frame())
            .map(|frame| PointerFrameFacts {
                tracking: frame.interaction.mouse_tracking(),
                format: frame.interaction.mouse_format(),
                cell_pixel: (
                    frame.geometry.cell_pixel_width,
                    frame.geometry.cell_pixel_height,
                ),
                alternate_screen: frame.alternate_screen,
                alternate_scroll: frame.interaction.alternate_scroll(),
                application_cursor: frame.interaction.application_cursor_keys(),
            });
        probe
    }

    fn admit_capability(&mut self, capability: crate::tui_capabilities::Capability) -> bool {
        if self.capabilities.supports(capability) {
            return true;
        }
        self.command_notice.set(
            self.clock
                .now()
                .checked_add(std::time::Duration::from_secs(5))
                .map(|until| (WorkbenchClientNotice::Unsupported(capability), until)),
        );
        false
    }

    pub fn admit_client_action(&mut self, action: &ClientAction) -> bool {
        crate::tui_capabilities::for_action(action)
            .is_none_or(|capability| self.admit_capability(capability))
    }

    pub fn apply_client_action(
        &mut self,
        command: impl Into<super::InputAction>,
    ) -> ClientActionDisposition {
        let (action, captured) = command.into().into_parts();
        // The prefix's own way out closes one thing on the status line: a notice, else the offer of
        // what a closed Workspace left, else the line about a usage limit beneath them.
        let closes_line = action == ClientAction::DismissPrefix && self.view().notice().is_none();
        if !self.admit_client_action(&action) {
            return ClientActionDisposition::KeepNavigator;
        }
        self.release_typing();
        self.forget_moved();
        self.remember_history_positions();
        if let Some(state) = self.state.as_mut() {
            // New intent wins even when its admission is refused.
            state.cancel_project_quick_entry();
        }
        self.cancel_action_menu();
        if self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        if let Some(state) = self.state.as_mut() {
            state.dismiss_close_set_summary();
            state.clear_settled_setup_status();
            state.dismiss_read_notice();
            state.dismiss_unknown_outcome_notices();
        }
        // The picker and every other surface are mutually exclusive: any
        // action that is not the picker's own key closes it first —
        // navigator, sidebar, modals, and pane operations all take
        // the overlay slot back.
        if action != ClientAction::StartAgent {
            self.board.close();
        }
        if matches!(
            action,
            ClientAction::RequestWorkspaceRename
                | ClientAction::RequestWorkspaceClose
                | ClientAction::RequestProjectRename
        ) && let Some(state) = self.state.as_mut()
            && matches!(
                state.cache().location(),
                super::ClientContextLocation::NoWorkspace
            )
        {
            state.set_notice(WorkbenchClientNotice::NoWorkspace);
            return ClientActionDisposition::KeepNavigator;
        }
        if let Some(captured) = captured {
            return self.apply_captured_action(captured);
        }
        match action {
            ClientAction::RequestProjectQuickWorkspace
            | ClientAction::RequestSidebarWorkspaceDelete
            | ClientAction::RequestTargetedProjectRename
            | ClientAction::RequestWorkspaceOrganization => ClientActionDisposition::KeepNavigator,
            ClientAction::OpenActionMenu | ClientAction::OpenSearch => {
                ClientActionDisposition::KeepNavigator
            }
            ClientAction::OpenSettings => self.request_settings(),
            ClientAction::OpenHintPage(hint) => self.open_hint_page(hint),
            ClientAction::QuotaResume(choice) => {
                self.choose_quota_resume(choice);
                ClientActionDisposition::KeepNavigator
            }
            ClientAction::LeftWorktrees(answer) => self.answer_left_worktrees(answer),
            ClientAction::OpenMachines => self.request_machine_settings(),
            // The input dispatcher opens the machine picker, which it owns.
            ClientAction::BrowseMachines
            | ClientAction::ConfiguredCommand(_)
            | ClientAction::PreviousAgent
            | ClientAction::NextAgent
            | ClientAction::FocusAgent(_)
            | ClientAction::OpenNotificationTarget
            | ClientAction::AgentConfirmations
            | ClientAction::Update => ClientActionDisposition::KeepNavigator,
            ClientAction::RequestWorktreeCreate => self.request_worktree(None, None),
            ClientAction::RequestWorktreeOpen => self.request_branches(),
            ClientAction::RequestQuickWorkspace | ClientAction::RequestWorkspaceCreate => {
                if self.request_quick_workspace() {
                    ClientActionDisposition::LayoutChanged
                } else {
                    ClientActionDisposition::KeepNavigator
                }
            }
            ClientAction::RequestWorkspaceAtDirectory => {
                if self.request_quick_workspace_with_review(None, true) {
                    ClientActionDisposition::LayoutChanged
                } else {
                    ClientActionDisposition::KeepNavigator
                }
            }
            ClientAction::RequestFirstWorkspace(project) => {
                if self.request_first_workspace(&project) {
                    ClientActionDisposition::LayoutChanged
                } else {
                    ClientActionDisposition::KeepNavigator
                }
            }

            ClientAction::RequestProjectCloseAll(project) => {
                let project =
                    project.or_else(|| self.state.as_ref()?.cache().project_id().cloned());
                project
                    .as_ref()
                    .map_or(ClientActionDisposition::KeepNavigator, |project| {
                        self.request_project_close_all(project)
                    })
            }
            ClientAction::RequestWorkspaceRename
            | ClientAction::RequestProjectRename
            | ClientAction::RequestProjectCreate => {
                use crate::workbench_state::workspace_setup::SetupIntent;
                let intent = match action {
                    ClientAction::RequestProjectCreate => SetupIntent::NewProject,
                    ClientAction::RequestWorkspaceRename => {
                        SetupIntent::RenameLocation(LocationLabelTarget::Workspace)
                    }
                    _ => SetupIntent::RenameLocation(LocationLabelTarget::Project),
                };
                self.request_setup_draft(intent);
                ClientActionDisposition::KeepNavigator
            }
            ClientAction::TabMenu { action, tab_id } => {
                self.apply_tab_menu(action, tab_id.as_ref())
            }
            ClientAction::ToggleTabGroup(group) => self.toggle_tab_group(&group),
            ClientAction::RequestRenameTab => {
                if self.request_rename_draft().is_some() {
                    ClientActionDisposition::DismissNavigator
                } else {
                    ClientActionDisposition::KeepNavigator
                }
            }
            ClientAction::RequestRenamePanel => {
                if self.request_panel_rename_draft().is_some() {
                    ClientActionDisposition::DismissNavigator
                } else {
                    ClientActionDisposition::KeepNavigator
                }
            }
            ClientAction::ClearTerminal => self.request_terminal_clear(),
            ClientAction::FocusLastPanel => self.request_last_panel(),
            ClientAction::RequestCloseTab => self.request_close_confirmation(),
            ClientAction::RequestWorkspaceClose => self.request_workspace_close(),
            ClientAction::RequestWorkspaceCloseAt(workspace) => {
                self.request_workspace_close_at(&workspace)
            }

            ClientAction::RequestControlTakeover => self.request_takeover(),
            ClientAction::ResizePane { .. } => ClientActionDisposition::KeepNavigator,
            ClientAction::ConfirmClose => self.confirm_close(),
            ClientAction::CancelClose => self.cancel_close(),
            // Without a current Workspace the key starts one instead; the Shell enters it.
            ClientAction::CreateTab if self.view().no_current_workspace() => self.create_tab(),
            ClientAction::CreateTab => self.structure_action(StructureAction::CreateTab),
            ClientAction::MovePreviousTab => {
                self.request_tab_move(WorkbenchTabMoveDirection::Previous)
            }
            ClientAction::MoveNextTab => self.request_tab_move(WorkbenchTabMoveDirection::Next),
            ClientAction::SelectPreviousContext => self.select_context(false),
            ClientAction::SelectNextContext => self.select_context(true),
            ClientAction::SelectNextTab
            | ClientAction::SelectPreviousTab
            | ClientAction::SelectTab(_) => {
                self.structure_action(StructureAction::SelectTab(action))
            }
            ClientAction::EnterHistory => self.enter_history(),
            ClientAction::EnterCopyMode => self.enter_copy_mode(),
            ClientAction::FindInTerminal => self.find_in_terminal(),
            ClientAction::CopySelection => {
                self.copy_focused_selection();
                ClientActionDisposition::KeepNavigator
            }
            ClientAction::PreviousPresentation => self.cycle_presentation(false),
            ClientAction::NextPresentation => self.cycle_presentation(true),
            ClientAction::OpenContentMoves => self.open_content_moves(),
            ClientAction::NextArea => self.next_area(),
            ClientAction::ToggleAreaZoom => self.toggle_area_zoom(),
            ClientAction::MovePanelFocus(direction) => {
                self.structure_action(StructureAction::Focus(direction))
            }
            ClientAction::FocusPanel(panel) => {
                self.structure_action(StructureAction::FocusPanel(panel))
            }
            ClientAction::ToggleZoom => self.structure_action(StructureAction::Zoom),
            ClientAction::SplitPanel(direction) => {
                self.structure_action(StructureAction::Panel(PanelRequestKind::Split {
                    direction,
                }))
            }
            ClientAction::ClosePanel => self.request_panel_close_confirmation(),
            ClientAction::MovePanel(direction) => {
                self.structure_action(StructureAction::Panel(PanelRequestKind::Move { direction }))
            }
            ClientAction::OpenWorkbenchNavigator => self.open_navigator(),
            ClientAction::StartAgent => self.open_agent_picker(),
            ClientAction::FocusBusinessSidebar => ClientActionDisposition::KeepNavigator,
            ClientAction::OpenSessions => ClientActionDisposition::DismissNavigator,
            ClientAction::ToggleBusinessSidebar
            | ClientAction::ToggleSidebarRowEnd(_)
            | ClientAction::CloseWorkbenchNavigator
            | ClientAction::TogglePointerCapture
            | ClientAction::ForwardLiteralPrefix
            | ClientAction::UnknownPrefix
            | ClientAction::Exit => {
                self.clear_notice();
                ClientActionDisposition::KeepNavigator
            }
            ClientAction::DismissPrefix => {
                if closes_line && !self.left_worktrees.end() {
                    self.dismiss_quota_resume();
                }
                self.clear_notice();
                ClientActionDisposition::KeepNavigator
            }
        }
    }

    fn expire_status_notices(&mut self) -> bool {
        let Some(state) = self.state.as_mut() else {
            return false;
        };
        let now = self.clock.now();
        let notice = state.notice().filter(|notice| notice.transient());
        let setup = state
            .setup_status()
            .filter(|status| status_text::setup_status_transient(*status));
        let closed = state.closed_workspace_close_notice();
        // Once entry completes, a hidden Opened result is kept only so a new request may replace
        // it; when its success notice expires it becomes Idle, which every request also accepts.
        let opened = self.worktrees.settled_opened_result().then_some(());
        let notice_expired = self.notice_timer.expired(notice, now);
        let setup_expired = self.setup_notice_timer.expired(setup, now);
        let closed_expired = self.workspace_closed_timer.expired(closed, now);
        let opened_expired = self.worktree_opened_timer.expired(opened, now);
        if opened_expired {
            self.worktrees.launcher.forget_terminal();
        }
        if notice_expired {
            state.clear_notice();
        }
        if setup_expired {
            state.clear_settled_setup_status();
        }
        if closed_expired {
            state.retire_closed_workspace_close_notice();
        }
        notice_expired || setup_expired || closed_expired || opened_expired
    }

    fn clear_notice(&mut self) {
        self.worktrees.launcher.dismiss_told();
        let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
            return;
        };
        mailbox.apply_local_for(state, WorkbenchClientState::clear_notice);
    }

    fn create_tab(&mut self) -> ClientActionDisposition {
        self.create_tab_placed(None)
    }

    fn create_tab_placed(
        &mut self,
        placement: Option<orchbee_workbench_protocol::TabCreationPlacement>,
    ) -> ClientActionDisposition {
        let (launch, description) = self.default_create_launch(launch_profiles::NewTerminal::Tab);
        self.create_tab_launch(placement, launch, description, None)
    }

    /// A new Tab in the current Workspace whose default shell runs `provider` as its first
    /// command.
    pub(super) fn create_agent_tab(&mut self, provider: &'static str) -> ClientActionDisposition {
        let (launch, description) = self.default_create_launch(launch_profiles::NewTerminal::Tab);
        self.create_tab_launch(None, launch, description, Some(provider))
    }

    fn default_create_launch(
        &self,
        place: launch_profiles::NewTerminal<'_>,
    ) -> (
        Option<orchbee_workbench_protocol::LaunchSelection>,
        Option<crate::workbench_state::LaunchDescription>,
    ) {
        // Another machine starts its own System shell, which a launch that names no program starts.
        if self.starts_elsewhere(place) {
            return (None, None);
        }
        let profile = self
            .preferences
            .launch_profiles
            .profiles
            .iter()
            .find(|profile| profile.id == self.preferences.launch_profiles.default_profile_id);
        let Some(profile) = profile else {
            return (None, None);
        };
        let (executable, arguments) = match &profile.command {
            orchbee_workbench_protocol::UserLaunchCommand::CustomExecutable {
                executable,
                arguments,
            } => (executable.clone(), arguments.clone()),
            orchbee_workbench_protocol::UserLaunchCommand::SystemShell { .. } => {
                // Only the executing Worker can resolve its system shell and defaults.
                // An unpinned request must not claim this Client's cached profile.
                return (None, None);
            }
        };
        let Ok(launch) = orchbee_workbench_protocol::LaunchSelection::new(executable, arguments)
        else {
            // Saved defaults have a wider value budget than explicit launches.
            // Preserve Worker resolution without claiming unpinned launch facts.
            return (None, None);
        };
        let description = crate::workbench_state::LaunchDescription {
            profile: profile.into(),
            executable: Some(launch.executable().to_owned()),
        };
        (Some(launch), Some(description))
    }

    fn create_tab_launch(
        &mut self,
        placement: Option<orchbee_workbench_protocol::TabCreationPlacement>,
        launch: Option<orchbee_workbench_protocol::LaunchSelection>,
        description: Option<crate::workbench_state::LaunchDescription>,
        agent_start: Option<&'static str>,
    ) -> ClientActionDisposition {
        if self.view().no_current_workspace() {
            if placement.is_some() {
                if let Some(state) = self.state.as_mut() {
                    state.set_notice(WorkbenchClientNotice::NoWorkspace);
                }
                return ClientActionDisposition::KeepNavigator;
            }
            return if self.request_quick_workspace() {
                ClientActionDisposition::WorkspaceCreationStarted
            } else {
                ClientActionDisposition::KeepNavigator
            };
        }
        if let Some(state) = self.state.as_mut()
            && let Some(context) = state.cache().canonical_context()
            && orchbee_workbench_protocol::validate_tab_creation(context, placement.as_ref())
                == Err(orchbee_workbench_protocol::WorkbenchRejectionReason::TabMoveOrderConflict)
        {
            state.set_notice(WorkbenchClientNotice::CreateOrderConflict);
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_create_for(
            state,
            |state, generation, request_id| {
                build_create_launch(
                    state,
                    generation,
                    request_id,
                    deadlines,
                    placement,
                    (launch, description),
                    agent_start,
                )
            },
            finish_action,
        );
        match result {
            Ok(_operation) => ClientActionDisposition::DismissNavigator,
            Err(error) => {
                self.retire_for_admission(&error);
                ClientActionDisposition::KeepNavigator
            }
        }
    }

    fn select_tab(&mut self, action: ClientAction) -> ClientActionDisposition {
        self.remember_history_positions();
        if let Some(state) = &mut self.state {
            state.clear_tab_selection();
        }
        if self.select_tab_generation(action).is_some() {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    fn select_tab_generation(&mut self, action: ClientAction) -> Option<u64> {
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return None;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return None;
        };
        let result = mailbox.try_enqueue_switch_for(
            state,
            |state, generation| build_switch(state, action, generation, deadlines),
            |state, result, facts| {
                if result.is_ok() {
                    state.finish_switch_membership_admission(
                        facts.discarded(),
                        facts.inherited(),
                        facts.authorized_cleanup(),
                    );
                }
                finish_action(state, result);
            },
        );
        match result {
            Ok(generation) => {
                // State hides the old projections while retaining the exact renderers for a proven restore.
                self.pending_draws.clear();
                self.ordinary_poll_serial = None;
                Some(generation)
            }
            Err(error) => {
                self.retire_for_admission(&error);
                None
            }
        }
    }

    pub fn navigate_context(
        &mut self,
        target: &super::ClientContextTarget,
    ) -> ContextNavigationAdmission {
        self.remember_history_positions();
        // Each retry re-decides whether background reads keep yielding to it.
        self.end_navigation_yield();
        let Some(state) = self.state.as_ref() else {
            return ContextNavigationAdmission::Unavailable;
        };
        let view = self.view();
        if view.navigation_session() != Some(&target.session_id) || view.retirement().is_some() {
            return ContextNavigationAdmission::Unavailable;
        }
        let Some(index) = (0..view.context_count()).find(|index| {
            view.context_at(*index)
                .is_some_and(|context| context.location() == &target.location)
        }) else {
            return ContextNavigationAdmission::Unavailable;
        };
        // Busy precedes exact-current: A clicked during A -> B must wait to return to A.
        if !state.context_selection_available() {
            return self.context_navigation_busy();
        }
        if view.active_context_position() == Some(index + 1) {
            return ContextNavigationAdmission::Current;
        }
        if self.select_context_at_generation(index).is_some() {
            ContextNavigationAdmission::Admitted
        } else {
            ContextNavigationAdmission::Unavailable
        }
    }

    /// A navigation that met only a background read retries next tick, and no further
    /// background read may start ahead of it; any other blocker waits on its own owner.
    pub(super) fn context_navigation_busy(&mut self) -> ContextNavigationAdmission {
        if self
            .state
            .as_ref()
            .is_some_and(WorkbenchClientState::context_selection_awaits_background_read)
        {
            self.yield_background_reads_to_navigation();
        } else {
            self.end_navigation_yield();
        }
        ContextNavigationAdmission::Busy
    }

    /// Whether a requested navigation has not landed: the focused pane is the one being left.
    /// So is the pane a start shows while the focus the replaced Client showed has not returned.
    pub fn navigation_pending(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(WorkbenchClientState::context_selection_pending)
            || self.held_navigation()
            || self.rejoin_focus_owed()
    }

    fn select_context(&mut self, next: bool) -> ClientActionDisposition {
        if self
            .state
            .as_ref()
            .is_some_and(WorkbenchClientState::context_selection_awaits_background_read)
        {
            self.hold_intent(held_intent::HeldIntent::Context { next });
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_context_selection_for(
            state,
            deadlines,
            &self.clock,
            |state, generation| {
                state
                    .start_context_selection(generation, next, deadlines)
                    .then_some(())
                    .ok_or(ActionBuildError::Busy)
            },
            finish_action,
        );
        if let Err(error) = result {
            self.retire_for_admission(&error);
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Pointer-issued context selection: the row index was resolved from
    /// the painted navigator, so the same refresh machinery targets it
    /// directly instead of stepping next/previous.
    /// Starts showing `location`, another Workspace or another Area of Tabs of this one, as a
    /// pointer-selected row is shown.
    pub(super) fn select_location(
        &mut self,
        location: crate::workbench_projection::ClientContextLocation,
    ) -> Option<u64> {
        self.select_location_landing(location, None)
    }

    /// [`Self::select_location`] that shows there what a move of this window's put there, `moved`.
    pub(super) fn select_location_landing(
        &mut self,
        location: crate::workbench_projection::ClientContextLocation,
        moved: Option<crate::workbench_state::MovedTarget>,
    ) -> Option<u64> {
        // A visible Area keeps its viewers when the focus moves to it, unless it must show what a
        // move put there.
        if moved.is_none()
            && let Some(generation) = self.swap_area_focus(&location)
        {
            return Some(generation);
        }
        self.retire_companion_area(&location);
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return None;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return None;
        };
        let result = mailbox.try_enqueue_context_selection_for(
            state,
            deadlines,
            &self.clock,
            |state, generation| {
                match moved {
                    Some(moved) => {
                        state.start_moved_selection(generation, location, deadlines, moved)
                    }
                    None => state.start_location_selection(generation, location, deadlines, None),
                }
                .then_some(())
                .ok_or(ActionBuildError::Busy)
            },
            finish_action,
        );
        match result {
            Ok(generation) => generation,
            Err(error) => {
                self.retire_for_admission(&error);
                None
            }
        }
    }

    fn select_context_at_generation(&mut self, index: usize) -> Option<u64> {
        if self
            .state
            .as_ref()
            .is_some_and(|state| state.view().active_context_position() == Some(index + 1))
        {
            // Clicking the active row is a no-op, not a busy refusal.
            return None;
        }
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return None;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return None;
        };
        let result = mailbox.try_enqueue_context_selection_for(
            state,
            deadlines,
            &self.clock,
            |state, generation| {
                state
                    .start_context_selection_at(generation, index, deadlines)
                    .then_some(())
                    .ok_or(ActionBuildError::Busy)
            },
            finish_action,
        );
        match result {
            Ok(generation) => generation,
            Err(error) => {
                self.retire_for_admission(&error);
                None
            }
        }
    }

    /// Pointer-issued panel focus: the pointer resolved a concrete stable
    /// panel identity in the active tab; the admission path is the same
    /// purely local transition as the directional `move_panel_focus` — the
    /// pane's viewer is already live under the same anchor, so no
    /// detach/attach round trip is minted.
    fn move_panel_focus_to(&mut self, panel: &WorkbenchPanelId) -> ClientActionDisposition {
        self.move_panel_focus_admitted(panel)
            .unwrap_or(ClientActionDisposition::KeepNavigator)
    }

    fn move_panel_focus_admitted(
        &mut self,
        panel: &WorkbenchPanelId,
    ) -> Option<ClientActionDisposition> {
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return None;
        };
        let pane = state.plan_panel_focus_local_at(panel)?;
        if !state.move_panel_focus_local(pane.clone()) {
            self.retire(CarrierFailure::Protocol);
            return None;
        }
        // Under zoom the drawn set follows the focus: the pointer map and
        // the observed geometry are stale the moment the move lands.
        let zoomed = state.zoom_active();
        if let Err(closed) = mailbox.publish_desired(pane, state.focus_landing()) {
            self.retire(closed.failure());
            return None;
        }
        if zoomed {
            return Some(ClientActionDisposition::LayoutChanged);
        }
        Some(ClientActionDisposition::KeepNavigator)
    }

    /// `Ctrl+B z`: the volatile Client-local zoom toggle. The mailbox lock
    /// serializes flag minting against membership installs so a flag can
    /// never be minted on a Tab an in-flight install is shrinking to one
    /// leaf — the same TOCTOU the local confirmations close.
    fn toggle_zoom(&mut self) -> ClientActionDisposition {
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        if !mailbox.apply_local_for(state, WorkbenchClientState::toggle_zoom) {
            return ClientActionDisposition::KeepNavigator;
        }
        ClientActionDisposition::LayoutChanged
    }

    /// A Move Tab key runs the global menu's Move Tab left or Move Tab right row for the current
    /// Tab: the same request, result and feedback. Returns whether a request went out.
    fn move_tab(&mut self, direction: WorkbenchTabMoveDirection) -> bool {
        let row = if direction == WorkbenchTabMoveDirection::Previous {
            crate::action_menu::MenuAction::MoveTabPrevious
        } else {
            crate::action_menu::MenuAction::MoveTabNext
        };
        let _kept = self.apply_tab_menu(row, None);
        self.state
            .as_ref()
            .is_some_and(WorkbenchClientState::tab_configuration_in_flight)
    }

    fn panel_operation(&mut self, kind: PanelRequestKind) -> ClientActionDisposition {
        self.panel_operation_starting(kind, None, None)
    }

    fn child_terminal_actions(&self) -> bool {
        crate::session_capabilities::serves(
            self.start_jobs.session_capabilities().as_ref(),
            crate::session_capabilities::SessionAction::ChildTerminalActions,
        )
    }

    /// A split or child can run an Agent as its new shell's first command.
    fn panel_operation_starting(
        &mut self,
        kind: PanelRequestKind,
        agent_start: Option<&'static str>,
        launch: Option<orchbee_workbench_protocol::LaunchSelection>,
    ) -> ClientActionDisposition {
        if self.panel_close_confirmation_armed() {
            return ClientActionDisposition::KeepNavigator;
        }
        // Capture the entire transport budget before attempting the admission mutex.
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
                if agent_start.is_some_and(|provider| {
                    orchbee_workbench_protocol::AgentStartSelector::parse(provider).is_none()
                }) {
                    return Err(ActionBuildError::Protocol);
                }
                state
                    .plan_panel(request_id, kind, deadline)
                    .map(|operation| {
                        operation
                            .with_agent_start(agent_start)
                            .with_child_launch(launch)
                    })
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

    /// A directional focus move is a pure local transition: the neighbour
    /// pane's viewer is already live under the same anchor, so no
    /// detach/attach round trip is minted. The mailbox's desired key is
    /// republished so focus-scoped admission (input/resize) follows the move.
    fn move_panel_focus(&mut self, direction: PanelDirection) -> ClientActionDisposition {
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        // At its Area's edge the focus crosses into the Area beside it on that side.
        if state.panel_focus_at_edge(direction) {
            return self.cross_area(direction);
        }
        let Some(pane) = state.plan_panel_focus_local(direction) else {
            return ClientActionDisposition::KeepNavigator;
        };
        if !state.move_panel_focus_local(pane.clone()) {
            self.retire(CarrierFailure::Protocol);
            return ClientActionDisposition::KeepNavigator;
        }
        // Under zoom the drawn set follows the focus: the pointer map and
        // the observed geometry are stale the moment the move lands.
        let zoomed = state.zoom_active();
        if let Err(closed) = mailbox.publish_desired(pane, state.focus_landing()) {
            self.retire(closed.failure());
        }
        if zoomed {
            return ClientActionDisposition::LayoutChanged;
        }
        ClientActionDisposition::KeepNavigator
    }

    fn open_navigator(&mut self) -> ClientActionDisposition {
        if self
            .state
            .as_ref()
            .is_some_and(WorkbenchClientState::setup_recovery)
        {
            return self.refresh_workspace_setup();
        }
        let mut reconcile = false;
        if let Some(state) = &mut self.state {
            state.request_close_manual_pass();
            if state.close_status_only() {
                reconcile = state.request_close_membership_recovery().is_ok();
                if !reconcile {
                    return ClientActionDisposition::KeepNavigator;
                }
            } else {
                state.request_live_close_reconciliation();
                reconcile = state.close_reconciliation_requested_origin().is_some();
            }
        }
        if reconcile {
            if let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) {
                self.schedule_close_reconciliation(&mailbox);
            }
            return ClientActionDisposition::KeepNavigator;
        }
        let pending = {
            let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
                return ClientActionDisposition::KeepNavigator;
            };
            mailbox.apply_local_for(state, |state| {
                if state.pending_refresh_generation().is_some() {
                    state.clear_notice();
                    true
                } else {
                    false
                }
            })
        };
        if pending {
            return ClientActionDisposition::KeepNavigator;
        }
        let Some(deadline) = self
            .clock
            .now()
            .checked_add(crate::workbench_state::OPERATION_TOTAL)
        else {
            self.retire(CarrierFailure::Deadline);
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_refresh_for(
            state,
            deadline,
            |state, generation| {
                state
                    .start_pending_refresh(generation)
                    .then_some(())
                    .ok_or(ActionBuildError::Busy)
            },
            finish_action,
        );
        if let Err(error) = result {
            self.retire_for_admission(&error);
        }
        ClientActionDisposition::KeepNavigator
    }

    fn retire_for_admission(&mut self, error: &AdmissionError<ActionBuildError>) {
        match error {
            AdmissionError::Closed(closed) => self.retire(closed.failure()),
            AdmissionError::AttachmentGenerationExhausted
            | AdmissionError::RefreshGenerationExhausted => {
                self.retire(CarrierFailure::IdentityExhausted);
            }
            AdmissionError::Build(ActionBuildError::Protocol) => {
                self.retire(CarrierFailure::Protocol);
            }
            AdmissionError::BootstrapPending
            | AdmissionError::Busy
            | AdmissionError::Full
            | AdmissionError::StaleAttachment
            | AdmissionError::Build(
                ActionBuildError::Busy | ActionBuildError::NoOp | ActionBuildError::OutOfRange(_),
            ) => {}
        }
    }

    fn apply_event(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        taken: super::mailbox::TakenEvent,
    ) -> bool {
        let (wait_key, event) = taken.into_parts();
        if let WorkerEvent::PollResult {
            poll_key, record, ..
        } = event
        {
            if wait_key.is_some() {
                self.retire(CarrierFailure::Protocol);
                return true;
            }
            return self.apply_poll_result(mailbox, poll_key, record);
        }
        if wait_key.is_none() {
            if let WorkerEvent::TerminalClearOutcome { key, outcome } = event {
                return self.apply_terminal_clear_outcome(key, outcome);
            }
            if let WorkerEvent::ImagePasteSettled { key, failure } = event {
                return self.apply_image_paste_settled(key, failure);
            }
            if let WorkerEvent::ControlActionFailed {
                key,
                action,
                failure,
            } = event
            {
                return self.note_control_action_failure(&key, action, failure);
            }
            if let WorkerEvent::WorkspaceCloseObserved {
                generation,
                observation,
            } = event
            {
                return self.apply_workspace_close_observation(generation, observation);
            }
            if let WorkerEvent::SelectionOutcome {
                key,
                command,
                outcome,
            } = event
            {
                return self.apply_selection_outcome(mailbox, key, command, outcome);
            }
            // Viewport outcomes are fire-and-forget publications: a stale
            // incarnation's outcome (or one for a core that already retired)
            // drops silently — unlike pane facts it never diverges
            // canonical state, so a drop is not a protocol fault.
            if let WorkerEvent::ViewportOutcome { key, outcome } = event {
                return self.apply_viewport_outcome(mailbox, key, outcome);
            }
            // Notice events carry no wait key: they are canonical pane-fact
            // publications that settle state directly instead of depositing a
            // causal reply.
            let applied = match event {
                WorkerEvent::ControllerObserved {
                    key,
                    mode,
                    geometry,
                } => self
                    .state
                    .as_mut()
                    .is_some_and(|state| state.observe_controller(&key, mode, geometry)),
                WorkerEvent::PaneDetached { key } => {
                    self.clear_pane_projection(&key);
                    if let Some(state) = self
                        .state
                        .as_mut()
                        .filter(|state| state.companion_holds(&key))
                    {
                        state.settle_companion_detached(&key);
                        return self.validate_state();
                    }
                    if self
                        .state
                        .as_ref()
                        .is_some_and(|state| state.pane_detach_stale(&key))
                    {
                        // The record already left with its anchor or was replaced; the late
                        // proof settles nothing beyond the projection it named.
                        return true;
                    }
                    self.state
                        .as_mut()
                        .is_some_and(|state| state.settle_pane_detached(&key))
                }
                WorkerEvent::PaneFailed { key, fault } => {
                    if let Some(state) = self
                        .state
                        .as_mut()
                        .filter(|state| state.companion_holds(&key))
                    {
                        state.settle_companion_fault(&key, fault);
                        if fault == crate::workbench_state::PaneFault::ViewerLost {
                            self.clear_pane_projection(&key);
                        }
                        return self.validate_state();
                    }
                    if self.state.as_ref().is_some_and(|state| {
                        state
                            .pane_record(key.pane())
                            .is_none_or(|record| record.pane_ref() != key)
                    }) {
                        // The exact incarnation already departed; a late loss fact
                        // cannot retire the selection that replaced it.
                        return false;
                    }
                    if self
                        .state
                        .as_ref()
                        .is_some_and(|state| state.pane_fault_stale(&key, fault))
                    {
                        // The record already reflects this fault, or a later attach replaced it.
                        return false;
                    }
                    let applied = self
                        .state
                        .as_mut()
                        .is_some_and(|state| state.settle_pane_fault(&key, fault));
                    if applied && fault == crate::workbench_state::PaneFault::ViewerLost {
                        self.clear_pane_projection(&key);
                    }
                    applied
                }
                _ => false,
            };
            if !applied {
                self.retire(CarrierFailure::Protocol);
                return true;
            }
            return self.validate_state();
        }
        let Some(wait_key) = wait_key else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        if let WorkerEvent::Bootstrap { cache, selection } = event {
            if self.state.is_some() {
                self.retire(CarrierFailure::Protocol);
                return true;
            }
            let mut installed = None;
            let result = mailbox.deposit_bootstrap_reply_before(
                &wait_key,
                &self.clock,
                |generation, geometry| {
                    let (state, target) = WorkbenchClientState::bootstrap_at(
                        cache,
                        generation,
                        geometry,
                        selection.as_ref(),
                    )
                    .ok_or(CarrierFailure::AuthorityDivergence)?;
                    installed = Some(state);
                    Ok(target)
                },
            );
            match result {
                Ok(MutationResult::Applied) => {
                    self.state = installed;
                    self.attach_agent_start_failures();
                    // The accepted bootstrap seeds the presentation index —
                    // only installed canonical state may feed it.
                    let mut index = crate::agent_board::PresentationIndex::default();
                    if let Some(state) = self.state.as_ref() {
                        index.install_context(state.cache());
                    }
                    self.install_agent_index(index);
                    return self.validate_state();
                }
                Ok(MutationResult::Stale) => return false,
                Err(error) => return self.handle_event_error(error),
            }
        }
        let event = match event {
            WorkerEvent::CreateSnapshotResult { operation, outcome } => {
                return self.apply_create_snapshot_event(mailbox, wait_key, operation, outcome);
            }
            WorkerEvent::CloseReconciliationSnapshot { marker, outcome } => {
                return self.apply_close_reconciliation_event(mailbox, wait_key, marker, outcome);
            }
            WorkerEvent::MembershipGone { cleanup, proof } => {
                if self
                    .state
                    .as_ref()
                    .is_none_or(|state| !state.validate_membership_gone(&cleanup, &proof))
                {
                    self.retire(CarrierFailure::Protocol);
                    return true;
                }
                let old = proof.attachment_key().clone();
                return self.apply_membership_detached(mailbox, wait_key, cleanup, old);
            }
            WorkerEvent::SwitchForwardExpired { permit } => {
                return self.apply_switch_forward_expired(mailbox, wait_key, permit.into_target());
            }
            WorkerEvent::SwitchSnapshotResult { marker, outcome } => {
                return self.apply_switch_snapshot(mailbox, wait_key, marker, outcome);
            }
            WorkerEvent::MembershipCleanupSkipped { cleanup } => {
                return self.apply_switch_cleanup_skipped(mailbox, wait_key, cleanup);
            }
            WorkerEvent::MembershipDetached { cleanup, detached } => {
                return self.apply_membership_detached(mailbox, wait_key, cleanup, detached);
            }
            WorkerEvent::CloseResult { operation, outcome } => {
                return self.apply_close_event(mailbox, wait_key, operation, outcome);
            }
            WorkerEvent::PanelResult { operation, outcome } => {
                return self.apply_panel_event(mailbox, wait_key, operation, outcome);
            }
            WorkerEvent::WorktreePrepared {
                preparation,
                source,
                outcome,
            } => {
                return self.apply_worktree_preparation(
                    mailbox,
                    wait_key,
                    *preparation,
                    source,
                    *outcome,
                );
            }
            WorkerEvent::QuickWorkspacePrepared {
                preparation,
                cwd,
                home,
                outcome,
            } => {
                return self.apply_quick_preparation_event(
                    mailbox,
                    wait_key,
                    *preparation,
                    (cwd, home),
                    *outcome,
                );
            }
            WorkerEvent::WorkspaceSetupResult { operation, outcome } => {
                return self.apply_workspace_setup_event(mailbox, wait_key, *operation, outcome);
            }
            WorkerEvent::WorkspaceCloseResult {
                evidence,
                outcome,
                request_unknown,
            } => {
                return self.apply_workspace_close_event(
                    mailbox,
                    wait_key,
                    evidence,
                    *outcome,
                    request_unknown,
                );
            }
            WorkerEvent::ControlTakeoverResult { evidence } => {
                return self.apply_takeover_event(mailbox, wait_key, evidence);
            }
            WorkerEvent::RenameResult { operation, outcome } => {
                return self.apply_rename_event(mailbox, wait_key, operation, outcome);
            }
            WorkerEvent::RefreshSnapshotResult {
                generation,
                outcome,
            } => return self.apply_refresh_event(mailbox, wait_key, generation, outcome),
            event => event,
        };
        let Some(state) = self.state.as_mut() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        let mut clear_pane_key = None;
        let mut install_projection = None;
        let result = mailbox.deposit_ui_reply_before(&wait_key, &self.clock, |transaction| {
            let reply = match event {
                WorkerEvent::WorktreePrepared { .. } => return Err(CarrierFailure::Protocol),
                WorkerEvent::QuickWorkspacePrepared { .. }
                | WorkerEvent::WorkspaceSetupResult { .. }
                | WorkerEvent::WorkspaceCloseResult { .. }
                | WorkerEvent::ControlTakeoverResult { .. }
                | WorkerEvent::RenameResult { .. }
                | WorkerEvent::PanelResult { .. }
                | WorkerEvent::CloseReconciliationSnapshot { .. }
                | WorkerEvent::MembershipGone { .. }
                | WorkerEvent::MembershipDetached { .. }
                | WorkerEvent::CloseResult { .. }
                | WorkerEvent::SwitchSnapshotResult { .. }
                | WorkerEvent::MembershipCleanupSkipped { .. }
                | WorkerEvent::ViewportOutcome { .. }
                | WorkerEvent::SelectionOutcome { .. } => {
                    return Err(CarrierFailure::Protocol);
                }
                WorkerEvent::TerminalClearOutcome { .. }
                | WorkerEvent::ImagePasteSettled { .. }
                | WorkerEvent::ControlActionFailed { .. }
                | WorkerEvent::WorkspaceCloseObserved { .. } => {
                    return Err(CarrierFailure::Protocol);
                }
                WorkerEvent::SwitchForwardExpired { .. } => return Err(CarrierFailure::Protocol),
                WorkerEvent::SetupConfigured {
                    key,
                    mode,
                    applied_geometry,
                } => UiReply::SetupConfigurationSettled(if state.companion_holds(&key) {
                    state.settle_companion_configuration(&key, mode, applied_geometry)
                } else {
                    state
                        .settle_setup_configuration_event(&key, mode, applied_geometry)
                        .ok_or(CarrierFailure::Protocol)?
                }),
                WorkerEvent::SwitchEntryExpired {
                    key,
                    target_index,
                    target_provenance,
                } => UiReply::SwitchEntryExpiredApplied(
                    state
                        .settle_switch_entry_expired(
                            &key,
                            target_index,
                            &target_provenance,
                            transaction.observed_at(),
                        )
                        .ok_or(CarrierFailure::Protocol)?,
                ),
                WorkerEvent::SetupWithoutAttachment {
                    key,
                    target_index,
                    target_provenance,
                    no_room,
                } => {
                    let continuation = state
                        .settle_unattached_setup(&key, target_index, &target_provenance)
                        .ok_or(CarrierFailure::Protocol)?;
                    if no_room {
                        state.note_focus_without_room(&key);
                    }
                    clear_pane_key = Some(key);
                    UiReply::SetupWithoutAttachmentApplied(continuation)
                }
                WorkerEvent::CreatePrecommit {
                    operation,
                    outcome,
                    applied_geometry,
                } => {
                    let notice = create_precommit_notice(&outcome);
                    if transaction.latest_geometry() != state.latest_geometry()
                        || !state.restore_precommit(&operation, applied_geometry)
                    {
                        return Err(CarrierFailure::Protocol);
                    }
                    // A person disconnected the Workspace's machine: its notice names the machine
                    // and says how to connect it.
                    if matches!(
                        outcome,
                        CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Unavailable {
                            reason: orchbee_workbench_protocol::WorkbenchCommandUnavailableReason::MachineDisconnected,
                        })
                    ) {
                        let machine = state.cache().terminal_context_id().and_then(|context| {
                            state
                                .cache()
                                .canonical_snapshot()
                                .navigation
                                .context_placement(context)
                                .machine()
                                .cloned()
                        });
                        state.refuse_for_machine(crate::machine_refusal::Refusal {
                            refused: crate::machine_refusal::Refused::NewTab,
                            machine,
                        });
                    } else {
                        state.set_notice(notice);
                    }
                    if matches!(outcome, CreatePrecommitOutcome::OutcomeUnknown) {
                        state.owe_publication_read();
                    }

                    if matches!(
                        state.controller_mode(),
                        Some(ControllerMode::Controlling(_))
                    ) && Some(transaction.latest_geometry()) != applied_geometry
                    {
                        let desired = state.focus_pane_ref().ok_or(CarrierFailure::Protocol)?;
                        let geometry = transaction.latest_geometry();
                        transaction.enqueue_catch_up_resize(desired.clone(), geometry)?;
                        if !state.record_admitted_geometry(&desired, geometry) {
                            return Err(CarrierFailure::Protocol);
                        }
                    }
                    UiReply::PrecommitRestored
                }
                WorkerEvent::CreateCommittedKnown { operation, commit } => state
                    .retain_create_commit(&operation, commit)
                    .then_some(UiReply::CommitRetained)
                    .ok_or(CarrierFailure::Protocol)?,
                WorkerEvent::CreateSnapshotResult { .. } => return Err(CarrierFailure::Protocol),
                WorkerEvent::Attached { key, projection } => {
                    let disposition = if state.companion_holds(&key) {
                        state.settle_companion_attached(&key)
                    } else {
                        state
                            .settle_attached_event(&key)
                            .ok_or(CarrierFailure::Protocol)?
                    };
                    if disposition == SetupEventDisposition::Applied {
                        install_projection = Some(KeyedProjection {
                            effect_stream: super::terminal_effects::Stream::new(
                                *projection.attachment(),
                                *projection.epoch(),
                            ),
                            key,
                            value: projection,
                            status: ClientProjectionStatus::Empty,
                            record_ready: true,
                            viewport: None,
                            tail: None,
                            tail_attempted: None,
                            tail_trim: super::terminal_tail::Trim::default(),
                            tail_retained: None,
                            history_sequence: 0,
                            resyncs: 0,
                            read_watermark: 0,
                            selection: None,
                        });
                    }
                    UiReply::AttachedSettled(disposition)
                }
                WorkerEvent::FeedbackAccepted { key, frame } => {
                    let disposition = if state.companion_holds(&key) {
                        state.settle_companion_feedback(&key, frame)
                    } else {
                        state
                            .settle_feedback_event(&key, frame)
                            .ok_or(CarrierFailure::Protocol)?
                    };
                    if disposition == SetupEventDisposition::Applied
                        && self.ordinary_poll_serial.map(FrameIdentity::new) == Some(frame)
                    {
                        self.ordinary_poll_serial = None;
                    }
                    UiReply::FeedbackSettled(disposition)
                }
                WorkerEvent::ReadyCandidate {
                    key,
                    mode,
                    last_accepted_geometry,
                    frame,
                } => UiReply::Ready(state.settle_ready_candidate(
                    &key,
                    frame,
                    mode,
                    last_accepted_geometry,
                )?),
                WorkerEvent::CleanupSettled {
                    key,
                    target_index,
                    target_provenance,
                } => {
                    let continuation = state
                        .settle_cleanup(&key, target_index, &target_provenance)
                        .ok_or(CarrierFailure::Protocol)?;
                    clear_pane_key = Some(key);
                    UiReply::CleanupApplied(continuation)
                }
                WorkerEvent::Bootstrap { .. }
                | WorkerEvent::RefreshSnapshotResult { .. }
                | WorkerEvent::PollResult { .. }
                | WorkerEvent::PaneDetached { .. }
                | WorkerEvent::PaneFailed { .. }
                | WorkerEvent::ControllerObserved { .. } => {
                    return Err(CarrierFailure::Protocol);
                }
            };
            Ok(reply)
        });
        match result {
            Ok(MutationResult::Applied) => {
                if let Some(key) = clear_pane_key {
                    self.clear_pane_projection(&key);
                }
                if let Some(projection) = install_projection {
                    self.projections
                        .retain(|existing| existing.key != projection.key);
                    self.projections.push(projection);
                }
                self.validate_state()
            }
            Ok(MutationResult::Stale) => false,
            Err(error) => self.handle_event_error(error),
        }
    }

    /// Adopts an accepted canonical snapshot as the presentation index, shows the resume and start
    /// facts it brings and moves each Presentation's title to its binding: every path that accepts
    /// a snapshot passes here.
    fn adopt_snapshot_index(&mut self, snapshot: &orchbee_workbench_protocol::Snapshot) {
        self.observe_agent_not_resumed(snapshot);
        self.observe_agent_start_failure(snapshot);
        self.install_agent_index(crate::agent_board::PresentationIndex::rebuild(snapshot));
    }

    fn apply_refresh_event(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        wait_key: super::mailbox::UiWaitKey,
        generation: u64,
        outcome: orchbee_workbench_protocol::WorkbenchSnapshotOutcome,
    ) -> bool {
        if self.retired_peer_attempt.is_some() {
            return self.apply_retired_membership_result(mailbox, wait_key, generation, outcome);
        }
        let Some(state) = self.state.as_ref() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        // The presentation index may only consume a snapshot the
        // session itself accepted — keep it until the verdict proves the
        // snapshot drove a Membership/Append application.
        let index_snapshot = match &outcome {
            orchbee_workbench_protocol::WorkbenchSnapshotOutcome::Available { snapshot } => {
                Some(snapshot.clone())
            }
            orchbee_workbench_protocol::WorkbenchSnapshotOutcome::Denied { .. }
            | orchbee_workbench_protocol::WorkbenchSnapshotOutcome::Unavailable { .. } => None,
        };
        // Projection and append-only validation are bounded but intentionally run outside the
        // mailbox mutex. Only the prepared value is committed in the exact reply transaction.
        let prepared = state.prepare_refresh(generation, outcome);
        let prepared = self.fence_worktree_context_candidate(
            prepared,
            index_snapshot.as_ref(),
            generation,
            state.cache().revision(),
        );
        let prepared =
            self.fence_menu_context_candidate(prepared, generation, state.cache().revision());
        let menu_membership = matches!(
            prepared,
            crate::workbench_state::PreparedRefresh::Membership { .. }
        );
        let recovery_deadlines = state
            .workspace_close_deadlines()
            .or_else(|| state.setup_deadlines())
            .or_else(|| state.context_selection_deadlines())
            .or_else(|| {
                prepared
                    .needs_recovery_deadlines()
                    .then(|| OperationDeadlines::from_sample(self.clock.now()))
                    .flatten()
            });
        if let crate::workbench_state::PreparedRefresh::CreateMembership {
            generation,
            operation,
            prepared,
        } = prepared
        {
            return self.apply_create_recovery_event(
                mailbox,
                wait_key,
                generation,
                operation,
                prepared,
                recovery_deadlines,
                index_snapshot,
            );
        }
        let Some(state) = self.state.as_mut() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        // Only a snapshot that actually drove the accepted refresh may
        // rebuild the index — a Stale, DefiniteFailure or Divergent
        // verdict never feeds it.
        let rebuild_index = index_snapshot.is_some()
            && matches!(
                prepared,
                crate::workbench_state::PreparedRefresh::Membership { .. }
                    | crate::workbench_state::PreparedRefresh::Append { .. }
            );
        let mut clear_projection = false;
        let mut retire_after_reply = None;
        let result = mailbox.deposit_ui_reply_before(&wait_key, &self.clock, |transaction| {
            let decision = if let crate::workbench_state::PreparedRefresh::Membership {
                generation,
                prepared,
            } = prepared
            {
                if !prepared.preserves_selection() && recovery_deadlines.is_none() {
                    return Err(CarrierFailure::Deadline);
                }
                if recovery_deadlines.is_some_and(|deadlines| {
                    transaction.observed_at() >= deadlines.forward_cutoff()
                }) {
                    return Err(CarrierFailure::Deadline);
                }
                if state.has_attachments() && !prepared.preserves_selection() {
                    let cleanup = state.stage_refresh_membership_cleanup(
                        generation,
                        prepared,
                        recovery_deadlines.ok_or(CarrierFailure::Deadline)?,
                    )?;
                    return Ok(UiReply::Refresh(RefreshSettlement::new(
                        RefreshDecision::Cleanup(cleanup),
                        state.desired().cloned(),
                    )));
                }
                let install = if prepared.preserves_selection() {
                    super::mailbox::DesiredInstall::Preserve
                } else if let Some(tab) = prepared.selected_tab_id() {
                    match prepared.focus_panel_id() {
                        Some(panel) => super::mailbox::DesiredInstall::Fresh {
                            tab_id: tab.clone(),
                            panel: panel.clone(),
                        },
                        None => super::mailbox::DesiredInstall::Empty,
                    }
                } else {
                    super::mailbox::DesiredInstall::Empty
                };
                let desired_plan = transaction.prepare_desired_install(install)?;
                let state_plan = state.prepare_refresh_membership_install(
                    generation,
                    prepared,
                    desired_plan.desired().map(|key| key.anchor().clone()),
                    recovery_deadlines,
                )?;
                let decision = state_plan.commit();
                desired_plan.commit();
                match decision {
                    crate::workbench_state::MembershipInstallDecision::Preserved => RefreshDecision::Continue,
                    crate::workbench_state::MembershipInstallDecision::Attach(target) => {
                        RefreshDecision::AttachRecovered(target)
                    }
                    crate::workbench_state::MembershipInstallDecision::SelectedWithoutAttachment
                    | crate::workbench_state::MembershipInstallDecision::Empty => {
                        clear_projection = true;
                        RefreshDecision::SettledWithoutAttachment
                    }
                }
            } else {
                state.apply_prepared_refresh(prepared, transaction.observed_at())
            };
            if matches!(decision, RefreshDecision::Retire) {
                clear_projection = true;
                retire_after_reply =
                    Some(state.retired_failure().unwrap_or(CarrierFailure::Protocol));
            }
            Ok(UiReply::Refresh(RefreshSettlement::new(
                decision,
                state.desired().cloned(),
            )))
        });
        match result {
            Ok(MutationResult::Applied) => {
                {
                    self.menu_navigation_prepared(
                        action_menus::NavigationKey::Context(generation),
                        menu_membership,
                    );
                    if menu_membership
                        && self.state.as_ref().is_some_and(|s| !s.context_selecting())
                    {
                        self.menu_navigation_installed(action_menus::NavigationKey::Context(
                            generation,
                        ));
                    }
                }
                if rebuild_index && let Some(snapshot) = &index_snapshot {
                    self.observe_worktree_entry_snapshot(snapshot);
                    self.adopt_snapshot_index(snapshot);
                    if let Some(state) = self.state.as_mut() {
                        state.observe_overlay_snapshot(snapshot);
                    }
                }
                if clear_projection {
                    self.clear_projections();
                }
                if let Some(failure) = retire_after_reply {
                    self.retire(failure);
                    return true;
                }
                self.validate_state()
            }
            Ok(MutationResult::Stale) => false,
            Err(error) => self.handle_event_error(error),
        }
    }

    /// Applies a Worker poll result. A committed publication hint is owned by the mailbox
    /// ingress latch, so consuming the event here must not produce refresh debt again.
    fn apply_poll_result(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        poll_key: super::mailbox::PollKey,
        record: Option<Vec<u8>>,
    ) -> bool {
        let ordinary = self.ordinary_poll_serial == Some(poll_key.serial());
        let Some(record) = record else {
            if ordinary {
                self.ordinary_poll_serial = None;
                // Empty replies wake the UI too. Pace their successors so an
                // idle terminal cannot turn the notification path into a spin.
                self.next_empty_poll = self.clock.now().checked_add(UNHINTED_POLL_INTERVAL);
            }
            return match mailbox.complete_empty_poll(&poll_key) {
                Ok(MutationResult::Applied | MutationResult::Stale) => false,
                Err(closed) => {
                    self.retire(closed.failure());
                    true
                }
            };
        };
        let expected = match self.state.as_ref() {
            Some(state) => state.expected_frame_geometry(poll_key.pane_ref()),
            None => {
                self.retire(CarrierFailure::Protocol);
                return true;
            }
        };
        // The poll's exact incarnation must still own an installed projection;
        // a detached or re-incarnated pane's late result is dropped, not
        // applied — the causal settlement below still answers the lease.
        let Some(index) = self
            .projections
            .iter()
            .position(|projection| &projection.key == poll_key.pane_ref())
        else {
            self.pending_draws.push(PendingDraw {
                poll_key,
                settlement: CausalSettlement::NoFeedback,
                frame: None,
                ordinary,
            });
            return true;
        };
        if self.projections[index].status == ClientProjectionStatus::Stopped {
            // A stopped pane takes no further records; a result already in flight is dropped.
            self.pending_draws.push(PendingDraw {
                poll_key,
                settlement: CausalSettlement::NoFeedback,
                frame: None,
                ordinary,
            });
            return true;
        }
        match self.apply_program_effect(index, &record) {
            Ok(true) => {
                self.pending_draws.push(PendingDraw {
                    poll_key,
                    settlement: CausalSettlement::NoFeedback,
                    frame: None,
                    ordinary,
                });
                return true;
            }
            Ok(false) => {}
            Err(()) => {
                let class = projection_resync::RecordClass::effect(&record);
                return self.contain_rejected_record(index, poll_key, &record, class, ordinary);
            }
        }
        match self.apply_selection_event(index, &record) {
            Ok(true) => {
                self.pending_draws.push(PendingDraw {
                    poll_key,
                    settlement: CausalSettlement::NoFeedback,
                    frame: None,
                    ordinary,
                });
                return true;
            }
            Ok(false) => {}
            Err(failure) => {
                self.settle_selection_failure(failure);
                return true;
            }
        }
        let settled = self.projections[index].value.end().is_some();
        match self.projections[index].value.receive_lifecycle(&record) {
            Ok(true) => {
                // Only the first settlement of this exact pane may start a closing hold.
                if let (false, Some(end), Some(state)) = (
                    settled,
                    self.projections[index].value.end(),
                    self.state.as_ref(),
                ) {
                    let key = poll_key.pane_ref();
                    let sole = state.sole_presentation(key.pane());
                    self.normal_exits.observe(key, end, sole, self.clock.now());
                }
                if self.projections[index].value.end().is_some() {
                    self.retract_resize_failure(poll_key.pane_ref());
                    if let Some(state) = &mut self.state {
                        state.settle_pane_fault(
                            poll_key.pane_ref(),
                            crate::workbench_state::PaneFault::ControlLost,
                        );
                    }
                }
                self.pending_draws.push(PendingDraw {
                    poll_key,
                    settlement: CausalSettlement::NoFeedback,
                    frame: None,
                    ordinary,
                });
                return true;
            }
            Ok(false) => {}
            Err(rejection) => {
                let class = projection_resync::RecordClass::of(rejection);
                return self.contain_rejected_record(index, poll_key, &record, class, ordinary);
            }
        }
        let result = self.projections[index]
            .value
            .receive_for_geometry(&record, expected);
        let (settlement, frame, status) = match result {
            Ok(Some(feedback @ TerminalViewerAction::HistoryObserved { .. })) => {
                // The projection owns kind-53 intake,
                // envelope/attachment validation and mints the single
                // `HistoryObserved` acknowledgement; every state — Live
                // included — acks exactly once through the ordinary causal
                // lane. The same validated
                // event feeds the viewport core, strictly in sequence.
                match decode_history_changed(
                    &record,
                    self.projections[index].value.attachment(),
                    self.projections[index].value.epoch(),
                ) {
                    Ok(Some(changed)) => {
                        if changed.sequence.get() <= self.projections[index].history_sequence {
                            // Kind-53 sequences are strictly monotonic per
                            // incarnation: a repeat or regression is refused.
                            let class = projection_resync::RecordClass::new(
                                "history-changed",
                                "stale-revision",
                            );
                            return self.contain_rejected_record(
                                index, poll_key, &record, class, ordinary,
                            );
                        }
                        self.projections[index].history_sequence = changed.sequence.get();
                        if let Some(viewport) = self.projections[index].viewport.as_mut() {
                            let effect = viewport.facts(changed);
                            self.settle_viewport_effect(mailbox, poll_key.pane_ref(), effect);
                            if self.retirement_failure.is_some() {
                                return true;
                            }
                        }
                    }
                    // The projection already accepted this event, so the viewport's
                    // identical decode can only succeed; anything else refuses
                    // the record rather than skipping it silently.
                    _ => {
                        let class = projection_resync::RecordClass::new(
                            "history-changed",
                            "payload-decode",
                        );
                        return self
                            .contain_rejected_record(index, poll_key, &record, class, ordinary);
                    }
                }
                (
                    CausalSettlement::Feedback(feedback),
                    None,
                    self.projections[index].status,
                )
            }
            Ok(Some(feedback @ TerminalViewerAction::FrameApplied { .. })) => {
                // An applied frame ends the pane's resync episode.
                self.projections[index].resyncs = 0;
                (
                    CausalSettlement::Feedback(feedback),
                    Some(FrameIdentity::new(poll_key.serial())),
                    ClientProjectionStatus::FrameAvailable,
                )
            }
            Ok(Some(feedback @ TerminalViewerAction::NeedSnapshot { .. })) => {
                if self
                    .state
                    .as_mut()
                    .is_none_or(|state| !state.invalidate_projection_frame(poll_key.pane_ref()))
                {
                    self.retire(CarrierFailure::Protocol);
                    return true;
                }
                (
                    CausalSettlement::Feedback(feedback),
                    None,
                    ClientProjectionStatus::WaitingForFullFrame,
                )
            }
            Ok(None) => {
                if self
                    .state
                    .as_mut()
                    .is_none_or(|state| !state.invalidate_projection_frame(poll_key.pane_ref()))
                {
                    self.retire(CarrierFailure::Protocol);
                    return true;
                }
                (
                    CausalSettlement::NoFeedback,
                    None,
                    ClientProjectionStatus::Blocked,
                )
            }
            Err(rejection) => {
                let class = projection_resync::RecordClass::of(rejection);
                return self.contain_rejected_record(index, poll_key, &record, class, ordinary);
            }
            Ok(Some(_)) => {
                let class = projection_resync::RecordClass::new("record", "unexpected-message");
                return self.contain_rejected_record(index, poll_key, &record, class, ordinary);
            }
        };
        self.projections[index].status = status;
        if status == ClientProjectionStatus::Blocked
            && let Some(state) = self.state.as_ref()
        {
            self.retained_frames
                .invalidate(state, poll_key.pane_ref().pane().panel());
        }
        if frame.is_some() {
            // A settled live frame ends an admitted recovery, and a
            // host-side geometry change inside that frame re-geometries a
            // surviving core. Only a real FrameApplied arm reaches here —
            // kind-53 events never re-run frame hooks.
            if let Some(viewport) = self.projections[index].viewport.as_mut() {
                let effect = viewport.frame_applied();
                self.settle_viewport_effect(mailbox, poll_key.pane_ref(), effect);
            }
            if self.retirement_failure.is_none() {
                let geometry = self
                    .projections
                    .get(index)
                    .and_then(|projection| projection.value.frame())
                    .map(|frame| (frame.geometry.columns, frame.geometry.rows));
                if let Some((columns, rows)) = geometry
                    && let Some(viewport) = self
                        .projections
                        .get_mut(index)
                        .and_then(|projection| projection.viewport.as_mut())
                    && viewport.geometry() != (columns, rows)
                {
                    let effect = viewport.resize(columns, rows, self.clock.now());
                    self.settle_viewport_effect(mailbox, poll_key.pane_ref(), effect);
                }
            }
        }
        self.pending_draws.push(PendingDraw {
            poll_key,
            settlement,
            frame,
            ordinary,
        });
        true
    }

    /// Reconciles the ordinary-Poll observation against the canonical mailbox: the UI
    /// serial is only bookkeeping, so it is cleared exactly when that serial is neither
    /// queued nor executing. A dropped or finished lease never blocks the next fair poll.
    fn reconcile_ordinary_poll(&mut self, mailbox: &Arc<CommandMailbox>) {
        let Some(serial) = self.ordinary_poll_serial else {
            return;
        };
        match mailbox.ordinary_poll_continues(serial) {
            Ok(true) => {}
            Ok(false) => self.ordinary_poll_serial = None,
            Err(closed) => self.retire(closed.failure()),
        }
    }

    /// Atomically captures a queued peer-publication hint into canonical refresh debt and
    /// drains one pending demand into a refresh flight. Busy/Full refusal is a local
    /// no-op: the debt stays pending and a later fair tick retries admission.
    fn drain_publication_refresh(&mut self, mailbox: &Arc<CommandMailbox>) {
        let user_waits = self.background_reads_yield();
        let Some(state) = self.state.as_mut() else {
            return;
        };
        if let Err(closed) =
            mailbox.capture_publication_hint_for(state, WorkbenchClientState::note_publication_hint)
        {
            self.retire(closed.failure());
            return;
        }
        // The debt stays pending; the user's own refresh adopts it or a later drain reads it.
        if !state.publication_debt_pending() || user_waits {
            return;
        }
        let Some(deadline) = self
            .clock
            .now()
            .checked_add(crate::workbench_state::OPERATION_TOTAL)
        else {
            self.retire(CarrierFailure::Deadline);
            return;
        };
        let result = mailbox.try_enqueue_refresh_for(
            state,
            deadline,
            |state, generation| {
                state
                    .start_publication_drain(generation)
                    .then_some(())
                    .ok_or(ActionBuildError::Busy)
            },
            |_state, _result| {},
        );
        if let Err(error) = result {
            self.retire_for_admission(&error);
        }
    }

    /// Schedules the next ordinary poll for the next pane in rotation. One
    /// ordinary poll stays in flight at a time — the single causal cell is
    /// preserved — while the cursor walks the projected pane set so every
    /// pane's viewer advances without starving the focus.
    fn note_ready_viewers(&mut self, mailbox: &CommandMailbox) {
        for viewer in mailbox.take_ready_viewers() {
            if let Some(projection) = self.projections.iter_mut().find(|projection| {
                u128::from_be_bytes(*projection.value.attachment().as_bytes()) == viewer
            }) {
                projection.record_ready = true;
            }
        }
    }

    /// Hints replace the poll timer once they have proved themselves, except for a pane owed a
    /// full frame: its hint can arrive before the projection that would recognize it.
    fn polls_follow_hints(&self) -> bool {
        let hints_seen = self
            .mailbox
            .as_ref()
            .is_some_and(|mailbox| mailbox.viewer_hints_seen());
        hints_seen
            && !self.state.as_ref().is_some_and(|state| {
                state.pollable_panes().iter().any(|key| {
                    self.projections.iter().any(|projection| {
                        projection.key == *key
                            && matches!(
                                projection.status,
                                ClientProjectionStatus::Empty
                                    | ClientProjectionStatus::WaitingForFullFrame
                            )
                    })
                })
            })
    }

    /// The panes an ordinary poll turns among now. Only panes this UI projects are served: a live
    /// pane whose projection was never installed here, or was already dropped, must not mint a
    /// poll it cannot settle. A viewer whose Tab is closing is the close's.
    fn poll_turns(&self) -> Vec<PaneRef> {
        let Some(state) = self
            .state
            .as_ref()
            .filter(|state| state.ready().is_some() || state.focus_parked())
        else {
            return Vec::new();
        };
        let mut pollable = state.pollable_panes();
        pollable.retain(|key| {
            !self.pane_stopped(key)
                && !state.close_suppresses_attachment(key.pane().anchor())
                && self
                    .projections
                    .iter()
                    .any(|projection| projection.key == *key)
        });
        pollable
    }

    fn next_unhinted_poll(&self) -> Option<orchbee_client_exchange::time::Instant> {
        if self.polls_follow_hints() {
            self.next_fallback_poll
        } else {
            self.next_empty_poll
        }
    }

    fn schedule_poll(&mut self, mailbox: &Arc<CommandMailbox>) {
        if !self.pending_draws.is_empty() || self.ordinary_poll_serial.is_some() {
            return;
        }
        self.note_ready_viewers(mailbox);
        let now = self.clock.now();
        let follows_hints = self.polls_follow_hints();
        let mut pollable = self.poll_turns();
        let Some(state) = self.state.as_ref() else {
            return;
        };
        if pollable.is_empty() {
            self.poll_cursor = 0;
            return;
        }
        let ready = |key: &PaneRef| {
            self.projections
                .iter()
                .any(|projection| projection.key == *key && projection.record_ready)
        };
        // Turns start after the pane served last, so however busy some panes are, every other
        // pane's records keep coming.
        let count = pollable.len();
        let start = self.poll_cursor % count;
        let mut turns = (0..count).map(|offset| (start + offset) % count);
        // A pane with something to Poll needs no timer, and the one the user is watching goes
        // first, outside the turns.
        let focus = state
            .focus_pane_ref()
            .and_then(|focus| pollable.iter().position(|key| *key == focus))
            .filter(|&index| ready(&pollable[index]));
        let hinted = focus.or_else(|| turns.find(|&index| ready(&pollable[index])));
        let due = if follows_hints {
            self.next_fallback_poll
        } else {
            self.next_empty_poll
        };
        if hinted.is_none() && due.is_some_and(|at| now < at) {
            return;
        }
        let is_hinted = hinted.is_some();
        let index = hinted.unwrap_or(start);
        // The focus's priority takes no turn, and a turn passes only once taken.
        let next_turn = focus.is_none().then_some(index.wrapping_add(1));
        let key = pollable.swap_remove(index);
        let projection = self
            .projections
            .iter_mut()
            .find(|projection| projection.key == key);
        match mailbox.try_enqueue(QueuedCommand::Poll(Tagged::new(key, ()))) {
            Ok(serial) => {
                if let Some(next_turn) = next_turn {
                    self.poll_cursor = next_turn;
                }
                self.ordinary_poll_serial = Some(serial);
                self.next_empty_poll = None;
                if let Some(projection) = projection {
                    projection.record_ready = false;
                }
                // A hinted poll leaves the fallback armed, so a busy pane cannot keep a lost
                // hint on its sibling from being noticed.
                if !is_hinted {
                    let round = FALLBACK_POLL_INTERVAL / u32::try_from(count).unwrap_or(u32::MAX);
                    self.next_fallback_poll = now.checked_add(round);
                }
            }
            // Full and Busy are local no-ops: a canonical ordinary Poll may still be
            // queued or active even when the UI observation was cleared.
            Err(AdmissionError::Full | AdmissionError::Busy) => {}
            Err(AdmissionError::Closed(closed)) => self.retire(closed.failure()),
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::StaleAttachment
                | AdmissionError::AttachmentGenerationExhausted
                | AdmissionError::RefreshGenerationExhausted
                | AdmissionError::Build(_),
            ) => self.retire(CarrierFailure::Protocol),
        }
    }

    fn validate_state(&mut self) -> bool {
        let Some(state) = self.state.as_ref() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        if !state.invariant_holds() {
            self.retire(CarrierFailure::Protocol);
        } else if !state.close_status_only()
            && let Some(failure) = state.retired_failure()
        {
            self.retire(failure);
        }
        true
    }

    /// Drops every projection and staged draw — used on epoch teardown, where
    /// all panes retire together, and on retirement.
    fn clear_projections(&mut self) {
        self.normal_exits.clear();
        self.history_positions.projections_cleared();
        self.copy_query.cancel();
        self.copy_mode.cancel_episode();
        self.effects.close();
        self.terminal_effect.take();
        // The visible Areas this window does not focus keep their viewers through the focus
        // lane's epochs; retirement takes them too.
        let retiring = self.retirement_failure.is_some();
        let state = self.state.as_ref();
        let companion =
            |key: &PaneRef| !retiring && state.is_some_and(|state| state.companion_holds(key));
        self.projections
            .retain(|projection| companion(&projection.key));
        self.pending_draws
            .retain(|pending| companion(pending.poll_key.pane_ref()));
        self.ordinary_poll_serial = None;
        self.poll_cursor = 0;
        self.next_empty_poll = None;
        self.next_fallback_poll = None;
    }

    /// Drops one pane's projection and staged draws — focus-scoped settle
    /// events (`CleanupSettled`, `SetupWithoutAttachment`) and pane-local
    /// disposal land here, leaving sibling panes untouched.
    fn clear_pane_projection(&mut self, key: &PaneRef) {
        if self.copy_mode.key() == Some(key) {
            self.cancel_copy_mode();
        }
        self.effects.cancel_pane(key);
        self.discard_cancelled_terminal_effect();
        self.projections.retain(|projection| &projection.key != key);
        self.pending_draws
            .retain(|pending| pending.poll_key.pane_ref() != key);
    }

    fn handle_event_error(&mut self, error: EventError) -> bool {
        match error {
            EventError::ForwardExpired => false,
            EventError::Closed(closed) => {
                self.retire(closed.failure());
                true
            }
        }
    }

    /// Retires the connection on `failure`. The caller's location names the Client step that
    /// decided it when the mailbox was still open.
    #[track_caller]
    fn retire(&mut self, failure: CarrierFailure) {
        let decided_at = std::panic::Location::caller();
        // Titles and what each Area last drew stay: a Disconnected surface keeps the names and
        // boxes it last showed, and the Client that replaces it for this window takes them on.
        self.retained_frames.clear();
        {
            self.history_positions = history_positions::Coordinator::default();
        }
        {
            self.cancel_copy_mode();
            self.fail_action_menu();
        }
        self.effects.close();
        self.terminal_effect.take();
        if let Some(clipboard) = &mut self.clipboard {
            clipboard.close();
        }
        self.settle_effect_delivery();
        if self.retirement_failure.is_none() {
            self.retirement_poll_serial = self.ordinary_poll_serial;
        }
        self.board.close();
        self.reports.close();
        self.graphics.close();
        if let Some(mut overlays) = self.overlays.take() {
            overlays.close();
        }
        self.links.close();
        self.image_pastes.clear();
        self.copy_query.close();
        self.copy_mode.close();
        self.popup.shutdown();
        self.pictures.close();
        self.panel_views.close();
        self.duplication.interrupt(self.clock.now());
        self.workspace_close_read = None;
        self.clear_held_close_requests();
        if let Some(state) = &mut self.state {
            state.close_carrier_retired();
            state.cancel_panel_close_confirmation();
            state.cancel_workspace_close();
            // Settlement is no longer observed: an unsettled admission reads as unknown, and a
            // close that settled Closed shows Closed.
            state.end_workspace_close_follow();
            state.cancel_rename_draft();
            state.cancel_setup_on_retirement();
        }
        // Called outside a closure, so a mailbox the step closes records the step's caller.
        let (failure, site) = match &self.mailbox {
            Some(mailbox) => {
                let failure = mailbox.close(failure).failure();
                (failure, mailbox.closed_site())
            }
            None => (failure, None),
        };
        let site = site.unwrap_or(super::mailbox::ClosedSite {
            location: decided_at,
            command: None,
        });
        if self.retirement_failure.is_none() {
            self.retirement_failure = Some(failure);
            if let Some(diagnostics) = &self.diagnostics {
                diagnostics.connection_retired(failure, site);
            }
        }
        self.clear_projections();
    }
}

const fn create_precommit_notice(outcome: &CreatePrecommitOutcome) -> WorkbenchClientNotice {
    match outcome {
        CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Rejected {
            reason: orchbee_workbench_protocol::WorkbenchRejectionReason::LaunchRequestTooLarge,
            ..
        }) => WorkbenchClientNotice::LaunchRequestTooLarge,
        CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Rejected {
            reason: orchbee_workbench_protocol::WorkbenchRejectionReason::TabMoveOrderConflict,
            ..
        }) => WorkbenchClientNotice::CreateOrderConflict,
        CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Unavailable {
            reason:
                orchbee_workbench_protocol::WorkbenchCommandUnavailableReason::TerminalLimitReached,
        }) => WorkbenchClientNotice::TerminalLimitReached,
        CreatePrecommitOutcome::OutcomeUnknown => WorkbenchClientNotice::ChangeOutcomeUnknown,
        CreatePrecommitOutcome::NotSubmitted
        | CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Rejected { .. })
        | CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Denied)
        | CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::Unavailable { .. })
        | CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::ProfileUnavailable)
        | CreatePrecommitOutcome::Returned(WorkbenchTabCreatePrecommit::ProfileAmbiguous {
            ..
        }) => WorkbenchClientNotice::CreateNotCreated,
    }
}

fn build_create_launch(
    state: &mut WorkbenchClientState,
    generation: u64,
    request_id: orchbee_workbench_protocol::WorkbenchRequestId,
    deadlines: OperationDeadlines,
    placement: Option<orchbee_workbench_protocol::TabCreationPlacement>,
    (launch, description): (
        Option<orchbee_workbench_protocol::LaunchSelection>,
        Option<crate::workbench_state::LaunchDescription>,
    ),
    agent_start: Option<&'static str>,
) -> Result<CreateMarker, ActionBuildError> {
    // The catalog id names the Agent; the Server resolves the command.
    let agent_selector = match agent_start {
        Some(provider) => Some(
            orchbee_workbench_protocol::AgentStartSelector::parse(provider)
                .ok_or(ActionBuildError::Protocol)?,
        ),
        None => None,
    };
    if !state.invariant_holds() {
        return Err(ActionBuildError::Protocol);
    }
    orchbee_workbench_protocol::validate_tab_creation(
        state
            .cache()
            .canonical_context()
            .ok_or(ActionBuildError::Busy)?,
        placement.as_ref(),
    )
    .map_err(|_| ActionBuildError::Busy)?;
    let label_number = state
        .cache()
        .tabs()
        .len()
        .checked_add(1)
        .ok_or(ActionBuildError::Protocol)?;
    let mut label = WorkbenchLabel::parse(&label_number.to_string())
        .map_err(|_error| ActionBuildError::Protocol)?;
    let mut automatic_label = true;
    if let Some(orchbee_workbench_protocol::TabCreationPlacement::Duplicate { tab_id }) = &placement
    {
        let source = state
            .cache()
            .canonical_context()
            .ok_or(ActionBuildError::Busy)?
            .tabs
            .iter()
            .find(|tab| &tab.tab_id == tab_id)
            .ok_or(ActionBuildError::Busy)?;
        label = WorkbenchLabel::parse(&source.label).map_err(|_| ActionBuildError::Protocol)?;
        automatic_label = source.automatic_label;
    }
    let geometry = state.latest_geometry();
    let workbench_geometry = WorkbenchTerminalGeometry::new(
        geometry.columns(),
        geometry.rows(),
        geometry.cell_pixel_width(),
        geometry.cell_pixel_height(),
    )
    .map_err(|_error| ActionBuildError::Protocol)?;
    let key = CreateOperationKey::new(request_id.clone(), generation);
    let mut operation = CreateOperation::new(
        key,
        state.cache().session_id().clone(),
        state.cache().revision(),
        state
            .cache()
            .terminal_context_id()
            .ok_or(ActionBuildError::Busy)?
            .clone(),
        label.clone(),
        geometry,
        deadlines,
    )
    .with_placement(placement.clone())
    .with_launch_description(description)
    .with_agent_start(agent_start)
    .with_origin(if state.phase_kind() == ClientPhaseKind::Empty {
        crate::workbench_state::CreateOriginKind::Empty
    } else if matches!(
        state.phase_kind(),
        ClientPhaseKind::SelectedWithoutAttachment | ClientPhaseKind::RetryableAttachUnavailable
    ) {
        crate::workbench_state::CreateOriginKind::Unattached
    } else {
        crate::workbench_state::CreateOriginKind::Ready
    });
    if automatic_label {
        operation = operation.with_automatic_label();
    }
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id,
        session_id: state.cache().session_id().clone(),
        expected_revision: state.cache().revision(),
        action: WorkbenchAction::TabCreate {
            placement,
            automatic_label,
            terminal_context_id: state
                .cache()
                .terminal_context_id()
                .ok_or(ActionBuildError::Busy)?
                .clone(),
            label,
            geometry: workbench_geometry,
            launch,
            profile: None,
            options: Box::new(orchbee_workbench_protocol::LaunchOptions {
                agent_start: agent_selector,
                ..Default::default()
            }),
        },
    };
    let request = WorkbenchTabCreateRequest::try_from(command)
        .map_err(|_command| ActionBuildError::Protocol)?;
    if !state.begin_create(operation.clone()) {
        return Err(ActionBuildError::Busy);
    }
    Ok(CreateMarker::new(request, operation))
}

fn build_switch(
    state: &mut WorkbenchClientState,
    action: ClientAction,
    generation: u64,
    deadlines: OperationDeadlines,
) -> Result<SwitchMarker, ActionBuildError> {
    if !state.invariant_holds() {
        return Err(ActionBuildError::Protocol);
    }
    let index = match state.plan_selection(action) {
        SelectionPlan::Busy => return Err(ActionBuildError::Busy),
        SelectionPlan::NoOp => return Err(ActionBuildError::NoOp),
        SelectionPlan::OutOfRange(position) => {
            return Err(ActionBuildError::OutOfRange(position));
        }
        SelectionPlan::Switch { index } => index,
    };
    switch_to(state, index, generation, deadlines)
}

/// `build_switch` for a Tab chosen by index rather than by a navigation action, under the same
/// selection plan.
fn build_switch_to(
    state: &mut WorkbenchClientState,
    index: usize,
    generation: u64,
    deadlines: OperationDeadlines,
) -> Result<SwitchMarker, ActionBuildError> {
    if !state.invariant_holds() {
        return Err(ActionBuildError::Protocol);
    }
    if !matches!(
        state.plan_selection_index(index),
        SelectionPlan::Switch { index: planned } if planned == index
    ) {
        return Err(ActionBuildError::Busy);
    }
    switch_to(state, index, generation, deadlines)
}

fn switch_to(
    state: &mut WorkbenchClientState,
    index: usize,
    generation: u64,
    deadlines: OperationDeadlines,
) -> Result<SwitchMarker, ActionBuildError> {
    let tab_id = state
        .tab(index)
        .map(|tab| tab.tab_id().clone())
        .ok_or(ActionBuildError::Protocol)?;
    let key = AttachmentKey::new(generation, tab_id);
    let target = state
        .target_for_switch(index, key, deadlines)
        .ok_or(ActionBuildError::Protocol)?;
    if !state.begin_switch(target.clone()) {
        return Err(ActionBuildError::Protocol);
    }
    Ok(SwitchMarker::new(target))
}

/// `build_switch` carrying the stable panel identity to focus after the
/// tab switch lands — the same admission
/// checks, the same `begin_switch`, only the selected pane differs: it
/// resolves `panel_id` to its current index instead of `panel(0)`.
fn build_switch_for_panel(
    state: &mut WorkbenchClientState,
    action: ClientAction,
    panel_id: &orchbee_workbench_protocol::WorkbenchPanelId,
    generation: u64,
    deadlines: OperationDeadlines,
) -> Result<SwitchMarker, ActionBuildError> {
    if !state.invariant_holds() {
        return Err(ActionBuildError::Protocol);
    }
    let index = match state.plan_selection(action) {
        SelectionPlan::Busy => return Err(ActionBuildError::Busy),
        SelectionPlan::NoOp => {
            // Same-tab target the ordinary planner calls a NoOp: for the
            // jump it may still mean "reattach a dead viewer on this
            // tab". The state re-checks every guard — a live target
            // stays a NoOp, and only a genuinely dead panel mints a
            // fresh-generation attach on the same anchor.
            let Some(target) =
                state.target_for_dead_panel_reattach(panel_id, generation, deadlines)
            else {
                return Err(ActionBuildError::NoOp);
            };
            if !state.begin_switch(target.clone()) {
                return Err(ActionBuildError::Protocol);
            }
            return Ok(SwitchMarker::new(target));
        }
        SelectionPlan::OutOfRange(position) => {
            return Err(ActionBuildError::OutOfRange(position));
        }
        SelectionPlan::Switch { index } => index,
    };
    let tab_id = state
        .tab(index)
        .map(|tab| tab.tab_id().clone())
        .ok_or(ActionBuildError::Protocol)?;
    let key = AttachmentKey::new(generation, tab_id);
    let target = state
        .target_for_switch_for_panel(index, key, deadlines, panel_id)
        .ok_or(ActionBuildError::Protocol)?;
    if !state.begin_switch(target.clone()) {
        return Err(ActionBuildError::Protocol);
    }
    Ok(SwitchMarker::new(target))
}

fn finish_action<Value>(
    state: &mut WorkbenchClientState,
    result: &Result<Value, AdmissionError<ActionBuildError>>,
) {
    match result {
        Ok(_) | Err(AdmissionError::Build(ActionBuildError::NoOp)) => state.clear_notice(),
        Err(AdmissionError::Build(ActionBuildError::OutOfRange(position))) => {
            state.set_notice(WorkbenchClientNotice::NoTabAtPosition(*position));
        }
        Err(
            AdmissionError::BootstrapPending
            | AdmissionError::Busy
            | AdmissionError::Full
            | AdmissionError::StaleAttachment
            | AdmissionError::Build(ActionBuildError::Busy),
        ) => state.set_notice(WorkbenchClientNotice::LocalBusy),
        Err(AdmissionError::Closed(_))
        | Err(AdmissionError::AttachmentGenerationExhausted)
        | Err(AdmissionError::RefreshGenerationExhausted)
        | Err(AdmissionError::Build(ActionBuildError::Protocol)) => {}
    }
}

/// Crate-internal `WorkbenchClientView` operations the application's tests drive.
#[cfg(any(test, feature = "test-support"))]
pub trait WorkbenchClientViewTestAccess<'a> {
    fn close_confirmation(&self) -> Option<CloseConfirmationView<'a>>;
}

#[cfg(any(test, feature = "test-support"))]
impl<'a> WorkbenchClientViewTestAccess<'a> for WorkbenchClientView<'a> {
    fn close_confirmation(&self) -> Option<CloseConfirmationView<'a>> {
        WorkbenchClientView::close_confirmation(self)
    }
}
