//! Localized Agent observations and command help; does not reinterpret Agent state.

use super::Locale;
use crate::cli_outcome::Failure;

pub(super) const HELP_AGENT_LIST_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent list [--include-ended] [--limit <n>] [--cursor <c>] [--client <id>] [--format text|json]",
        "List the Agents of this Session, on every machine. NAME is the title of an\nAgent's terminal and HANDLE its address; the other Agent commands take either\none. '*' marks the Agent this command runs in. MACHINE appears when an Agent\nruns on another machine.\n\n'--include-ended' adds ended sessions. '--limit' selects 1-100 rows per page\n(default 50) and '--cursor' goes on after the page that printed it; when the\nlist has changed since, start again without it. '--client' adds what that\nClient has shown of each Agent. JSON uses orchbee.agent.list v1.",
    );

pub(super) const HELP_AGENT_LIST_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent list [--include-ended] [--limit <n>] [--cursor <c>] [--client <id>] [--format text|json]",
        "列出本会话在所有机器上的 Agent。“名称”是 Agent 所在终端的标题，“句柄”是它的地址，其他 Agent 命令两者都接受。“*” 标出运行本命令的 Agent。有 Agent 运行在别的机器上时，才会显示“机器”一列。\n\n'--include-ended' 加上已结束的会话。'--limit' 设置每页 1-100 条（默认 50），'--cursor' 从输出它的那一页之后继续；列表在此期间有变化时，请去掉它重新开始。'--client' 加上该客户端显示过的 Agent 状态。JSON 使用 orchbee.agent.list v1。",
    );

pub(super) const HELP_AGENT_GET_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent get (<agent> | --panel <panel> | --terminal <terminal>) [--client <id>] [--format text|json]",
        "Show one Agent: its state, program, working directory and terminal, and how\nthe state was derived. JSON uses orchbee.agent.get v1: 'agent' carries\nprovider, status, source, placement and cwd; 'inspection' carries\nfacet-specific detail; 'explanation' (a canonical session's status basis,\nfreshness meaning and capability ceiling) or 'detection' (a terminal Agent's\nrule evaluation) says how the status was derived, and the other is null.\n'--client' adds what that Client has shown, without changing the status.",
    );

pub(super) const HELP_AGENT_GET_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent get (<agent> | --panel <panel> | --terminal <terminal>) [--client <id>] [--format text|json]",
        "显示一个 Agent：它的状态、程序、工作目录和终端，以及状态如何得出。JSON 使用 orchbee.agent.get v1：'agent' 携带提供方、状态、来源、位置和 cwd；'inspection' 携带分面详情；'explanation'（规范会话的状态依据、新鲜度含义和能力上限）或 'detection'（终端 Agent 的规则评估）说明状态如何得出，另一项为 null。'--client' 加上该客户端显示过的内容，不改变状态。",
    );

pub(super) const HELP_AGENT_PROMPT_WINDOWS_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent prompt (<agent> | --panel <panel> | --terminal <terminal>) <text> [--wait] [--until <condition>]... [--timeout <ms> | --forever] [--client <id>] [--format text|json]",
        "Type a prompt into one running Agent exactly as written, slash commands\nincluded, and submit it. It does not tell the Agent who writes; 'agent send'\ndoes. '--wait' then waits for the Agent's next state; '--until', '--timeout'\nand '--forever' require it. An Agent that asks a\nquestion refuses a prompt: read the question with 'agent read' and answer it\nwith 'agent send-keys'. Where delivery is uncertain, look at the terminal\nbefore sending again.",
    );

pub(super) const HELP_AGENT_PROMPT_WINDOWS_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent prompt (<agent> | --panel <panel> | --terminal <terminal>) <text> [--wait] [--until <condition>]... [--timeout <ms> | --forever] [--client <id>] [--format text|json]",
        "把提示词原样输入一个运行中的 Agent 并提交，斜杠命令也一样。它不会告诉对方是谁写的；'agent send' 会。'--wait' 会接着等待该 Agent 的下一个状态；'--until'、'--timeout' 和 '--forever' 需与它同用。Agent 正在提问时会拒绝提示词：先用 'agent read' 查看问题，再用 'agent send-keys' 回答。投递结果不确定时，重发前先查看终端。",
    );

