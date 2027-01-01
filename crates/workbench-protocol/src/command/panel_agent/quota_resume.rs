//! Whether the Agent in one Presentation's terminal goes on by itself once its usage limit has
//! reset, and a person's word about that. A Client sends these actions only to a Server whose
//! handshake answer lists `agent-quota-resume`.
use super::nullable;
use crate::{PresentationBinding, TerminalPresentationId, valid_quota_resume_prompt};
use serde::{Deserialize, Serialize};

const MAXIMUM_SAFE_INTEGER: u64 = (1 << 53) - 1;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum QuotaResumeState {
    /// Nothing is sent unless a person asks for it.
    Offered,
    /// The Agent goes on at `resumes_at`.
    Waiting,
    /// That time has come, and a person at the terminal goes first.
    Held,
    /// Given up, since somebody used the terminal until then.
    InUse,
    /// Given up for any other reason.
    Failed,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct QuotaResumeView {
    pub state: QuotaResumeState,
    /// When the Agent goes on, in Unix milliseconds.
    pub resumes_at: u64,
    /// The prompt that is sent; none where the text in the Agent's input box is, as it stands.
    #[serde(deserialize_with = "nullable")]
    pub sends: Option<String>,
}

/// One requested Presentation. `resume` is absent while its terminal shows no usage limit to go on
/// after.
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
        self.resume.as_ref().is_none_or(|view| {
            self.binding.is_some()
                && valid_time(view.resumes_at)
                && view.sends.as_deref().is_none_or(valid_quota_resume_prompt)
        })
    }
}

/// A person's word about one limit. It holds for that limit alone, whatever the setting says.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum QuotaResumeChoice {
    /// Go on once it has reset, or at once where it has.
    Resume,
    Decline,
    /// Say nothing more of it, except what is going to be sent.
    Hide,
}

pub(super) fn valid_time(unix_milliseconds: u64) -> bool {
    (1..=MAXIMUM_SAFE_INTEGER).contains(&unix_milliseconds)
}
