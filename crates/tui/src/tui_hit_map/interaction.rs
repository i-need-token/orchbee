//! Painted interaction targets and the transient pointer projection a renderer reads.
//!
//! A feature renderer attaches a typed target and its primary-button contract to the exact region
//! it painted. Feature effects remain with the dispatcher and their domain owners.

use ratatui::layout::Rect;

use super::{HitLayer, HitTarget, InteractionSpec, PrimaryContract, ProjectedPointer};

/// Closed semantic identities admitted to the generic interaction pipeline.
///
/// Each production variant carries the owning feature's complete painted
/// witness. A new feature must add an equally exact identity here before its
/// renderer can publish generic activation metadata; broad hit targets whose
/// meaning depends on current context are deliberately excluded.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum InteractionTarget {
    GlobalChrome(super::GlobalChromeAction),
    SettingsRow {
        token: crate::native_settings::Token,
        row: crate::native_settings::Row,
    },
    SettingsControl {
        token: crate::native_settings::Token,
        control: crate::native_settings::Control,
    },
    ActionMenuRow {
        source: crate::action_menu::MenuTarget,
        token: crate::action_menu::MenuToken,
        row: usize,
    },
    ActionMenuControl {
        source: crate::action_menu::MenuTarget,
        token: crate::action_menu::MenuToken,
        control: crate::action_menu::MenuControl,
    },
    AgentBoardControl(crate::agent_board::AgentBoardControlTarget),
    Presentation(super::DrawnPresentationTarget),
    ContentCard(super::ContentCardAction, super::DrawnContentTarget),
    PanelMenu(super::DrawnPresentationTarget),
    HeldRestore(crate::tui_hit_map::HeldRestoreTarget),
    ProcessesPage(super::ProcessesPageTarget),
    UsagePage(super::UsagePageTarget),
    FloatingArea(super::FloatingAreaControl),

    Sidebar(crate::machine_picker::DrawnSidebarTarget),
    SidebarFixed(crate::machine_picker::DrawnSidebarFixedTarget),
    MachinePicker(crate::machine_picker::DrawnPickerTarget),
    NavigatorRow(crate::client_view::navigator::Row),
    NavigatorClose(crate::client_view::navigator::DrawSource),
    TabCreate(crate::action_menu::DrawnTabCreate),
    TabCreateMenu(crate::action_menu::DrawnTabCreate),
    TabCloseRequest {
        source: crate::action_menu::DrawnTabCreate,
        tab: orchbee_workbench_protocol::WorkbenchTabId,
    },
    TabStripPage {
        source: crate::action_menu::DrawnTabCreate,
        start: crate::workbench_state::TabStripStart,
    },
    PopupClose(crate::independent_popup::DrawnPopupClose),
    /// The painted Agent notification card; a custom card stays a noncapturing shield.
    NotificationCard(crate::client_view::notifications::CardToken),
    #[cfg(any(test, feature = "test-support"))]
    Fixture(HitTarget),
}

impl InteractionTarget {
    pub(crate) const fn is_settings(&self) -> bool {
        matches!(
            self,
            Self::SettingsRow { .. } | Self::SettingsControl { .. }
        )
    }

    pub(crate) const fn is_agent_board(&self) -> bool {
        matches!(self, Self::AgentBoardControl(_))
    }

    pub(crate) const fn is_action_menu(&self) -> bool {
        matches!(
            self,
            Self::ActionMenuRow { .. } | Self::ActionMenuControl { .. }
        )
    }

    pub(crate) const fn is_navigator(&self) -> bool {
        matches!(self, Self::NavigatorRow(_) | Self::NavigatorClose(_))
    }

    pub(crate) const fn is_machine_picker(&self) -> bool {
        matches!(self, Self::MachinePicker(_))
    }

    pub(crate) const fn is_popup(&self) -> bool {
        matches!(self, Self::PopupClose(_))
    }

    pub(crate) const fn is_global_chrome(&self) -> bool {
        if matches!(
            self,
            Self::Presentation(_)
                | Self::ContentCard(..)
                | Self::PanelMenu(..)
                | Self::HeldRestore(_)
                | Self::ProcessesPage(_)
                | Self::UsagePage(_)
                | Self::FloatingArea(_)
        ) {
            return true;
        }

        if matches!(
            self,
            Self::GlobalChrome(_)
                | Self::NotificationCard(_)
                | Self::Sidebar(_)
                | Self::SidebarFixed(_)
                | Self::TabCreate(_)
                | Self::TabCreateMenu(_)
                | Self::TabCloseRequest { .. }
                | Self::TabStripPage { .. }
        ) {
            return true;
        }
        #[cfg(any(test, feature = "test-support"))]
        if matches!(self, Self::Fixture(_)) {
            return true;
        }
        false
    }

