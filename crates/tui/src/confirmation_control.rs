//! The controls of a confirmation that holds one box beside its two buttons, and how its keys move
//! among them. The Worktree removal's box deletes the branch, the box of a Workspace's change of
//! machine takes along what is open in it, and a close question's turns such questions off; each
//! confirmation keeps its own box and answer.
//! `docs/tui/overlays-and-status.md#actions-and-keys` owns the keys.

// module-layer: values

/// A control of such a confirmation, in reading order.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum ConfirmationControl {
    /// The box, while the confirmation offers one.
    Choice,
    Cancel,
    /// The primary button.
    #[default]
    Confirm,
}

impl ConfirmationControl {
    /// `Tab`: the next control, wrapping; `offered` says whether there is a box.
    pub(crate) const fn next(self, offered: bool) -> Self {
        match self {
            Self::Choice => Self::Cancel,
            Self::Cancel => Self::Confirm,
            Self::Confirm if offered => Self::Choice,
            Self::Confirm => Self::Cancel,
        }
    }

    /// `←`: the button on the left of this one.
    pub(crate) const fn left(self) -> Option<Self> {
        match self {
            Self::Confirm => Some(Self::Cancel),
            Self::Choice | Self::Cancel => None,
        }
    }

    /// `→`: the button on the right of this one.
    pub(crate) const fn right(self) -> Option<Self> {
        match self {
            Self::Cancel => Some(Self::Confirm),
            Self::Choice | Self::Confirm => None,
        }
    }
}

/// A close question's controls, as the person left them and a frame paints them.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct CloseControls {
    /// The control that holds the keys.
    pub(crate) focus: ConfirmationControl,
    /// Whether its box "Don't ask again" is ticked; `None` while the question offers none.
    pub(crate) stop_asking: Option<bool>,
}

impl CloseControls {
    /// The question without its box, whose keys the primary button then holds.
    pub(crate) const fn without_box(self) -> Self {
        Self {
            focus: match self.focus {
                ConfirmationControl::Choice => ConfirmationControl::Confirm,
                button => button,
            },
            stop_asking: None,
        }
    }
}
