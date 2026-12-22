//! Localized Agent prompt admission and acknowledgement feedback; does not submit prompts.

use super::Locale;

impl super::CliText {
    /// Names the terminal by the handle a person targets it with.
    pub(crate) fn cli_terminal_prompt_submitted(
        self,
        handle: Option<&str>,
        matched: bool,
    ) -> String {
        let target = match (self.locale, handle) {
            (Locale::EnUs, Some(handle)) => handle.to_owned(),
            (Locale::EnUs, None) => "the Agent terminal".to_owned(),
            (Locale::ZhCn, Some(handle)) => format!(" {handle} "),
            (Locale::ZhCn, None) => "Agent 终端".to_owned(),
        };
        match (self.locale, matched) {
            (Locale::EnUs, false) => format!("Prompt submitted to {target}.\n"),
            (Locale::EnUs, true) => {
                format!("Prompt submitted to {target}; wait conditions matched.\n")
            }
            (Locale::ZhCn, false) => format!("提示词已提交至{target}。\n"),
            (Locale::ZhCn, true) => format!("提示词已提交至{target}；等待条件已满足。\n"),
        }
    }

    /// What an Agent that prompted another one should know: how to be answered.
    pub(crate) fn cli_prompt_names_no_sender(self) -> &'static str {
        match self.locale {
            Locale::EnUs => {
                "It reads this as the user's own words. To say that you wrote it and get an answer back, use 'orchbee agent send' instead.\n"
            }
            Locale::ZhCn => {
                "对方会把它当作用户自己说的话。要让它知道是你写的并回复你，请改用 'orchbee agent send'。\n"
            }
        }
    }

    pub(crate) fn cli_prompt_submitted(self, session: &str, matched: bool) -> String {
        match (self.locale, matched) {
            (Locale::EnUs, false) => {
                format!("Prompt input delivered to the terminal for Agent {session}.\n")
            }
            (Locale::EnUs, true) => format!(
                "Prompt input delivered to the terminal for Agent {session}; a wait condition matched.\n"
            ),
            (Locale::ZhCn, false) => format!("提示输入已送达 Agent {session} 的终端。\n"),
            (Locale::ZhCn, true) => {
                format!("提示输入已送达 Agent {session} 的终端，等待条件已匹配。\n")
            }
        }
    }

    pub(crate) fn cli_prompt_hint(self, reason: &str) -> Option<&'static str> {
        match (self.locale, reason) {
            (Locale::EnUs, "agent-launch-pending") => Some(
                "The Agent is still starting. Use 'orchbee agent send', which waits until it can take the text.",
            ),
            (Locale::ZhCn, "agent-launch-pending") => {
                Some("Agent 仍在启动。请改用 'orchbee agent send'，它会等到 Agent 能接收文字。")
            }
            (Locale::EnUs, "agent-blocked") => Some(
                "Agent needs attention. Resolve its pending request before submitting a prompt.",
            ),
            (Locale::ZhCn, "agent-blocked") => Some("Agent 需要处理待决请求。处理后再提交提示。"),
            (Locale::EnUs, "agent-not-ready") => Some(
                "Agent state is not fresh and known. Inspect agent get --format json before submitting.",
            ),
            (Locale::ZhCn, "agent-not-ready") => {
                Some("Agent 状态不够新鲜或仍未知。提交前请检查 agent get --format json。")
            }
            (Locale::EnUs, "prompt-stalled" | "effect-deadline") => Some(
                "Input was accepted but no new Agent activity was observed. Inspect the terminal; do not blindly resend.",
            ),
            (Locale::ZhCn, "prompt-stalled" | "effect-deadline") => {
                Some("输入已接受，但尚未观察到新的 Agent 活动。请检查终端，不要盲目重发。")
            }
            (Locale::EnUs, "client-read-failed") => Some(
                "The selected Client could not be read. Inspect the failure and any retained input receipt before retrying.",
            ),
            (Locale::ZhCn, "client-read-failed") => {
                Some("无法读取所选客户端。重试前请检查失败信息及保留的输入回执。")
            }
            _ => None,
        }
    }
}
