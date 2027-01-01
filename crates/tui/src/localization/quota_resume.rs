//! Words for an Agent that goes on by itself after its usage limit. The window Client says the same
//! in its `terminal.projected.quotaResume.*` messages; a change here changes those too.

use super::Locale;
use crate::terminal_text::{sanitize_terminal_text, truncate_display};
use orchbee_workbench_protocol::{QuotaResumeChoice, QuotaResumeState, QuotaResumeView};

/// How many cells of the prompt the line shows, longest first.
const PROMPT_CELLS: [usize; 3] = [40, 24, 12];

/// What the status line says about the focused terminal's usage limit.
#[derive(Clone, Copy, Debug)]
pub(crate) struct QuotaResumeLine<'a> {
    pub(crate) resume: &'a QuotaResumeView,
    /// The minute the Agent goes on and the one it is now, on the person's clock.
    pub(crate) at: i64,
    pub(crate) now: i64,
}

impl QuotaResumeLine<'_> {
    /// What a person can have otherwise now.
    pub(crate) const fn choice(self) -> QuotaResumeChoice {
        match self.resume.state {
            QuotaResumeState::Waiting | QuotaResumeState::Held => QuotaResumeChoice::Decline,
            QuotaResumeState::Offered | QuotaResumeState::InUse | QuotaResumeState::Failed => {
                QuotaResumeChoice::Resume
            }
        }
    }
}

impl Locale {
    /// What `line` says, longest first. `ellipsis` ends a prompt that is cut.
    pub(crate) fn quota_resume_forms(
        self,
        line: QuotaResumeLine<'_>,
        ellipsis: &str,
    ) -> Vec<String> {
        let lead = self.quota_resume_lead(line);
        match (self, line.resume.state) {
            (_, QuotaResumeState::Waiting | QuotaResumeState::Held) => self
                .quota_resume_sends(line.resume.sends.as_deref(), ellipsis)
                .into_iter()
                .map(|sends| format!("{lead} · {sends}"))
                .collect(),
            (Self::EnUs, QuotaResumeState::InUse) => vec![lead, "Not resumed".to_owned()],
            (Self::ZhCn, QuotaResumeState::InUse) => vec![lead, "没有继续".to_owned()],
            (_, QuotaResumeState::Offered | QuotaResumeState::Failed) => vec![lead],
        }
    }

    /// What `line` says without what is sent.
    pub(crate) fn quota_resume_lead(self, line: QuotaResumeLine<'_>) -> String {
        let time = self.usage_moment(line.at, line.now);
        match (self, line.resume.state) {
            (Self::EnUs, QuotaResumeState::Offered) => format!("Resume at {time}?"),
            (Self::ZhCn, QuotaResumeState::Offered) => format!("{time} 自动继续？"),
            (Self::EnUs, QuotaResumeState::Waiting) if line.now >= line.at => {
                "Resuming now".to_owned()
            }
            (Self::ZhCn, QuotaResumeState::Waiting) if line.now >= line.at => "马上继续".to_owned(),
            (Self::EnUs, QuotaResumeState::Waiting) => format!("Resumes at {time}"),
            (Self::ZhCn, QuotaResumeState::Waiting) => format!("{time} 自动继续"),
            (Self::EnUs, QuotaResumeState::Held) => "Resumes when you're done".to_owned(),
            (Self::ZhCn, QuotaResumeState::Held) => "等你用完就继续".to_owned(),
            (Self::EnUs, QuotaResumeState::InUse) => {
                "Not resumed: the terminal was in use".to_owned()
            }
            (Self::ZhCn, QuotaResumeState::InUse) => "没有继续：终端当时有人在用".to_owned(),
            (Self::EnUs, QuotaResumeState::Failed) => "Couldn't resume".to_owned(),
            (Self::ZhCn, QuotaResumeState::Failed) => "没能继续".to_owned(),
        }
    }

    /// What is sent, longest first: `prompt`, else what the Agent's input box holds.
    fn quota_resume_sends(self, prompt: Option<&str>, ellipsis: &str) -> Vec<String> {
        let Some(prompt) = prompt.map(sanitize_terminal_text) else {
            return match self {
                Self::EnUs => ["sends what is in the input box", "sends your draft"],
                Self::ZhCn => ["会发送输入框里的内容", "会发送草稿"],
            }
            .map(str::to_owned)
            .to_vec();
        };
        let mut forms = PROMPT_CELLS
            .map(|cells| {
                let prompt = truncate_display(&prompt, cells, ellipsis);
                match self {
                    Self::EnUs => format!("sends: {prompt}"),
                    Self::ZhCn => format!("会发送：{prompt}"),
                }
            })
            .to_vec();
        forms.dedup();
        forms
    }

    /// The control beside the line: it asks for [`QuotaResumeLine::choice`].
    pub(crate) const fn quota_resume_action(self, state: QuotaResumeState) -> &'static str {
        match (self, state) {
            (Self::EnUs, QuotaResumeState::Waiting | QuotaResumeState::Held) => "Don't resume",
            (Self::ZhCn, QuotaResumeState::Waiting | QuotaResumeState::Held) => "不继续",
            (Self::EnUs, QuotaResumeState::Offered) => "Resume",
            (Self::ZhCn, QuotaResumeState::Offered) => "到时继续",
            (Self::EnUs, QuotaResumeState::InUse | QuotaResumeState::Failed) => "Resume now",
            (Self::ZhCn, QuotaResumeState::InUse | QuotaResumeState::Failed) => "现在继续",
        }
    }
}
