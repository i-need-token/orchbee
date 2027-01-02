//! Painted specialized modal controls and their projected pointer state.

use super::{
    FrameHitMap, HitLayer, HitResolution, HitTarget, InteractionAvailability, ModalControl,
    ProjectedPointer,
};
use ratatui::layout::Rect;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ControlTarget {
    Copy(
        crate::terminal_copy_mode::CopyModeToken,
        crate::terminal_copy_mode::CopyControl,
    ),
    Find(
        crate::terminal_find::FindToken,
        crate::terminal_find::FindControl,
    ),
    TabClose(
        crate::workbench_state::CloseConfirmationToken,
        crate::confirmation_control::ConfirmationControl,
    ),
    LinkBox(crate::link_box::LinkBoxToken),
    PanelClose(
        crate::workbench_state::PanelCloseConfirmationToken,
        crate::confirmation_control::ConfirmationControl,
    ),
    EndQuestion(crate::processes_page::QuestionToken, bool),
    Rename(crate::workbench_state::rename_draft::RenameDraftToken, bool),
    Setup(
        crate::workbench_state::workspace_setup::SetupToken,
        ModalControl,
    ),
    Worktree(
        crate::workbench_state::worktree_launch::WorktreeToken,
        ModalControl,
    ),
    Close(
        crate::workbench_state::workspace_close::WorkspaceCloseToken,
        bool,
    ),
    Login(
        crate::machine_login::Token,
        crate::machine_picker::LoginControl,
    ),
    Waiting(
        orchbee_machine_protocol::Id,
        crate::machine_picker::WaitingControl,
    ),
    Move(u64, crate::confirmation_control::ConfirmationControl),
    Sessions(u64, crate::client_view::sessions::Control),
    HostReplacement(u64, bool),
    Refusal(u64),
    LeftTerminals(u64, crate::machine_picker::LeftControl),
}

impl ControlTarget {
    pub(crate) fn from_hit(target: &HitTarget) -> Option<Self> {
        Some(match target {
            HitTarget::CopyControl { token, control } => Self::Copy(*token, *control),
            HitTarget::FindControl { token, control } => Self::Find(*token, *control),
            HitTarget::TabClose { token, control } => Self::TabClose(*token, *control),
            HitTarget::LinkBox(token) => Self::LinkBox(*token),
            HitTarget::PanelClose { token, control } => Self::PanelClose(*token, *control),
            HitTarget::EndQuestion { token, confirm } => Self::EndQuestion(*token, *confirm),
            HitTarget::Rename { token, submit } => Self::Rename(*token, *submit),
            HitTarget::Setup { token, control } => Self::Setup(*token, *control),
            HitTarget::Worktree { token, control } => Self::Worktree(*token, *control),
            HitTarget::WorkspaceClose { token, confirm } => Self::Close(*token, *confirm),
            HitTarget::MachineLogin { token, control } => Self::Login(*token, *control),
            HitTarget::MachineWaiting { login, control } => Self::Waiting(*login, *control),
            HitTarget::MachineMove { token, control } => Self::Move(*token, *control),
            HitTarget::Sessions { token, control } => Self::Sessions(*token, *control),
            HitTarget::HostReplacement { token, confirm } => {
                Self::HostReplacement(*token, *confirm)
            }
            HitTarget::MachineRefusal { token } => Self::Refusal(*token),
            HitTarget::LeftTerminals { token, control } => {
                Self::LeftTerminals(*token, control.clone())
            }
            _ => return None,
        })
    }

    pub(crate) fn projectable(&self) -> bool {
        if matches!(self, Self::Setup(_, ModalControl::Surface)) {
            return false;
        }
        if matches!(self, Self::Worktree(_, ModalControl::Surface)) {
            return false;
        }
        true
    }
}

pub(crate) fn accepts_copy(target: &ControlTarget) -> bool {
    matches!(target, ControlTarget::Copy(..))
}

pub(crate) fn accepts_find(target: &ControlTarget) -> bool {
    matches!(target, ControlTarget::Find(..))
}

pub(crate) fn accepts_login(target: &ControlTarget) -> bool {
    matches!(
        target,
        ControlTarget::Login(..)
            | ControlTarget::Waiting(..)
            | ControlTarget::Move(..)
            | ControlTarget::HostReplacement(..)
            | ControlTarget::Refusal(..)
            | ControlTarget::LeftTerminals(..)
    )
}

pub(crate) fn accepts_sessions(target: &ControlTarget) -> bool {
    matches!(target, ControlTarget::Sessions(..))
}

pub(crate) fn accepts_confirmation(target: &ControlTarget) -> bool {
    matches!(
        target,
        ControlTarget::Close(..)
            | ControlTarget::TabClose(..)
            | ControlTarget::PanelClose(..)
            | ControlTarget::LinkBox(..)
            | ControlTarget::EndQuestion(..)
    )
}

pub(crate) fn accepts_modal(target: &ControlTarget) -> bool {
    match target {
        ControlTarget::Rename(..) => true,
        ControlTarget::Setup(_, control) => *control != ModalControl::Surface,
        ControlTarget::Worktree(_, control) => *control != ModalControl::Surface,
        _ => false,
    }
}

/// Exact paint identity for one specialized modal control. The target holds
/// its opaque owner token; geometry and layer prevent a repaint from silently
/// reusing press or hover presentation for a different painted control.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Fingerprint {
    pub(crate) target: ControlTarget,
    pub(crate) layer: HitLayer,
    pub(crate) area: Rect,
    pub(crate) availability: InteractionAvailability,
}

impl Fingerprint {
    pub(crate) fn from_hit(
        layer: HitLayer,
        area: Rect,
        target: &HitTarget,
        availability: InteractionAvailability,
    ) -> Option<Self> {
        let target = ControlTarget::from_hit(target)?;
        if !target.projectable() {
            return None;
        }
        Some(Self {
            target,
            layer,
            area,
            availability,
        })
    }

    pub(crate) const fn enabled(&self) -> bool {
        matches!(self.availability, InteractionAvailability::Enabled)
    }

    pub(crate) fn same_control(&self, other: &Self) -> bool {
        self.target == other.target && self.layer == other.layer && self.area == other.area
    }
}

/// Immutable specialized-modal pointer facts captured before one candidate
/// frame. Effects remain with `control_event`; this value is paint-only.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Projection {
    pub(crate) hovered: Option<Fingerprint>,
    pub(crate) pressed: Option<Fingerprint>,
}

impl Projection {
    pub(crate) const fn empty() -> Self {
        Self {
            hovered: None,
            pressed: None,
        }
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

impl FrameHitMap {
    pub(crate) fn modal_backdrop_fingerprint_at(
        &self,
        column: u16,
        row: u16,
    ) -> Option<Fingerprint> {
        if !matches!(self.hit(column, row), HitResolution::OverlayBackdrop) {
            return None;
        }
        let target = self.backdrop_dismissal.as_ref()?;
        let region = self
            .regions
            .iter()
            .find(|region| region.layer == HitLayer::Overlay && &region.target == target)?;
        self.modal_fingerprint_for_region(region)
            .filter(Fingerprint::enabled)
    }
}
