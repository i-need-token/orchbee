//! What the Server does about an Agent that stopped at its usage limit in one Presentation's
//! terminal: when it goes on by itself and what is sent then, and what a person decides about that
//! one notice. A Client sends these actions only to a Server whose handshake answer lists
//! `agent-quota-resume`.
use super::nullable;
use crate::{PresentationBinding, TerminalPresentationId};
use serde::{Deserialize, Serialize};

/// The most Presentations one `quota-resumes` read names.
pub const MAXIMUM_QUOTA_RESUME_ROWS: usize = 64;
/// The most UTF-8 bytes of the prompt a view shows, its truncation ellipsis included.
pub const MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES: usize = 256;
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// Whether the Agent goes on by itself. A Client shows nothing for a phase it does not know.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum QuotaResumePhase {
    /// It does not, and a person can ask for it.
    Offered,
    Waiting,
    /// Its time has come, and a person at the terminal comes first.
    Held,
    /// A person called it off.
    CalledOff,
    /// It will not, or it could not, for the reason in `stop`.
    Stopped,
    #[serde(other)]
    Unknown,
}

/// Why it will not go on by itself, or could not.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum QuotaResumeStop {
    /// The Session did not see the limit come up, as after its restart, so it may be an old one.
    MayBeOld,
    /// The notice names no time that can be read.
    NoTime,
    /// The time it names is further ahead than the Server waits, which is 8 days.
    TooFar,
    /// The clock of the machine the terminal is on skips the time it names, or shows it twice.
    ClockChange,
    /// The time zone of the machine the terminal is on is not known.
    NoTimeZone,
    /// A person took the prompt out of the input box.
    PromptRemoved,
    /// A person typed or clicked in the terminal after a limit that may be an old one.
    PersonInput,
    /// A person was at the terminal for as long as it was tried.
    PersonBusy,
    /// The conversation stayed scrolled away from its end.
    ScrolledAway,
    /// The prompt is in the input box and was not sent.
    NotSent,
    /// It may have been sent.
    Unconfirmed,
    /// The terminal belongs to an older Orchbee, which cannot type for a person.
    HostTooOld,
    /// The Agent's screen or its machine took no input for as long as it was tried.
    NotReady,
    #[serde(other)]
    Unknown,
}

/// One usage-limit notice that ends an Agent's conversation.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct QuotaResumeView {
    /// Names the notice, so that a choice about it never meets a later one.
    pub notice: u64,
    pub phase: QuotaResumePhase,
    /// Present with `stopped`, and with an `offered` where a person should know it before they ask.
    #[serde(deserialize_with = "nullable")]
    pub stop: Option<QuotaResumeStop>,
    /// When the Agent goes on, in Unix milliseconds; null where it cannot, whatever a person asks.
    #[serde(deserialize_with = "nullable")]
    pub at: Option<u64>,
    /// That time has come, by the Server's clock.
    pub due: bool,
    /// The input box holds text, which is sent as it stands in place of the prompt.
    pub draft: bool,
    /// The prompt, one line shortened with an ellipsis.
    pub prompt: String,
}
impl QuotaResumeView {
    fn valid(&self) -> bool {
        let safe = 1..=MAXIMUM_SAFE_INTEGER;
        safe.contains(&self.notice)
            && self.at.is_none_or(|at| safe.contains(&at))
            && match self.phase {
                QuotaResumePhase::Offered => self.at.is_some(),
                QuotaResumePhase::Waiting
                | QuotaResumePhase::Held
                | QuotaResumePhase::CalledOff => self.stop.is_none() && self.at.is_some(),
                QuotaResumePhase::Stopped => self.stop.is_some(),
                QuotaResumePhase::Unknown => true,
            }
            && !self.prompt.is_empty()
            && self.prompt.len() <= MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES
            && !self.prompt.chars().any(char::is_control)
    }
}

/// One requested Presentation. `resume` is absent while its terminal shows no such notice.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationQuotaResumeRow {
    pub presentation_id: TerminalPresentationId,
    #[serde(deserialize_with = "nullable")]
    pub binding: Option<PresentationBinding>,
    #[serde(deserialize_with = "nullable")]
    pub resume: Option<QuotaResumeView>,
}
impl PresentationQuotaResumeRow {
    pub(super) fn valid(&self) -> bool {
        self.resume
            .as_ref()
            .is_none_or(|view| self.binding.is_some() && view.valid())
    }
}

pub(super) fn valid_choice(notice: u64) -> bool {
    (1..=MAXIMUM_SAFE_INTEGER).contains(&notice)
}

pub(super) fn valid_presentation_ids(presentation_ids: &[TerminalPresentationId]) -> bool {
    presentation_ids.len() <= MAXIMUM_QUOTA_RESUME_ROWS
        && presentation_ids
            .iter()
            .enumerate()
            .all(|(index, id)| !presentation_ids[..index].contains(id))
}
