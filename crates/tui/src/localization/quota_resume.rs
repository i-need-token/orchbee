//! Words for an Agent that goes on by itself after its usage limit. The window Client says the same
//! in its `terminal.projected.quotaResume.*` messages; a change here changes those too.

use super::Locale;
use crate::terminal_text::{sanitize_terminal_text, truncate_display};
use orchbee_user_settings::local_clock::LocalClock;
use orchbee_workbench_protocol::{QuotaResumePhase, QuotaResumeStop, QuotaResumeView};

/// How many cells of the prompt the line shows, longest first.
const PROMPT_CELLS: [usize; 3] = [40, 24, 12];
const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// When the Agent goes on, and whether that is today.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct QuotaResumeTime {
    pub(crate) at: LocalClock,
    pub(crate) today: bool,
}

/// The line about the focused terminal's usage-limit notice.
#[derive(Clone, Copy)]
pub(crate) struct QuotaResumeLine<'a> {
    pub(crate) resume: &'a QuotaResumeView,
    /// When the Agent goes on, on this computer's clock.
    pub(crate) time: Option<QuotaResumeTime>,
    /// What a person can ask for: the resume, or none. Absent where the line only tells.
    pub(crate) choice: Option<bool>,
}

impl Locale {
    /// In English the words that follow Resume: `at 04:10`, or `Jan 2, 04:10` on another day.
    fn quota_resume_time(self, time: QuotaResumeTime) -> String {
        let QuotaResumeTime { at, today } = time;
        let clock = format!("{:02}:{:02}", at.hour, at.minute);
        let month = usize::from(at.month).checked_sub(1);
        match (self, month.and_then(|month| MONTHS.get(month))) {
            (Self::EnUs, Some(month)) if !today => format!("{month} {}, {clock}", at.day),
            (Self::ZhCn, Some(_)) if !today => format!("{}月{}日 {clock}", at.month, at.day),
            (Self::EnUs, _) => format!("at {clock}"),
            (Self::ZhCn, _) => clock,
        }
    }

    /// What `line` says, then the forms that replace it on a short row. `ellipsis` ends a prompt that
    /// is cut. A computer that cannot tell its local time names none.
    pub(crate) fn quota_resume_forms(
        self,
        line: QuotaResumeLine<'_>,
        ellipsis: &str,
    ) -> Vec<String> {
        let resume = line.resume;
        let time = line.time.map(|time| self.quota_resume_time(time));
        let said = |words: &[&str]| words.iter().map(|&words| words.to_owned()).collect();
        match (self, resume.phase) {
            (Self::EnUs, QuotaResumePhase::Waiting) if resume.due => said(&["Resuming…"]),
            (Self::ZhCn, QuotaResumePhase::Waiting) if resume.due => said(&["正在继续…"]),
            (_, QuotaResumePhase::Waiting) => {
                let when = match (self, time) {
                    (Self::EnUs, Some(time)) => format!("Resumes {time}"),
                    (Self::EnUs, None) => "Resumes after the reset".to_owned(),
                    (Self::ZhCn, Some(time)) => format!("{time} 继续"),
                    (Self::ZhCn, None) => "额度恢复后继续".to_owned(),
                };
                let mut forms = self.quota_resume_sends(resume, ellipsis);
                for form in &mut forms {
                    *form = format!("{when} · {form}");
                }
                forms.push(when);
                forms
            }
            (Self::EnUs, QuotaResumePhase::Held) => said(&["Waiting until you stop typing"]),
            (Self::ZhCn, QuotaResumePhase::Held) => said(&["等你停止输入后继续"]),
            (_, QuotaResumePhase::Offered) => {
                let offer = match (self, time) {
                    (Self::EnUs, _) if resume.due => "Quota has reset".to_owned(),
                    (Self::ZhCn, _) if resume.due => "额度已恢复".to_owned(),
                    (Self::EnUs, Some(time)) => format!("Resume {time}?"),
                    (Self::EnUs, None) => "Resume after the reset?".to_owned(),
                    (Self::ZhCn, Some(time)) => format!("{time} 自动继续？"),
                    (Self::ZhCn, None) => "额度恢复后自动继续？".to_owned(),
                };
                if resume.stop != Some(QuotaResumeStop::MayBeOld) {
                    return vec![offer];
                }
                // The word of caution outlasts the offer, which the action makes too.
                match self {
                    Self::EnUs => vec![
                        format!("{offer} · this limit may be an old one"),
                        format!("{offer} · may be old"),
                        "This limit may be an old one".to_owned(),
                    ],
                    Self::ZhCn => vec![
                        format!("{offer} · 这可能是以前的限额提示"),
                        format!("{offer} · 可能是以前的"),
                        "这可能是以前的限额提示".to_owned(),
                    ],
                }
            }
            (Self::EnUs, QuotaResumePhase::CalledOff) => {
                said(&["Won't resume: you called it off", "Won't resume"])
            }
            (Self::ZhCn, QuotaResumePhase::CalledOff) => said(&["不会继续：你取消了", "不会继续"]),
            (_, QuotaResumePhase::Stopped | QuotaResumePhase::Unknown) => {
                said(self.quota_resume_stop(resume.stop.unwrap_or(QuotaResumeStop::Unknown)))
            }
        }
    }

