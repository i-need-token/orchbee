//! What the page asks before it ends something a person would miss: a service whose terminal ends
//! with it, and any process. These are its values: its token, what it names and whether a frame
//! painted it; the window's UI owns the question and what a yes sends.

// module-layer: values

use crate::tui_presentation::PresentationPhase;

/// One question: what an older one painted never answers a newer one.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub struct QuestionToken(u64);

impl QuestionToken {
    /// The token of the question asked after this one.
    #[must_use]
    pub const fn next(self) -> Self {
        Self(self.0.wrapping_add(1))
    }
}

/// What a yes ends, as the page names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Ending {
    /// A service that is what its terminal runs, so the terminal ends with it.
    Service { command: String, terminal: String },
    Process {
        program: String,
        terminal: String,
        workspace: String,
        with: EndsWith,
    },
}

/// What a process takes along.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum EndsWith {
    Nothing,
    /// It is the first program of its terminal, which ends with it.
    Terminal,
    /// It is the Agent of the terminal, which stays open.
    Agent,
}

/// The open question.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Question {
    pub(crate) token: QuestionToken,
    pub(crate) ending: Ending,
    pub(crate) phase: PresentationPhase,
    /// Whether the last frame painted it: only then does it take an answer beyond `Esc`.
    pub(crate) drawn: bool,
}

impl Question {
    pub(crate) const fn new(token: QuestionToken, ending: Ending) -> Self {
        Self {
            token,
            ending,
            phase: PresentationPhase::Pending,
            drawn: false,
        }
    }

    pub(crate) const fn interactive(&self) -> bool {
        self.drawn && self.phase.interactive()
    }
}