pub(super) const HELP_AGENT_SEND_KEYS_WINDOWS_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent send-keys (<agent> | --panel <panel> | --terminal <terminal>) <key>... [--format text|json]",
        "Send 1..64 keys or combinations (enter, down, ctrl+c, alt+left, ctrl+shift+a)\nto one running Agent, for example to answer a question it asks. JSON uses\norchbee.terminal.send. Input whose delivery is uncertain is never sent again.",
    );

pub(super) const HELP_AGENT_SEND_KEYS_WINDOWS_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent send-keys (<agent> | --panel <panel> | --terminal <terminal>) <key>... [--format text|json]",
        "向一个运行中的 Agent 发送 1..64 个按键或组合（enter、down、ctrl+c、alt+left、ctrl+shift+a），例如用来回答它的提问。JSON 使用 orchbee.terminal.send。投递结果不确定的输入不会重发。",
    );

pub(super) const HELP_AGENT_WAIT_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent wait (<agent> | --panel <panel> | --terminal <terminal>) [--client <id>] [--until <condition>]... [--after-revision <n>] [--timeout <ms> | --forever] [--format text|json]",
        "Wait on one pinned Agent, using current samples and retained change pages.\nDefaults to idle, done, blocked with no total timeout. Matching change-page\nevidence is retained. --timeout\nsets 1-86400000 ms (one day) for the entire operation; --forever is an explicit synonym\nfor no total timeout and conflicts with --timeout. Each read is bounded to\nfive seconds. Ctrl+C ends the wait. An Orchbee update does not: the wait looks for\nthe same Agent for up to a minute and goes on from the state it shows then. A state\nthat came and went meanwhile is not reported.\nConditions: blocked, done, needs-attention, failed, succeeded, canceled,\ninterrupted, working, idle, unknown, ended, fresh, stale, disconnected.\nStatus conditions require fresh observations. blocked means needs-attention;\ndone means succeeded/failed/canceled/interrupted, without Client unseen state;\nidle means at rest at its prompt, after a finished turn too.\n--after-revision is a Session-wide revision threshold, not a turn identity.\nTransient matching changes remain evidence even if the latest state differs.\nJSON v1 separates nullable matchedChange from the current\nsession/revision; --client adds the separate Client projection in v1. Lost\nhistory or a foreign cursor fails explicitly. An ended session without a match\nis rejected. Client unseen state is sampled and never changes canonical status.\nThe Agent is found once, before the wait; the wait then follows that Agent's\nterminal.",
    );

pub(super) const HELP_AGENT_WAIT_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent wait (<agent> | --panel <panel> | --terminal <terminal>) [--client <id>] [--until <条件>]... [--after-revision <n>] [--timeout <毫秒> | --forever] [--format text|json]",
        "固定一个 Agent，结合当前样本和保留变更页等待。\n默认 idle、done、blocked，无总超时；保留变更页中的命中证据。--timeout 设置整个操作的\n1-86400000 毫秒（一天）期限；--forever 是无总超时的显式同义选项，与 --timeout 互斥。每次读取最多五秒；Ctrl+C 结束等待。更新 Orchbee 不会中断等待：等待最多用一分钟重新寻找同一个 Agent，再从它当时的状态继续；更新期间短暂出现过的状态不会报告。\n条件：blocked、done、needs-attention、failed、succeeded、canceled、\ninterrupted、working、idle、unknown、ended、fresh、stale、disconnected。状态条件要求 fresh；blocked 表示 needs-attention；done 表示\nsucceeded/failed/canceled/interrupted，不合并客户端未看见状态；idle 表示停在输入框前，刚完成一轮也算。\n--after-revision 是全局修订门槛，不代表回合身份。即使最新状态不同，短暂命中的变更仍作为证据返回。JSON v1 将可空 matchedChange 与当前 session/revision 分开；使用 --client 时在 v1 增加独立客户端投影。历史丢失或外部游标明确失败；会话已结束且没有条件命中时拒绝。客户端未看见状态仅为采样，不改变规范状态。Agent 只在等待开始前查找一次，之后一直跟随它的终端。",
    );

