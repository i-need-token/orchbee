//! Localized projection labels and actionable complete-read/selector failures.
use super::{Locale, escape};
use crate::cli_outcome::{Failure, FailureKind};
use serde_json::Value;
impl super::CliText {
    pub(crate) fn cli_panel_table_headers(self) -> [&'static str; 6] {
        match self.locale {
            Locale::EnUs => ["#", "HANDLE", "TITLE", "AGENT", "STATE", "CWD"],
            Locale::ZhCn => ["#", "句柄", "标题", "Agent", "状态", "目录"],
        }
    }
    pub(crate) fn cli_projection_headers(self) -> [&'static str; 7] {
        match self.locale {
            Locale::EnUs => [
                "NAME",
                "HANDLE",
                "AGENT",
                "STATE",
                "MACHINE",
                "WORKSPACE",
                "CWD",
            ],
            Locale::ZhCn => ["名称", "句柄", "Agent", "状态", "机器", "工作区", "目录"],
        }
    }
    pub(crate) fn cli_projection_status(self, value: &str) -> &'static str {
        match (self.locale, value) {
            (Locale::EnUs, "idle") => "Idle",
            (Locale::EnUs, "working") => "Working",
            (Locale::EnUs, "blocked") => "Blocked",
            (Locale::EnUs, "done") => "Done",
            (Locale::EnUs, "error") => "Error",
            (Locale::EnUs, "ended") => "Ended",
            (Locale::EnUs, _) => "Unknown",
            (Locale::ZhCn, "idle") => "空闲",
            (Locale::ZhCn, "working") => "工作中",
            (Locale::ZhCn, "blocked") => "受阻",
            (Locale::ZhCn, "done") => "完成",
            (Locale::ZhCn, "error") => "错误",
            (Locale::ZhCn, "ended") => "已结束",
            (Locale::ZhCn, _) => "未知",
        }
    }
    pub(crate) fn cli_projection_failure(self, failure: &Failure) -> String {
        let reason = failure
            .details
            .as_ref()
            .and_then(|d| d.get("reason"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let message = match (self.locale, failure.kind, reason) {
            (Locale::EnUs | Locale::ZhCn, FailureKind::NotFound, _) => {
                return self.agent_not_found(failure);
            }
            (Locale::EnUs, FailureKind::Ambiguous, _) => {
                "More than one Agent matches. Name one of them by the panel: or terminal: handle below:"
            }
            (Locale::ZhCn, FailureKind::Ambiguous, _) => {
                "匹配到多个 Agent，请用下面的 panel: 或 terminal: 句柄指明其中一个："
            }
            (Locale::EnUs, _, "changed") => {
                "The Agent list changed while it was being read. Run the command again; orchbee agent list shows the current Agents."
            }
            (Locale::ZhCn, _, "changed") => {
                "读取期间 Agent 列表发生了变化。请重新运行该命令；orchbee agent list 可查看当前 Agent。"
            }
            (Locale::EnUs, _, "cursor-restart") => {
                "The Agent list changed or its cursor is obsolete. Restart with orchbee agent list without --cursor."
            }
            (Locale::ZhCn, _, "cursor-restart") => {
                "Agent 列表已变化或游标已失效。请运行不带 --cursor 的 orchbee agent list 重新列举。"
            }
            (Locale::EnUs, FailureKind::Cancelled, _) => "The Agent projection read was cancelled.",
            (Locale::ZhCn, FailureKind::Cancelled, _) => "Agent 投影读取已取消。",
            (Locale::EnUs, FailureKind::Timeout, _) => {
                "The complete Agent projection could not be read within 5 seconds."
            }
            (Locale::ZhCn, FailureKind::Timeout, _) => "未能在 5 秒内完整读取 Agent 投影。",
            (Locale::EnUs, FailureKind::OutputTooLarge, _) => {
                "The complete Agent projection exceeds its size limit; no partial list was returned."
            }
            (Locale::ZhCn, FailureKind::OutputTooLarge, _) => {
                "完整 Agent 投影超出大小限制，未返回部分列表。"
            }
            (Locale::EnUs, FailureKind::Denied, _) => {
                "The local session denied the Agent projection read."
            }
            (Locale::ZhCn, FailureKind::Denied, _) => "本地会话拒绝了 Agent 投影读取。",
            (Locale::EnUs, _, _) => {
                "A complete Agent projection is unavailable. Check orchbee status and run orchbee agent list again."
            }
            (Locale::ZhCn, _, _) => {
                "当前无法取得完整 Agent 投影。请检查 orchbee status 后重新运行 orchbee agent list。"
            }
        };
        format!("{message}\n{}", listed_agents(failure, "candidates"))
    }

    /// No running Agent answers to the target: what it names instead, and the Agents that run.
    fn agent_not_found(self, failure: &Failure) -> String {
        let detail = |key: &str| {
            failure
                .details
                .as_ref()
                .and_then(|details| details.get(key))
        };
        let target = detail("selector")
            .and_then(Value::as_str)
            .map(|selector| escape::unquoted(selector.strip_prefix('@').unwrap_or(selector)));
        let terminals = detail("terminals")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(escape::unquoted)
            .collect::<Vec<_>>()
            .join(", ");
        let running = listed_agents(failure, "running");
        let mut text = match (self.locale, target) {
            (Locale::EnUs, Some(target)) if terminals.is_empty() => {
                format!("No Agent here answers to {target}.")
            }
            (Locale::ZhCn, Some(target)) if terminals.is_empty() => {
                format!("这里没有名为 {target} 的 Agent。")
            }
            (Locale::EnUs, Some(target)) => {
                format!("No Agent runs in {terminals}, the terminal named {target}.")
            }
            (Locale::ZhCn, Some(target)) => {
                format!("名为 {target} 的终端 {terminals} 中没有 Agent 在运行。")
            }
            (Locale::EnUs, None) => "No Agent here matches the target.".to_owned(),
            (Locale::ZhCn, None) => "这里没有与目标匹配的 Agent。".to_owned(),
        };
        text.push_str(match (self.locale, running.is_empty()) {
            (Locale::EnUs, true) => " No Agent runs in this Session.\n",
            (Locale::ZhCn, true) => "此会话中没有正在运行的 Agent。\n",
            (Locale::EnUs, false) => " Running Agents:\n",
            (Locale::ZhCn, false) => "正在运行的 Agent：\n",
        });
        text.push_str(&running);
        text
    }
}

/// The Agents a failure lists under `key`, one a line: first what targets it, then what tells it
/// from the others. An ambiguous name targets none of its holders, so their handles go first.
fn listed_agents(failure: &Failure, key: &str) -> String {
    let agents = failure
        .details
        .as_ref()
        .and_then(|details| details.get(key))
        .and_then(Value::as_array);
    let mut text = String::new();
    for agent in agents.into_iter().flatten() {
        let part = |key: &str| agent.get(key).and_then(Value::as_str).map(escape::unquoted);
        let (name, handle) = (part("name"), part("handle"));
        let (first, second) = if key == "running" && name.is_some() {
            (name, handle)
        } else {
            (handle, name)
        };
        let Some(first) = first.or_else(|| part("sessionId")) else {
            continue;
        };
        let rest = [second, part("provider"), part("status")]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(", ");
        text.push_str(&format!("  {first}  ({rest})\n"));
    }
    text
}