    /// Whether this target is `earlier` painted again after a revision a held press survives. Only
    /// an action-menu row declares one: an availability refresh, or a machine list's newer reading,
    /// keeps its menu-token lineage, so the row is still the same action. Geometry and enablement
    /// are compared by the caller.
    pub(crate) fn continues(&self, earlier: &Self) -> bool {
        match (self, earlier) {
            (
                Self::ActionMenuRow { source, token, row },
                Self::ActionMenuRow {
                    source: earlier_source,
                    token: earlier_token,
                    row: earlier_row,
                },
            ) => source == earlier_source && row == earlier_row && token.refreshes(*earlier_token),
            _ => self == earlier,
        }
    }

    /// How a fixed control of the Sidebar takes the primary button: New Workspace opens its menu on
    /// the press, as every control with a menu does, and the others act on the release.
    pub(crate) fn fixed_contract(&self) -> PrimaryContract {
        use crate::machine_picker::SidebarFixedAction;
        match self {
            Self::SidebarFixed(fixed) if fixed.action() == SidebarFixedAction::NewWorkspace => {
                PrimaryContract::Specialized
            }
            _ => PrimaryContract::ActivateOnRelease,
        }
    }

    pub(crate) fn hit_target(&self) -> HitTarget {
        match self {
            Self::GlobalChrome(action) => match action {
                super::GlobalChromeAction::RestoreSidebar => HitTarget::SidebarRestoreButton,
                super::GlobalChromeAction::HideSidebar => HitTarget::SidebarHideButton,
                super::GlobalChromeAction::Shortcuts => HitTarget::ShortcutsButton,
                super::GlobalChromeAction::Update => HitTarget::UpdateButton,
                super::GlobalChromeAction::OpenHintPage(hint) => HitTarget::HintPageButton(*hint),
                super::GlobalChromeAction::CloseHint => HitTarget::HintCloseButton,
                super::GlobalChromeAction::QuotaResume(choice) => {
                    HitTarget::QuotaResumeButton(*choice)
                }
                super::GlobalChromeAction::LeftWorktrees(answer) => {
                    HitTarget::LeftWorktreesButton(*answer)
                }
                super::GlobalChromeAction::SidebarRowEnd(part) => {
                    HitTarget::SidebarRowEndButton(*part)
                }
                super::GlobalChromeAction::Sessions => HitTarget::SessionsButton,
                super::GlobalChromeAction::StartSession => HitTarget::SessionStartButton,
                super::GlobalChromeAction::NewWorkspace => HitTarget::NewWorkspaceButton,
                super::GlobalChromeAction::NewProject => HitTarget::NewProjectButton,
                super::GlobalChromeAction::OpenTabList => HitTarget::TabListButton,
                super::GlobalChromeAction::CloseTabList => HitTarget::TabListCloseButton,
            },
            Self::SettingsRow { token, row } => HitTarget::SettingsRow {
                token: *token,
                row: *row,
            },
            Self::SettingsControl { token, control } => HitTarget::SettingsControl {
                token: *token,
                control: *control,
            },
            Self::AgentBoardControl(target) => HitTarget::AgentBoardControl(target.clone()),
            Self::Presentation(target) => HitTarget::Presentation(target.clone()),
            Self::ContentCard(action, target) => HitTarget::ContentCard(*action, target.clone()),
            Self::PanelMenu(target) => HitTarget::PanelMenu(target.clone()),
            Self::HeldRestore(target) => HitTarget::HeldRestore(target.clone()),
            Self::ProcessesPage(target) => HitTarget::ProcessesPage(target.clone()),
            Self::UsagePage(target) => HitTarget::UsagePage(target.clone()),
            Self::FloatingArea(control) => HitTarget::FloatingArea(control.clone()),
            Self::NotificationCard(token) => HitTarget::NotificationCard(*token),

            Self::ActionMenuRow { token, row, .. } => HitTarget::ActionMenuRow {
                token: *token,
                row: *row,
            },
            Self::ActionMenuControl { token, control, .. } => HitTarget::ActionMenuControl {
                token: *token,
                back: *control != crate::action_menu::MenuControl::Close,
            },
            Self::Sidebar(target) => {
                use crate::machine_picker::{SidebarPart, SidebarTarget};
                match target.part() {
                    SidebarPart::Primary => match target.target() {
                        SidebarTarget::Project { .. }
                        | SidebarTarget::Recents { .. }
                        | SidebarTarget::FirstWorkspace { .. } => HitTarget::MachineGroupRow {
                            target: target.target().clone(),
                            window: target.window(),
                        },
                        SidebarTarget::Context { .. } => HitTarget::MachineWorkspaceRow {
                            selected: target
                                .selection()
                                .expect("a drawn Context target has a selection"),
                            window: target.window(),
                        },
                        SidebarTarget::Agent { .. } | SidebarTarget::MainTerminal { .. } => {
                            HitTarget::MachineAgentRow {
                                selected: target
                                    .selection()
                                    .expect("a drawn Agent target has a selection"),
                                window: target.window(),
                            }
                        }
                    },
                    SidebarPart::Disclosure => {
                        HitTarget::SidebarDisclosure(target.target().clone())
                    }
                    SidebarPart::Menu => HitTarget::SidebarMenu(target.target().clone()),
                    SidebarPart::Create => HitTarget::CreateMenu(Some(target.target().clone())),
                    SidebarPart::Close => HitTarget::SidebarClose(target.target().clone()),
                }
            }
            Self::SidebarFixed(target) => {
                use crate::machine_picker::SidebarFixedAction;
                match target.action() {
                    SidebarFixedAction::NewWorkspace => HitTarget::CreateMenu(None),
                    SidebarFixedAction::Search => HitTarget::SearchButton,
                    SidebarFixedAction::Settings => HitTarget::SettingsButton,
                }
            }
            Self::MachinePicker(target) => HitTarget::MachinePicker(target.clone()),
            Self::NavigatorRow(row) => HitTarget::NavigatorRow(row.clone()),
            Self::NavigatorClose(source) => HitTarget::NavigatorClose(source.episode()),
            Self::TabCreate(target) => HitTarget::TabCreate(target.clone()),
            Self::TabCreateMenu(target) => HitTarget::TabCreateMenu(target.clone()),
            Self::TabCloseRequest { source, tab } => HitTarget::TabCloseRequest {
                source: source.clone(),
                tab: tab.clone(),
            },
            Self::TabStripPage { source, start } => HitTarget::TabStripPage {
                source: source.clone(),
                start: start.clone(),
            },
            Self::PopupClose(target) => HitTarget::PopupClose(target.clone()),
            #[cfg(any(test, feature = "test-support"))]
            Self::Fixture(target) => target.clone(),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PaintedInteraction {
    pub(crate) target: InteractionTarget,
    pub(crate) paint_rect: Rect,
    pub(crate) spec: InteractionSpec,
}

impl PaintedInteraction {
    pub(crate) const fn target(&self) -> &InteractionTarget {
        &self.target
    }
    pub(crate) const fn new(
        target: InteractionTarget,
        paint_rect: Rect,
        spec: InteractionSpec,
    ) -> Self {
        Self {
            target,
            paint_rect,
            spec,
        }
    }

    pub(crate) fn fingerprint(
        &self,
        layer: HitLayer,
        hit_rect: Rect,
        exposure: ExposureSignature,
    ) -> Fingerprint {
        Fingerprint {
            target: self.target.clone(),
            layer,
            hit_rect,
            paint_rect: self.paint_rect,
            spec: self.spec,
            exposure,
        }
    }

    pub(crate) const fn paint_rect(&self) -> Rect {
        self.paint_rect
    }
}

/// Canonical frontmost winners within one interaction's complete painted
/// extent. Presentation-only content is absent; only geometry and semantic
/// ownership that can change the target's effective hit shape participate.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct ExposureSignature(pub(crate) Vec<ExposurePatch>);

impl ExposureSignature {
    /// The same frontmost winners over the same tiles, each the same or continuing its earlier one.
    fn continues(&self, earlier: &Self) -> bool {
        self.0.len() == earlier.0.len()
            && self.0.iter().zip(&earlier.0).all(|(current, earlier)| {
                current.rect == earlier.rect && current.winner.continues(&earlier.winner)
            })
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ExposurePatch {
    pub(crate) rect: Rect,
    pub(crate) winner: ExposureWinner,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ExposureWinner {
    Region(Box<ExposureRegion>),
    OverlayBackdrop,
    Dead,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ExposureRegion {
    pub(crate) layer: HitLayer,
    pub(crate) target: HitTarget,
    pub(crate) interaction: Option<PaintedInteraction>,
}

impl ExposureWinner {
    pub(crate) fn region(
        layer: HitLayer,
        target: HitTarget,
        interaction: Option<PaintedInteraction>,
    ) -> Self {
        Self::Region(Box::new(ExposureRegion {
            layer,
            target,
            interaction,
        }))
    }

    fn continues(&self, earlier: &Self) -> bool {
        let (Self::Region(current), Self::Region(earlier)) = (self, earlier) else {
            return self == earlier;
        };
        let target = match (&current.target, &earlier.target) {
            (
                HitTarget::ActionMenuRow { token, row },
                HitTarget::ActionMenuRow {
                    token: earlier_token,
                    row: earlier_row,
                },
            ) => row == earlier_row && token.refreshes(*earlier_token),
            (current, earlier) => current == earlier,
        };
        let interaction = match (&current.interaction, &earlier.interaction) {
            (Some(current), Some(earlier)) => {
                current.paint_rect == earlier.paint_rect
                    && current.spec == earlier.spec
                    && current.target.continues(&earlier.target)
            }
            (current, earlier) => current == earlier,
        };
        current.layer == earlier.layer && target && interaction
    }
}

/// Stable semantic identity plus every interaction property whose change
/// invalidates an armed click. Frame sequence is deliberately absent.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Fingerprint {
    pub(crate) target: InteractionTarget,
    pub(crate) layer: HitLayer,
    pub(crate) hit_rect: Rect,
    pub(crate) paint_rect: Rect,
    pub(crate) spec: InteractionSpec,
    pub(crate) exposure: ExposureSignature,
}

impl Fingerprint {
    pub(crate) fn enabled(&self) -> bool {
        self.spec.enabled_for_pointer()
    }

    /// Whether `other` is this interaction, whatever its effective exposure.
    pub(crate) fn same_interaction(&self, other: &Self) -> bool {
        self.target == other.target
            && self.layer == other.layer
            && self.hit_rect == other.hit_rect
            && self.paint_rect == other.paint_rect
            && self.spec == other.spec
    }

    /// Whether this is `earlier` painted again in the same place, with the same enablement and
    /// exposure, under a revision its owner declares a held press survives.
    pub(crate) fn continues(&self, earlier: &Self) -> bool {
        self.target.continues(&earlier.target)
            && self.layer == earlier.layer
            && self.hit_rect == earlier.hit_rect
            && self.paint_rect == earlier.paint_rect
            && self.spec == earlier.spec
            && self.exposure.continues(&earlier.exposure)
    }
}

/// Immutable transient facts captured before one candidate render begins.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct PointerProjection {
    pub(crate) revision: u64,
    pub(crate) hovered: Option<Fingerprint>,
    pub(crate) pressed: Option<Fingerprint>,
    pub(crate) modal: super::modal::Projection,
    pub(crate) chrome: super::chrome::Projection,
    pub(crate) tooltip: Option<super::tooltip::Shown>,
}

impl PointerProjection {
    pub(crate) fn with_specialized_owner(mut self, pressed: Option<Fingerprint>) -> Self {
        self.pressed = pressed;
        self.hovered = None;
        self
    }

    pub(crate) const fn empty() -> Self {
        Self {
            revision: 0,
            hovered: None,
            pressed: None,
            modal: super::modal::Projection::empty(),
            chrome: super::chrome::Projection::empty(),
            tooltip: None,
        }
    }

    pub(crate) const fn revision(&self) -> u64 {
        self.revision
    }

    pub(crate) fn with_modal(mut self, modal: super::modal::Projection) -> Self {
        self.modal = modal;
        self
    }

    pub(crate) const fn modal(&self) -> &super::modal::Projection {
        &self.modal
    }

    pub(crate) fn project_modal(
        &self,
        fingerprint: &super::modal::Fingerprint,
    ) -> ProjectedPointer {
        self.modal.project(fingerprint)
    }

    pub(crate) fn with_chrome(mut self, chrome: super::chrome::Projection) -> Self {
        self.chrome = chrome;
        self
    }

    pub(crate) const fn chrome(&self) -> &super::chrome::Projection {
        &self.chrome
    }

    pub(crate) fn with_tooltip(mut self, tooltip: Option<super::tooltip::Shown>) -> Self {
        self.tooltip = tooltip;
        self
    }

    pub(crate) const fn tooltip(&self) -> Option<&super::tooltip::Shown> {
        self.tooltip.as_ref()
    }

    pub(crate) fn project_chrome(
        &self,
        fingerprint: &super::chrome::Fingerprint,
    ) -> ProjectedPointer {
        self.chrome.project(fingerprint)
    }

    pub(crate) fn project(&self, fingerprint: &Fingerprint) -> ProjectedPointer {
        if !fingerprint.enabled() {
            return ProjectedPointer::Rest;
        }
        if self.pressed.as_ref() == Some(fingerprint) {
            ProjectedPointer::Pressed
        } else if self.hovered.as_ref() == Some(fingerprint) {
            ProjectedPointer::Hovered
        } else {
            ProjectedPointer::Rest
        }
    }
}
