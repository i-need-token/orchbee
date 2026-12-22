//! Localized Agent diagnostic hints; does not collect diagnostic evidence.

use super::Locale;
use orchbee_agent_observation_protocol::{
    AgentIdentityGrade as Grade, AgentIdentityUnknownReason as Unknown,
    AgentIdentityUnsupportedReason as Unsupported, AgentProcessIdentity as Identity,
};

impl super::CliText {
    /// The Server's process identity result as one value: provider and grade, or the reason.
    pub(crate) fn cli_agent_identity(self, identity: Identity) -> String {
        let zh = self.locale == Locale::ZhCn;
        match identity {
            Identity::Agent { provider, grade } => {
                let provider = provider.native_provider_id();
                match (zh, grade) {
                    (false, Grade::Confirmed) => format!("{provider} Agent, confirmed"),
                    (false, Grade::Recognized) => format!("{provider} Agent, recognized"),
                    (true, Grade::Confirmed) => format!("{provider} Agent，已确认"),
                    (true, Grade::Recognized) => format!("{provider} Agent，已识别"),
                }
            }
            Identity::None if zh => "没有 Agent".to_owned(),
            Identity::None => "No Agent".to_owned(),
            Identity::Unknown(reason) if zh => format!("未知：{}", self.unknown_reason(reason)),
            Identity::Unknown(reason) => format!("Unknown: {}", self.unknown_reason(reason)),
            Identity::Unsupported(reason) if zh => {
                format!("不支持：{}", self.unsupported_reason(reason))
            }
            Identity::Unsupported(reason) => {
                format!("Unsupported: {}", self.unsupported_reason(reason))
            }
        }
    }

    const fn unknown_reason(self, reason: Unknown) -> &'static str {
        match (self.locale, reason) {
            (Locale::EnUs, Unknown::Settling) => "the Agent is still settling",
            (Locale::ZhCn, Unknown::Settling) => "Agent 尚未稳定",
            (Locale::EnUs, Unknown::SampleFailed) => "process sampling is failing",
            (Locale::ZhCn, Unknown::SampleFailed) => "进程采样持续失败",
            (Locale::EnUs, Unknown::SampleLimit) => "the process sample reached its limit",
            (Locale::ZhCn, Unknown::SampleLimit) => "进程采样达到上限",
            (Locale::EnUs, Unknown::CommandLineUnreadable) => "a command line is unreadable",
            (Locale::ZhCn, Unknown::CommandLineUnreadable) => "有命令行无法读取",
            (Locale::EnUs, Unknown::AmbiguousCandidates) => "several Agent candidates",
            (Locale::ZhCn, Unknown::AmbiguousCandidates) => "存在多个 Agent 候选",
            (Locale::EnUs, Unknown::UnclassifiedArguments) => "arguments are not classified",
            (Locale::ZhCn, Unknown::UnclassifiedArguments) => "参数无法分类",
            (Locale::EnUs, Unknown::UnverifiedProvenance) => "the install source is unverified",
            (Locale::ZhCn, Unknown::UnverifiedProvenance) => "安装来源未经验证",
            (Locale::EnUs, Unknown::DetachedConsole) => "the Agent is detached from the console",
            (Locale::ZhCn, Unknown::DetachedConsole) => "Agent 已脱离控制台",
        }
    }

    const fn unsupported_reason(self, reason: Unsupported) -> &'static str {
        match (self.locale, reason) {
            (Locale::EnUs, Unsupported::Platform) => "this platform",
            (Locale::ZhCn, Unsupported::Platform) => "当前平台",
            (Locale::EnUs, Unsupported::RemoteExecution) => "remote execution",
            (Locale::ZhCn, Unsupported::RemoteExecution) => "远程执行",
        }
    }

    pub(crate) fn cli_agent_runtime_hint(self, reason: &str) -> Option<&'static str> {
        match (self.locale, reason) {
            (Locale::EnUs, "agent-provider-unsupported") => Some(
                "Orchbee cannot recognize this Agent's program, so it types nothing into it. Run orchbee panel process-info to see what the terminal runs. To type anyway, run orchbee terminal send with --text, then again with --key enter.",
            ),
            (Locale::ZhCn, "agent-provider-unsupported") => Some(
                "Orchbee 无法识别此 Agent 的程序，因此不会向它输入。运行 orchbee panel process-info 可查看终端中运行的内容。如仍要输入，请先用 orchbee terminal send 的 --text 发送文字，再用 --key enter 发送一次。",
            ),
            (Locale::EnUs, "agent-not-running") => Some(
                "The terminal no longer contains the expected Agent. Inspect panel process-info and agent get before sending input.",
            ),
            (Locale::ZhCn, "agent-not-running") => {
                Some("终端中已找不到预期 Agent。发送前请检查 panel process-info 和 agent get。")
            }
            (Locale::EnUs, "agent-runtime-ambiguous") => Some(
                "Several Agent processes cannot be resolved to one foreground chain. Inspect panel process-info before sending input.",
            ),
            (Locale::ZhCn, "agent-runtime-ambiguous") => {
                Some("多个 Agent 进程无法确定为一条前台链。发送前请检查 panel process-info。")
            }
            (Locale::EnUs, "agent-identity-unknown") => Some(
                "Orchbee cannot tell for certain which Agent this terminal runs, so it types nothing into it now. Run orchbee panel process-info to see what the terminal runs. To type anyway, run orchbee terminal send with --text, then again with --key enter.",
            ),
            (Locale::ZhCn, "agent-identity-unknown") => Some(
                "Orchbee 目前无法确定此终端运行的是哪个 Agent，因此暂不输入。运行 orchbee panel process-info 可查看终端中运行的内容。如仍要输入，请先用 orchbee terminal send 的 --text 发送文字，再用 --key enter 发送一次。",
            ),
            (Locale::EnUs, "agent-provider-mismatch") => Some(
                "The running Agent differs from the selected session. Inspect panel process-info and select the intended Agent.",
            ),
            (Locale::ZhCn, "agent-provider-mismatch") => Some(
                "实际运行的 Agent 与所选会话不同。请检查 panel process-info 并重新选择目标 Agent。",
            ),
            (Locale::EnUs, "agent-binding-changed") => Some(
                "The Agent binding changed during preflight. Resolve the target again before sending input.",
            ),
            (Locale::ZhCn, "agent-binding-changed") => {
                Some("预检期间 Agent 绑定已变化。发送前请重新解析目标。")
            }
            _ => None,
        }
    }
}