pub(super) const HELP_AGENT_ATTACH_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent attach (<agent> | --panel <panel> | --terminal <terminal>) [--takeover] [--timeout ms] [--mouse on|off] [--format text|json]",
        "Open one running Agent's terminal in this one, as 'terminal attach' does.\nNothing is focused or started. Ctrl+b q detaches; Ctrl+C reaches the Agent.\nStandard input and output must be terminals. There is no total timeout by\ndefault, and the mouse is on. See help terminal attach for takeover, timeout,\ncleanup and input.",
    );

pub(super) const HELP_AGENT_ATTACH_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent attach (<agent> | --panel <panel> | --terminal <terminal>) [--takeover] [--timeout ms] [--mouse on|off] [--format text|json]",
        "在当前终端中打开一个运行中 Agent 的终端，与 'terminal attach' 相同。不聚焦也不启动任何内容。Ctrl+b q 脱离，Ctrl+C 会送达 Agent。标准输入和输出都必须是终端。默认不限总时长、启用鼠标。接管、超时、清理和输入说明见 help terminal attach。",
    );

pub(super) const HELP_AGENT_OUTPUT_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent read (<agent>|--panel <panel>|--terminal <terminal>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--plain|--ansi] [--format text|json]",
        "Read an Agent's terminal without typing into it, focusing it or resizing it.\nThe default source, recent, is the last 80 rows of history and screen;\n'--lines' sets another number and stops at 1000. visible is the screen alone;\nrecent-unwrapped joins rows the terminal wrapped; detection is the part of the\nscreen Orchbee reads the Agent's state from. '--plain' prints the text alone\nand conflicts with '--format json'; '--ansi' keeps colors. JSON uses\norchbee.terminal.output v1. The output cursor, which may be null, is where\n'terminal wait-output --after' can start; it does not mark the end of a\ncommand.",
    );

pub(super) const HELP_AGENT_OUTPUT_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee agent read (<agent>|--panel <panel>|--terminal <terminal>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--plain|--ansi] [--format text|json]",
        "读取 Agent 的终端内容，不输入、不聚焦，也不改变尺寸。默认来源 recent 是历史与屏幕的最后 80 行；'--lines' 可改行数，最多 1000。visible 只含屏幕；recent-unwrapped 会合并终端自动折行的内容；detection 是 Orchbee 用来判断 Agent 状态的那部分屏幕。'--plain' 只输出文本，不能与 '--format json' 同用；'--ansi' 保留颜色。JSON 使用 orchbee.terminal.output v1。输出游标可能为空，可作为 'terminal wait-output --after' 的起点，不表示命令已结束。",
    );

impl super::CliText {
    // ---- agent read rendering ------------------------------------------------