    /// What the resume sends, longest first.
    fn quota_resume_sends(self, resume: &QuotaResumeView, ellipsis: &str) -> Vec<String> {
        if resume.draft {
            return match self {
                Self::EnUs => ["will send what is in the input box", "will send your draft"],
                Self::ZhCn => ["会发送输入框中的内容", "会发送草稿"],
            }
            .map(str::to_owned)
            .to_vec();
        }
        let prompt = sanitize_terminal_text(&resume.prompt);
        let mut forms: Vec<String> = PROMPT_CELLS
            .iter()
            .map(|&cells| {
                let prompt = truncate_display(&prompt, cells, ellipsis);
                match self {
                    Self::EnUs => format!("will send: {prompt}"),
                    Self::ZhCn => format!("会发送：{prompt}"),
                }
            })
            .collect();
        forms.dedup();
        forms
    }

    const fn quota_resume_stop(self, stop: QuotaResumeStop) -> &'static [&'static str] {
        match (self, stop) {
            (Self::EnUs, QuotaResumeStop::MayBeOld) => {
                &["Won't resume: this limit may be an old one", "Won't resume"]
            }
            (Self::ZhCn, QuotaResumeStop::MayBeOld) => {
                &["不会继续：这可能是以前的限额提示", "不会继续"]
            }
            (Self::EnUs, QuotaResumeStop::NoTime) => {
                &["Won't resume: the notice gives no time", "Won't resume"]
            }
            (Self::ZhCn, QuotaResumeStop::NoTime) => &["不会继续：提示里没有恢复时间", "不会继续"],
            (Self::EnUs, QuotaResumeStop::TooFar) => {
                &["Won't resume: Orchbee waits 8 days at most", "Won't resume"]
            }
            (Self::ZhCn, QuotaResumeStop::TooFar) => &["不会继续：Orchbee 最多等 8 天", "不会继续"],
            (Self::EnUs, QuotaResumeStop::ClockChange) => &[
                "Won't resume: the clocks change at that time",
                "Won't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::ClockChange) => {
                &["不会继续：那时正好切换夏令时", "不会继续"]
            }
            (Self::EnUs, QuotaResumeStop::NoTimeZone) => &[
                "Won't resume: this machine's time zone isn't known",
                "Won't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::NoTimeZone) => {
                &["不会继续：不知道这台机器的时区", "不会继续"]
            }
            (Self::EnUs, QuotaResumeStop::PromptRemoved) => {
                &["Won't resume: the prompt was removed", "Won't resume"]
            }
            (Self::ZhCn, QuotaResumeStop::PromptRemoved) => {
                &["不会继续：提示词被删除了", "不会继续"]
            }
            (Self::EnUs, QuotaResumeStop::PersonInput) => &[
                "Won't resume: there was input here after the limit",
                "Won't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::PersonInput) => {
                &["不会继续：达到限额后这里有过输入", "不会继续"]
            }
            (Self::EnUs, QuotaResumeStop::PersonBusy) => &[
                "Couldn't resume: the terminal was in use",
                "Couldn't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::PersonBusy) => {
                &["没能继续：终端一直有人在用", "没能继续"]
            }
            (Self::EnUs, QuotaResumeStop::ScrolledAway) => &[
                "Couldn't resume: the conversation was scrolled up",
                "Couldn't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::ScrolledAway) => {
                &["没能继续：对话没有停在末尾", "没能继续"]
            }
            (Self::EnUs, QuotaResumeStop::NotSent) => &[
                "Couldn't resume: the prompt is typed but not sent",
                "Couldn't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::NotSent) => {
                &["没能继续：提示词已输入，但没有发送", "没能继续"]
            }
            (Self::EnUs, QuotaResumeStop::Unconfirmed) => &[
                "It may have been sent. Check, then try again.",
                "It may have been sent.",
            ],
            (Self::ZhCn, QuotaResumeStop::Unconfirmed) => {
                &["可能已经发送，请先看一下再重试。", "可能已经发送。"]
            }
            (Self::EnUs, QuotaResumeStop::HostTooOld) => &[
                "Couldn't resume: an older Orchbee started this terminal",
                "Couldn't resume",
            ],
            (Self::ZhCn, QuotaResumeStop::HostTooOld) => {
                &["没能继续：这个终端由旧版 Orchbee 启动", "没能继续"]
            }
            (Self::EnUs, QuotaResumeStop::NotReady | QuotaResumeStop::Unknown) => {
                &["Couldn't resume: Codex took no input", "Couldn't resume"]
            }
            (Self::ZhCn, QuotaResumeStop::NotReady | QuotaResumeStop::Unknown) => {
                &["没能继续：Codex 没有接收输入", "没能继续"]
            }
        }
    }

    /// The control beside `line`: with `ask` it has the Agent go on, else it calls that off.
    pub(crate) fn quota_resume_action(self, line: QuotaResumeLine<'_>, ask: bool) -> String {
        let time = line
            .time
            .filter(|_| line.resume.phase != QuotaResumePhase::Offered)
            .map(|time| self.quota_resume_time(time));
        match (self, ask, line.resume.due, time) {
            (Self::EnUs, false, ..) => "Don't resume".to_owned(),
            (Self::ZhCn, false, ..) => "不继续".to_owned(),
            (Self::EnUs, true, true, _) => "Resume now".to_owned(),
            (Self::ZhCn, true, true, _) => "现在继续".to_owned(),
            (Self::EnUs, true, false, Some(time)) => format!("Resume {time}"),
            (Self::ZhCn, true, false, Some(time)) => format!("{time} 继续"),
            (Self::EnUs, true, false, None) => "Resume then".to_owned(),
            (Self::ZhCn, true, false, None) => "届时继续".to_owned(),
        }
    }
}