    /// The notice printed instead of an empty agent table.
    pub(crate) const fn cli_agent_empty(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "No agent sessions.\n",
            Locale::ZhCn => "没有 Agent 会话。\n",
        }
    }

    /// The pagination line emitted after a non-exhaustive agent page.
    pub(crate) fn cli_agent_next_cursor(self, cursor: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("More sessions exist; continue with --cursor {cursor}\n"),
            Locale::ZhCn => format!("还有更多会话；使用 --cursor {cursor} 继续\n"),
        }
    }

    /// The single line `agent wait` prints on a match: session identity,
    /// the matched condition names in requested order, the satisfying
    /// revision, and the honest elapsed milliseconds — identical field
    /// order in both locales.
    pub(crate) fn cli_agent_wait_matched(
        self,
        session_id: &str,
        conditions: &str,
        revision: u64,
        elapsed_ms: u64,
    ) -> String {
        match self.locale {
            Locale::EnUs => format!(
                "session {session_id} matched {conditions} at revision {revision} after {elapsed_ms}ms\n"
            ),
            Locale::ZhCn => format!(
                "会话 {session_id} 命中 {conditions}（revision {revision}，用时 {elapsed_ms}ms）\n"
            ),
        }
    }

    /// Physical matches name the terminal by the handle a person targets it
    /// with and a semantic sequence, without a canonical session.
    pub(crate) fn cli_agent_terminal_wait_matched(
        self,
        handle: Option<&str>,
        conditions: &str,
        sequence: u64,
        elapsed_ms: u64,
    ) -> String {
        match (self.locale, handle) {
            (Locale::EnUs, Some(handle)) => format!(
                "{handle} matched {conditions} at state sequence {sequence} after {elapsed_ms}ms\n"
            ),
            (Locale::EnUs, None) => format!(
                "The Agent terminal matched {conditions} at state sequence {sequence} after {elapsed_ms}ms\n"
            ),
            (Locale::ZhCn, Some(handle)) => {
                format!("{handle} 命中 {conditions}（状态序号 {sequence}，用时 {elapsed_ms}ms）\n")
            }
            (Locale::ZhCn, None) => {
                format!("Agent 终端命中 {conditions}（状态序号 {sequence}，用时 {elapsed_ms}ms）\n")
            }
        }
    }

    pub(crate) fn cli_agent_seen(self, seen: Option<bool>) -> &'static str {
        match (self.locale, seen) {
            (Locale::EnUs, Some(true)) => "seen",
            (Locale::EnUs, Some(false)) => "unseen",
            (Locale::EnUs, None) => "unknown",
            (Locale::ZhCn, Some(true)) => "已读",
            (Locale::ZhCn, Some(false)) => "未读",
            (Locale::ZhCn, None) => "未知",
        }
    }

    pub(crate) fn cli_agent_client_status(self, status: Option<&str>) -> &'static str {
        match (self.locale, status) {
            (Locale::ZhCn, Some("idle")) => "空闲",
            (Locale::ZhCn, Some("done")) => "待查看",
            (Locale::ZhCn, Some("working")) => "工作中",
            (Locale::ZhCn, Some("blocked")) => "等待处理",
            (Locale::ZhCn, Some("ended")) => "已结束",
            (Locale::ZhCn, Some("stale")) => "已过期",
            (Locale::ZhCn, Some("disconnected")) => "已断开",
            (Locale::ZhCn, _) => "未知",
            (Locale::EnUs, Some("idle")) => "idle",
            (Locale::EnUs, Some("done")) => "done",
            (Locale::EnUs, Some("working")) => "working",
            (Locale::EnUs, Some("blocked")) => "blocked",
            (Locale::EnUs, Some("ended")) => "ended",
            (Locale::EnUs, Some("stale")) => "stale",
            (Locale::EnUs, Some("disconnected")) => "disconnected",
            (Locale::EnUs, _) => "unknown",
        }
    }

    pub(crate) fn cli_agent_management(
        self,
        state: &orchbee_agent_observation_protocol::AgentManagement,
    ) -> String {
        use orchbee_agent_observation_protocol::AgentManagement;
        match (self.locale, state) {
            (Locale::EnUs, AgentManagement::Unmanaged {}) => "Managed startup: unmanaged\n".into(),
            (Locale::EnUs, AgentManagement::Pending { blocked, .. }) => format!(
                "Managed startup: {}\n",
                if *blocked { "blocked" } else { "pending" }
            ),
            (Locale::EnUs, AgentManagement::Active { .. }) => {
                "Managed startup: interactive readiness confirmed\n".into()
            }
            (Locale::ZhCn, AgentManagement::Unmanaged {}) => "托管启动：非托管\n".into(),
            (Locale::ZhCn, AgentManagement::Pending { blocked, .. }) => format!(
                "托管启动：{}\n",
                if *blocked {
                    "等待处理"
                } else {
                    "启动中"
                }
            ),
            (Locale::ZhCn, AgentManagement::Active { .. }) => "托管启动：已确认交互就绪\n".into(),
        }
    }

    pub(crate) fn cli_agent_runtime(self, ready: Option<bool>, reason: Option<&str>) -> String {
        match (self.locale, ready) {
            (Locale::EnUs, Some(true)) => "Prompt preflight: ready at this observation\n".into(),
            (Locale::EnUs, Some(false)) => {
                "Prompt preflight: not ready at this observation\n".into()
            }
            (Locale::ZhCn, Some(true)) => "提示提交预检：此次观察已就绪\n".into(),
            (Locale::ZhCn, Some(false)) => "提示提交预检：此次观察未就绪\n".into(),
            (Locale::EnUs, None) => format!(
                "Agent runtime unavailable: {}\n",
                reason.unwrap_or("unknown")
            ),
            (Locale::ZhCn, None) => {
                format!("Agent 运行时不可用：{}\n", reason.unwrap_or("unknown"))
            }
        }
    }

    pub(crate) fn cli_agent_client_view(
        self,
        view: &crate::cli_outcome::AgentClientViewDoc,
    ) -> String {
        let (seen, focused, status) = match self.locale {
            Locale::EnUs => (
                match view.seen {
                    Some(true) => "yes",
                    Some(false) => "no",
                    None => "unknown",
                },
                if view.focused { "yes" } else { "no" },
                view.status.unwrap_or("not-observed"),
            ),
            Locale::ZhCn => (
                match view.seen {
                    Some(true) => "是",
                    Some(false) => "否",
                    None => "未知",
                },
                if view.focused { "是" } else { "否" },
                view.status.unwrap_or("尚未观察"),
            ),
        };
        match self.locale {
            Locale::EnUs => format!(
                "Client {}: status {status}; seen {seen}; focused {focused}\n",
                view.client_id
            ),
            Locale::ZhCn => format!(
                "客户端 {}：状态 {status}；已看见 {seen}；聚焦 {focused}\n",
                view.client_id
            ),
        }
    }

    /// The localized text form of one semantic Agent status, including its
    /// structured payload (attention count, active activity, activity hint).
    pub(crate) fn cli_agent_status(
        self,
        status: &orchbee_agent_observation_protocol::AgentSemanticStatus,
    ) -> String {
        use orchbee_agent_observation_protocol::AgentSemanticStatus;
        match status {
            AgentSemanticStatus::NeedsAttention { count } => match self.locale {
                Locale::EnUs => format!("needs attention ({} pending)", count.value()),
                Locale::ZhCn => format!("需要注意（{} 项待处理）", count.value()),
            },
            AgentSemanticStatus::Failed {} => match self.locale {
                Locale::EnUs => "failed".to_owned(),
                Locale::ZhCn => "失败".to_owned(),
            },
            AgentSemanticStatus::Succeeded {} => match self.locale {
                Locale::EnUs => "succeeded".to_owned(),
                Locale::ZhCn => "成功".to_owned(),
            },
            AgentSemanticStatus::Canceled {} => match self.locale {
                Locale::EnUs => "canceled".to_owned(),
                Locale::ZhCn => "已取消".to_owned(),
            },
            AgentSemanticStatus::Interrupted {} => match self.locale {
                Locale::EnUs => "interrupted".to_owned(),
                Locale::ZhCn => "已中断".to_owned(),
            },
            AgentSemanticStatus::Working { activity, phase } => {
                let phase_text = self.cli_agent_phase(*phase);
                match activity {
                    Some(activity) => {
                        format!("{} ({})", phase_text, self.cli_agent_activity(*activity))
                    }
                    None => phase_text.to_owned(),
                }
            }
            AgentSemanticStatus::Idle {} => match self.locale {
                Locale::EnUs => "idle".to_owned(),
                Locale::ZhCn => "空闲".to_owned(),
            },
            AgentSemanticStatus::Unknown { activity_hint } => match (self.locale, activity_hint) {
                (Locale::EnUs, Some(activity)) => {
                    format!("unknown (hint: {})", self.cli_agent_activity(*activity))
                }
                (Locale::ZhCn, Some(activity)) => {
                    format!("未知（提示：{}）", self.cli_agent_activity(*activity))
                }
                (Locale::EnUs, None) => "unknown".to_owned(),
                (Locale::ZhCn, None) => "未知".to_owned(),
            },
            AgentSemanticStatus::Ended {} => match self.locale {
                Locale::EnUs => "ended".to_owned(),
                Locale::ZhCn => "已结束".to_owned(),
            },
        }
    }

    pub(crate) const fn cli_agent_activity(
        self,
        activity: orchbee_agent_observation_protocol::AgentActivity,
    ) -> &'static str {
        use orchbee_agent_observation_protocol::AgentActivity;
        match (self.locale, activity) {
            (Locale::EnUs, AgentActivity::Thinking) => "thinking",
            (Locale::EnUs, AgentActivity::Tool) => "tool",
            (Locale::EnUs, AgentActivity::Editing) => "editing",
            (Locale::EnUs, AgentActivity::Command) => "command",
            (Locale::EnUs, AgentActivity::Subagent) => "subagent",
            (Locale::EnUs, AgentActivity::Compacting) => "compacting",
            (Locale::EnUs, AgentActivity::Retrying) => "retrying",
            (Locale::EnUs, AgentActivity::Other) => "other",
            (Locale::ZhCn, AgentActivity::Thinking) => "思考中",
            (Locale::ZhCn, AgentActivity::Tool) => "工具调用",
            (Locale::ZhCn, AgentActivity::Editing) => "编辑中",
            (Locale::ZhCn, AgentActivity::Command) => "命令执行",
            (Locale::ZhCn, AgentActivity::Subagent) => "子代理",
            (Locale::ZhCn, AgentActivity::Compacting) => "压缩中",
            (Locale::ZhCn, AgentActivity::Retrying) => "重试中",
            (Locale::ZhCn, AgentActivity::Other) => "其他",
        }
    }

    pub(crate) const fn cli_agent_phase(
        self,
        phase: orchbee_agent_observation_protocol::AgentTurnPhase,
    ) -> &'static str {
        use orchbee_agent_observation_protocol::AgentTurnPhase;
        match (self.locale, phase) {
            (Locale::EnUs, AgentTurnPhase::Queued) => "queued",
            (Locale::EnUs, AgentTurnPhase::Working) => "working",
            (Locale::EnUs, AgentTurnPhase::WaitingExternal) => "waiting-external",
            (Locale::ZhCn, AgentTurnPhase::Queued) => "排队中",
            (Locale::ZhCn, AgentTurnPhase::Working) => "工作中",
            (Locale::ZhCn, AgentTurnPhase::WaitingExternal) => "等待外部",
        }
    }

    pub(crate) const fn cli_agent_lifecycle(
        self,
        lifecycle: orchbee_agent_observation_protocol::AgentLifecycle,
    ) -> &'static str {
        use orchbee_agent_observation_protocol::AgentLifecycle;
        match (self.locale, lifecycle) {
            (Locale::EnUs, AgentLifecycle::Live) => "live",
            (Locale::EnUs, AgentLifecycle::Ended) => "ended",
            (Locale::ZhCn, AgentLifecycle::Live) => "存活",
            (Locale::ZhCn, AgentLifecycle::Ended) => "已结束",
        }
    }

    pub(crate) const fn cli_agent_attention_kind(
        self,
        kind: orchbee_agent_observation_protocol::AgentAttentionKind,
    ) -> &'static str {
        use orchbee_agent_observation_protocol::AgentAttentionKind;
        match (self.locale, kind) {
            (Locale::EnUs, AgentAttentionKind::Question) => "question",
            (Locale::EnUs, AgentAttentionKind::Approval) => "approval",
            (Locale::EnUs, AgentAttentionKind::Authentication) => "authentication",
            (Locale::EnUs, AgentAttentionKind::Unclassified) => "unclassified",
            (Locale::ZhCn, AgentAttentionKind::Question) => "提问",
            (Locale::ZhCn, AgentAttentionKind::Approval) => "审批",
            (Locale::ZhCn, AgentAttentionKind::Authentication) => "认证",
            (Locale::ZhCn, AgentAttentionKind::Unclassified) => "未分类",
        }
    }

    pub(crate) const fn cli_agent_outcome_kind(
        self,
        kind: orchbee_agent_observation_protocol::AgentTurnOutcomeKind,
    ) -> &'static str {
        use orchbee_agent_observation_protocol::AgentTurnOutcomeKind;
        match (self.locale, kind) {
            (Locale::EnUs, AgentTurnOutcomeKind::Succeeded) => "succeeded",
            (Locale::EnUs, AgentTurnOutcomeKind::Failed) => "failed",
            (Locale::EnUs, AgentTurnOutcomeKind::Canceled) => "canceled",
            (Locale::EnUs, AgentTurnOutcomeKind::Interrupted) => "interrupted",
            (Locale::ZhCn, AgentTurnOutcomeKind::Succeeded) => "成功",
            (Locale::ZhCn, AgentTurnOutcomeKind::Failed) => "失败",
            (Locale::ZhCn, AgentTurnOutcomeKind::Canceled) => "已取消",
            (Locale::ZhCn, AgentTurnOutcomeKind::Interrupted) => "已中断",
        }
    }

    /// The stderr diagnostic for a post-admission Agent read failure: every
    /// kind names the operation's own stage, and `not-found` echoes the
    /// escaped session identity instead of a resource/target pair.
    pub(super) fn cli_agent_failure(self, failure: &Failure) -> String {
        use crate::cli_outcome::FailureKind;
        match failure.kind {
            FailureKind::NotFound => {
                let session = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("sessionId"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                let escaped = crate::cli_text::escape::quoted(session);
                let refusal = match self.locale {
                    Locale::EnUs => format!("No agent session matches {escaped}."),
                    Locale::ZhCn => format!("没有与 {escaped} 匹配的 Agent 会话。"),
                };
                self.cli_with_list_hint(&refusal, "orchbee agent list")
            }
            FailureKind::Denied => match self.locale {
                Locale::EnUs => "The local session denied the agent read.\n".to_owned(),
                Locale::ZhCn => "本地会话拒绝了本次 Agent 读取。\n".to_owned(),
            },
            FailureKind::Rejected => {
                let stage = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("stage"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                let reason = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("reason"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                if stage == "agent-terminal" {
                    return match (self.locale, reason) {
                        (Locale::EnUs, "history-lost" | "cursor-invalid" | "revision-ahead") => {
                            format!(
                                "The terminal Agent observation rejected the cursor or fence ({reason}).\n"
                            )
                        }
                        (Locale::ZhCn, "history-lost" | "cursor-invalid" | "revision-ahead") => {
                            format!("终端 Agent 观测拒绝了游标或栅栏（{reason}）。\n")
                        }
                        (Locale::EnUs, "canonical-condition-required") => {
                            "This wait condition requires a canonical Agent session.\n".to_owned()
                        }
                        (Locale::ZhCn, "canonical-condition-required") => {
                            "该等待条件需要规范的 Agent 会话。\n".to_owned()
                        }
                        (Locale::EnUs, _) => {
                            format!("The terminal Agent rejected the request ({reason}).\n")
                        }
                        (Locale::ZhCn, _) => {
                            format!("终端 Agent 拒绝了请求（{reason}）。\n")
                        }
                    };
                }
                match self.locale {
                    Locale::EnUs => {
                        format!("The local session rejected the agent list cursor ({reason}).\n")
                    }
                    Locale::ZhCn => {
                        format!("本地会话拒绝了该 Agent 列表游标（{reason}）。\n")
                    }
                }
            }
            FailureKind::ServiceUnavailable => match self.locale {
                Locale::EnUs => {
                    "The agent observation runtime is unavailable right now.\n".to_owned()
                }
                Locale::ZhCn => "Agent 观察运行时当前不可用。\n".to_owned(),
            },
            FailureKind::Timeout => self.cli_agent_timeout(failure),
            FailureKind::TransportLoss => match self.locale {
                Locale::EnUs => {
                    "The connection to the local session was lost during the agent read.\n"
                        .to_owned()
                }
                Locale::ZhCn => "与本地会话的连接在 Agent 读取期间中断。\n".to_owned(),
            },
            FailureKind::Cancelled => match self.locale {
                Locale::EnUs => "The agent read was cancelled.\n".to_owned(),
                Locale::ZhCn => "Agent 读取已被取消。\n".to_owned(),
            },
            FailureKind::ProtocolInvalid => match self.locale {
                Locale::EnUs => {
                    "The local session answered the agent read with an invalid protocol response.\n"
                        .to_owned()
                }
                Locale::ZhCn => "本地会话对本次 Agent 读取返回了无效的协议响应。\n".to_owned(),
            },
            _ => match self.locale {
                Locale::EnUs => {
                    "The CLI hit an internal failure during the agent read; no data was written.\n"
                        .to_owned()
                }
                Locale::ZhCn => "CLI 在 Agent 读取期间发生内部错误；未写出任何数据。\n".to_owned(),
            },
        }
    }

    /// An expired Agent read or wait names the deadline that actually ended
    /// it and, for a wait, the states it was waiting for.
    pub(super) fn cli_agent_timeout(self, failure: &Failure) -> String {
        let detail = |name: &str| failure.details.as_ref().and_then(|d| d.get(name));
        let timeout_ms = detail("timeoutMs").and_then(serde_json::Value::as_u64);
        let Some(wait) = failure.waited() else {
            let limit = self.cli_duration(timeout_ms.unwrap_or(5_000));
            return match self.locale {
                Locale::EnUs => {
                    format!("The agent read did not finish within its {limit} limit.\n")
                }
                Locale::ZhCn => format!("Agent 读取未能在 {limit} 时限内完成。\n"),
            };
        };
        let separator = match self.locale {
            Locale::EnUs => ", ",
            Locale::ZhCn => "、",
        };
        let until = wait
            .until
            .iter()
            .map(|condition| condition.as_str())
            .collect::<Vec<_>>()
            .join(separator);
        let reason = detail("reason").and_then(serde_json::Value::as_str);
        match (wait.step_budget_ms, timeout_ms) {
            // The activity gate after a prompt: `agent prompt` names it
            // `prompt-stalled` for a session and `effect-deadline` for a
            // terminal-bound Agent.
            (Some(budget), _) if matches!(reason, Some("effect-deadline" | "prompt-stalled")) => {
                let budget = self.cli_duration(budget);
                match self.locale {
                    Locale::EnUs => format!(
                        "The agent did not start working within {budget} of the prompt, so the wait for {until} ended there.\n"
                    ),
                    Locale::ZhCn => format!(
                        "提示词发送后 {budget} 内 Agent 未开始工作，对 {until} 的等待就此结束。\n"
                    ),
                }
            }
            (Some(budget), _) => {
                let budget = self.cli_duration(budget);
                match self.locale {
                    Locale::EnUs => format!(
                        "The wait stopped early: one read of the agent state did not answer within its {budget} limit, and no awaited state ({until}) had appeared.\n"
                    ),
                    Locale::ZhCn => format!(
                        "等待提前结束：一次 Agent 状态读取未能在 {budget} 时限内返回，所等待的状态（{until}）尚未出现。\n"
                    ),
                }
            }
            (None, Some(timeout)) => {
                let timeout = self.cli_duration(timeout);
                match self.locale {
                    Locale::EnUs => format!(
                        "No awaited state ({until}) appeared within the {timeout} wait deadline set by --timeout.\n"
                    ),
                    Locale::ZhCn => format!(
                        "在 --timeout 设定的 {timeout} 等待期限内，未出现所等待的状态（{until}）。\n"
                    ),
                }
            }
            (None, None) => match self.locale {
                Locale::EnUs => format!(
                    "The wait deadline elapsed before any awaited state ({until}) appeared.\n"
                ),
                Locale::ZhCn => format!("等待期限已到，所等待的状态（{until}）仍未出现。\n"),
            },
        }
    }

    /// Whole seconds read as seconds; any other duration keeps its milliseconds.
    fn cli_duration(self, ms: u64) -> String {
        match (self.locale, ms.is_multiple_of(1_000)) {
            (Locale::EnUs, true) => format!("{} s", ms / 1_000),
            (Locale::EnUs, false) => format!("{ms} ms"),
            (Locale::ZhCn, true) => format!("{} 秒", ms / 1_000),
            (Locale::ZhCn, false) => format!("{ms} 毫秒"),
        }
    }

    pub(crate) const fn cli_agent_terminal_heading(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Terminal title / directory",
            Locale::ZhCn => "终端标题／目录",
        }
    }
}
