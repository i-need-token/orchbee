//! Localized Agent startup outcomes and provider choices; does not start or retry Agents.

use super::{HelpDetails, Locale, PeerMachine};
use crate::cli_outcome::{AgentDisplay, Failure};
use crate::invocation::AgentStartPlace;
use std::sync::LazyLock;

pub(super) const HELP_AGENT_START_EN: HelpDetails = HelpDetails::new(
    "orchbee agent start <program> [--name <name>] [--task <text> | --task-file <path>] [--machine <machine>] [--cwd <directory>] [--new-tab | --split right|down | --child | --here] [--panel <panel> | --current] [--focus | --no-focus] [--client <id>] [--wait-ready] [--timeout <ms>] [--format text|json] [--arg <value>]... [-- <args>...]",
    "Start an interactive Agent, such as claude, codex or agy, and leave it running.\n\n'--name' names it for the other Agent commands, as in 'agent wait ada'.\n'--task' is its first message, sent once it is ready; '--task-file' reads it from\na file, or from standard input with '-'. An Agent that starts another one is\nnamed in front of the task, so the two can write to each other with\n'agent send'.\n\nThe Agent runs in a new Tab (the default), a new Panel ('--split right|down') or a\nnew child terminal ('--child') beside the Panel this command runs in, or beside\n'--panel'. '--here --panel <panel>' types it at the prompt of another idle\nterminal instead. '--focus' shows it in the Client that shows the caller's Panel,\nor in '--client'.\n\n'--cwd' is its folder: a path, or follow, home, current (yours) or workspace (the\nWorkspace's, the default). The Agent runs on the computer you are on, or beside\n'--panel' on that Workspace's. '--machine <machine>' runs it on a saved machine, or\nwith 'local' on the user's own computer; '--cwd' is then an absolute path there or\none from its home folder, quoted as in '~/shop' so that your shell does not put in\nyour own. Without '--cwd' the Agent starts in the home folder there, or in the\nWorkspace's when the Workspace is on that machine.\n\nWhat follows '--' goes to the Agent's own program. The command returns when the\nAgent's command runs, or with '--wait-ready' or a task when it takes a prompt.\n'--timeout' bounds all of it: 3001-300000 ms, by default 30000, or 90000 with a\ntask. Nothing ends the Agent, and a new Tab, Panel or child terminal stays when a\nlater step fails. JSON uses orchbee.agent.start v1.",
);

pub(super) const HELP_AGENT_START_ZH: HelpDetails = HelpDetails::new(
    "orchbee agent start <program> [--name <name>] [--task <text> | --task-file <path>] [--machine <machine>] [--cwd <directory>] [--new-tab | --split right|down | --child | --here] [--panel <panel> | --current] [--focus | --no-focus] [--client <id>] [--wait-ready] [--timeout <ms>] [--format text|json] [--arg <value>]... [-- <args>...]",
    "启动一个交互式 Agent，例如 claude、codex 或 agy，并让它一直运行。\n\n'--name' 给它名字，其他 Agent 命令用这个名字指代它，例如 'agent wait ada'。'--task' 是它的第一条消息，就绪后发送；'--task-file' 从文件读取，用 '-' 则从标准输入读取。由 Agent 启动另一个 Agent 时，任务前会写明是谁启动的，双方就能用 'agent send' 互相写消息。\n\nAgent 在新标签页（默认）、新面板（'--split right|down'）或新子终端（'--child'）中运行，位置紧邻运行本命令的面板，或 '--panel' 指定的面板。'--here --panel <面板>' 则在另一个空闲终端的提示符处输入。'--focus' 在显示调用者面板的客户端中显示它，也可用 '--client' 指定客户端。\n\n'--cwd' 是它的目录：路径，或 follow、home、current（你所在的目录）、workspace（工作区的目录，默认）。Agent 在你所在的电脑上运行；用了 '--panel' 时在那个工作区所在的电脑上运行。'--machine <机器>' 让它在已保存的机器上运行，local 表示用户自己的电脑；此时 '--cwd' 是那台机器上的绝对路径，或从它的主目录写起、带引号的 '~/shop' 这类路径，不加引号会被你的 Shell 换成你自己的主目录。不写 '--cwd' 则在那里的主目录启动，工作区就在那台机器上时在工作区的目录启动。\n\n'--' 之后的内容传给 Agent 自己的程序。Agent 的命令开始运行后本命令就返回；使用 '--wait-ready' 或带任务时，等到它能接收提示才返回。'--timeout' 限制整个过程：3001-300000 毫秒，默认 30000，带任务时为 90000。本命令不会结束 Agent；之后的步骤失败时，新标签页、面板或子终端会保留。JSON 使用 orchbee.agent.start v1。",
);

/// A started Agent, as the outcome of its start names it.
#[derive(Clone, Copy, Debug)]
pub(crate) struct StartedAt<'a> {
    pub(crate) place: AgentStartPlace,
    /// The handle of the Panel it runs in.
    pub(crate) panel: &'a str,
    /// The handle of the child terminal it runs in; `None` for the Panel's main terminal.
    pub(crate) terminal: Option<&'a str>,
    pub(crate) product: &'a str,
    /// The title of its terminal, where the start gave it one.
    pub(crate) name: Option<&'a str>,
    pub(crate) machine: &'a PeerMachine,
}

impl<'a> StartedAt<'a> {
    /// What the next command names the Agent by.
    fn address(self) -> &'a str {
        self.name.or(self.terminal).unwrap_or(self.panel)
    }
}

/// What a start saw of the Agent, which decides the command that comes next.
#[derive(Clone, Copy, Debug)]
pub(crate) enum AfterStart<'a> {
    /// It has its task.
    Tasked,
    /// It takes a prompt; a canonical Session confirmed that where one is named.
    Ready(Option<&'a str>),
    /// Its command runs; nothing waited for it to take a prompt. Arguments may hold its task.
    Launched { arguments: bool },
}

impl super::CliText {
    pub(crate) fn cli_agent_started(self, at: StartedAt<'_>, after: AfterStart<'_>) -> String {
        let (address, product) = (at.address(), at.product);
        let place = self.place_phrase(at);
        let named = match (self.locale, at.name) {
            (_, None) => String::new(),
            (Locale::EnUs, Some(name)) => format!(" as {name}"),
            (Locale::ZhCn, Some(name)) => format!("，名字是 {name}"),
        };
        let session = match (self.locale, after) {
            (Locale::EnUs, AfterStart::Ready(Some(id))) => format!(", session {id}"),
            (Locale::ZhCn, AfterStart::Ready(Some(id))) => format!("，会话 {id}"),
            _ => String::new(),
        };
        let outcome = match (self.locale, after) {
            (Locale::EnUs, AfterStart::Tasked) => {
                format!("Started {product}{named} {place} and gave it the task.")
            }
            (Locale::ZhCn, AfterStart::Tasked) => {
                format!("已在{place}中启动 {product}{named}，并把任务交给了它。")
            }
            (Locale::EnUs, AfterStart::Ready(_)) => {
                format!("Started {product}{named} {place}; it is ready{session}.")
            }
            (Locale::ZhCn, AfterStart::Ready(_)) => {
                format!("已在{place}中启动 {product}{named}，它已就绪{session}。")
            }
            (Locale::EnUs, AfterStart::Launched { .. }) => {
                format!("Started {product}{named} {place}.")
            }
            (Locale::ZhCn, AfterStart::Launched { .. }) => {
                format!("已在{place}中启动 {product}{named}。")
            }
        };
        let next = match (self.locale, after) {
            (_, AfterStart::Tasked | AfterStart::Launched { arguments: true }) => {
                format!("orchbee agent wait {address}")
            }
            (Locale::EnUs, _) => format!("orchbee agent send {address} \"<task>\""),
            (Locale::ZhCn, _) => format!("orchbee agent send {address} \"<任务>\""),
        };
        match self.locale {
            Locale::EnUs => format!("{outcome}\nNext: {next}\n"),
            Locale::ZhCn => format!("{outcome}\n下一步：{next}\n"),
        }
    }

    /// The Agent's terminal did not take the name of the start, which its handle replaces.
    pub(crate) fn cli_agent_unnamed(self, at: StartedAt<'_>, name: &str) -> String {
        let panel = at.panel;
        match self.locale {
            Locale::EnUs => format!(
                "Its Panel did not take the name {name}, so commands name this Agent {panel}. To name it, run: orchbee panel rename {panel} --label {name}\n"
            ),
            Locale::ZhCn => format!(
                "它的面板没有取得名字 {name}，所以命令要用 {panel} 指代这个 Agent。要给它命名，请运行：orchbee panel rename {panel} --label {name}\n"
            ),
        }
    }

    /// A focus that did not switch the Client to the new Panel, or did not show the new child
    /// terminal. The Agent runs there, so the start stays a success, and the text names the
    /// command that shows it, unless the focus found itself `without_client`.
    pub(crate) fn cli_agent_focus_missed(self, at: StartedAt<'_>, without_client: bool) -> String {
        if without_client {
            return match self.locale {
                Locale::EnUs => "The Agent runs, but no Client shows the Panel this command runs in, so none switched to it.\n",
                Locale::ZhCn => "Agent 在运行，但没有客户端显示运行本命令的面板，所以没有客户端切换到它。\n",
            }
            .to_owned();
        }
        let panel = at.panel;
        match (self.locale, at.terminal) {
            (Locale::EnUs, None) => format!(
                "The Agent runs in the new Panel, but focus did not switch to it. To switch, run: orchbee agent focus --panel {panel}\n"
            ),
            (Locale::ZhCn, None) => format!(
                "Agent 在新面板中运行，但聚焦未切换到该面板。切换请运行：orchbee agent focus --panel {panel}\n"
            ),
            (Locale::EnUs, Some(terminal)) => format!(
                "The Agent runs in the new child terminal, but focus did not switch to it. To switch, run: orchbee terminal focus {terminal}\n"
            ),
            (Locale::ZhCn, Some(terminal)) => format!(
                "Agent 在新子终端中运行，但聚焦未切换到该子终端。切换请运行：orchbee terminal focus {terminal}\n"
            ),
        }
    }

    /// Where a start ran, as its outcome line names it: English reads "in …", Chinese fills
    /// "在…中". The machine is named where it is not the caller's own.
    fn place_phrase(self, at: StartedAt<'_>) -> String {
        let place = self.local_place_phrase(at);
        match (self.locale, at.machine) {
            (_, PeerMachine::Same) => place,
            (Locale::EnUs, PeerMachine::Local) => format!("{place} on the session's computer"),
            (Locale::EnUs, PeerMachine::Labelled(label)) => format!("{place} on {label}"),
            (Locale::EnUs, PeerMachine::Other) => format!("{place} on another computer"),
            (Locale::ZhCn, PeerMachine::Local) => {
                format!("会话所在电脑的{}", place.trim_start())
            }
            (Locale::ZhCn, PeerMachine::Labelled(label)) => {
                format!(" {label} 的{}", place.trim_start())
            }
            (Locale::ZhCn, PeerMachine::Other) => format!("另一台电脑的{}", place.trim_start()),
        }
    }

    fn local_place_phrase(self, at: StartedAt<'_>) -> String {
        let panel = at.panel;
        let terminal = at.terminal.unwrap_or_default();
        match (self.locale, at.place) {
            (Locale::EnUs, AgentStartPlace::NewTab) => format!("in a new Tab ({panel})"),
            (Locale::EnUs, AgentStartPlace::SplitRight) => {
                format!("in a new Panel on the right ({panel})")
            }
            (Locale::EnUs, AgentStartPlace::SplitDown) => {
                format!("in a new Panel below ({panel})")
            }
            (Locale::EnUs, AgentStartPlace::Here) => format!("in {panel}"),
            (Locale::EnUs, AgentStartPlace::Child) => {
                format!("in a new child terminal of {panel} ({terminal})")
            }
            (Locale::ZhCn, AgentStartPlace::NewTab) => format!("新标签页（{panel}）"),
            (Locale::ZhCn, AgentStartPlace::SplitRight) => format!("右侧新面板（{panel}）"),
            (Locale::ZhCn, AgentStartPlace::SplitDown) => format!("下方新面板（{panel}）"),
            (Locale::ZhCn, AgentStartPlace::Here) => format!(" {panel} "),
            (Locale::ZhCn, AgentStartPlace::Child) => {
                format!(" {panel} 的新子终端（{terminal}）")
            }
        }
    }

    /// A failed creation of the new Tab, Panel or child terminal, or of its shell; nothing was
    /// typed.
    fn cli_agent_place_failed(self, failure: &Failure, place: &str, created: bool) -> String {
        let cause = failure
            .details
            .as_ref()
            .and_then(|details| details.get("cause"));
        let reason = cause.and_then(|cause| cause["reason"].as_str());
        // Only a start that names a Client is refused for want of it.
        if cause.is_some_and(|cause| cause["stage"] == "client-selection") {
            return match self.locale {
                Locale::EnUs => "Nothing was started: --client names no Client that can switch to the Agent now. `orchbee client list` shows the Clients.",
                Locale::ZhCn => "未启动任何内容：--client 指定的客户端现在无法切换到这个 Agent。`orchbee client list` 会列出客户端。",
            }
            .to_owned();
        }
        let capability = cause
            .filter(|cause| cause["stage"] == "capability")
            .and(reason);
        match (self.locale, capability) {
            (Locale::EnUs, Some("child-terminal-actions")) => {
                return "Nothing was started: the Session is too old to start an Agent in a new child terminal. Update Orchbee on the Session's machine and restart the Session.".to_owned();
            }
            (Locale::ZhCn, Some("child-terminal-actions")) => {
                return "未启动任何内容：会话版本太旧，无法在新子终端中启动 Agent。请更新会话所在机器上的 Orchbee，并重启会话。".to_owned();
            }
            (Locale::EnUs, Some("child-terminal-label")) => {
                return "Nothing was started: the Session is too old to name a child terminal. Update Orchbee on the Session's machine and restart the Session, or start without --name.".to_owned();
            }
            (Locale::ZhCn, Some("child-terminal-label")) => {
                return "未启动任何内容：会话版本太旧，无法给子终端命名。请更新会话所在机器上的 Orchbee 并重启会话，或不带 --name 启动。".to_owned();
            }
            (Locale::EnUs, Some("machine-placement")) => {
                return "Nothing was started: the Session is too old to choose the machine of a new terminal. Update Orchbee on the Session's machine and restart the Session.".to_owned();
            }
            (Locale::ZhCn, Some("machine-placement")) => {
                return "未启动任何内容：会话版本太旧，无法为新终端选择机器。请更新会话所在机器上的 Orchbee 并重启会话。".to_owned();
            }
            (Locale::EnUs, Some("terminal-focus")) => {
                return "Nothing was started: the Session is too old to show a child terminal in a Client. Update Orchbee on the Session's machine and restart the Session, or start without --focus.".to_owned();
            }
            (Locale::ZhCn, Some("terminal-focus")) => {
                return "未启动任何内容：会话版本太旧，无法在客户端中显示子终端。请更新会话所在机器上的 Orchbee 并重启会话，或不带 --focus 启动。".to_owned();
            }
            _ => {}
        }
        let unknown = failure.kind == crate::cli_outcome::FailureKind::OutcomeUnknown;
        let (noun, list) = match (self.locale, place) {
            (Locale::EnUs, "new-tab") => ("the new Tab", "panel list"),
            (Locale::EnUs, "child") => ("the new child terminal", "terminal list"),
            (Locale::EnUs, _) => ("the new Panel", "panel list"),
            (Locale::ZhCn, "new-tab") => ("新标签页", "panel list"),
            (Locale::ZhCn, "child") => ("新子终端", "terminal list"),
            (Locale::ZhCn, _) => ("新面板", "panel list"),
        };
        let folder = failure
            .details
            .as_ref()
            .and_then(|details| details.get("directory"))
            .and_then(|folder| folder.as_str())
            .map(super::escape::unquoted);
        let machine = failure.machine_name().map(super::escape::unquoted);
        let message = match (self.locale, created, unknown) {
            (Locale::EnUs, false, true) => format!(
                "Whether {noun} was created is unknown; inspect `orchbee {list}` before retrying."
            ),
            (Locale::ZhCn, false, true) => {
                format!("无法确认{noun}是否已创建；重试前请运行 `orchbee {list}` 查看。")
            }
            (Locale::EnUs, false, false) => {
                format!(
                    "{} could not be created; nothing was started.",
                    capital(noun)
                )
            }
            (Locale::ZhCn, false, false) => format!("无法创建{noun}，未启动任何内容。"),
            (Locale::EnUs, true, _) => {
                let noun = capital(noun);
                let there = machine.map_or_else(String::new, |machine| format!(" on {machine}"));
                folder.map_or_else(
                    || format!("{noun}'s shell did not start; nothing was started."),
                    |folder| format!("{noun}'s shell did not start in {folder}; nothing was started. Check that this folder exists{there}."),
                )
            }
            (Locale::ZhCn, true, _) => {
                let there = machine.map_or_else(String::new, |machine| format!(" {machine} 上"));
                folder.map_or_else(
                    || format!("{noun}的 shell 未能启动，未启动任何内容。"),
                    |folder| format!("{noun}的 shell 未能在 {folder} 中启动，未启动任何内容。请确认{there}有这个目录。"),
                )
            }
        };
        match (self.locale, reason.filter(|_| !unknown && !created)) {
            (Locale::EnUs, Some(reason)) => format!("{message} Reason: {reason}."),
            (Locale::ZhCn, Some(reason)) => format!("{message}原因：{reason}。"),
            (_, None) => message,
        }
    }

    /// The Panel this invocation created stays when a later step fails.
    fn cli_agent_created_panel(self, place: &str, panel: &str) -> String {
        match (self.locale, place == "new-tab") {
            (Locale::EnUs, true) => format!(" The new Tab stays open as {panel}."),
            (Locale::EnUs, false) => format!(" The new Panel stays open as {panel}."),
            (Locale::ZhCn, true) => format!(" 新标签页保留为 {panel}。"),
            (Locale::ZhCn, false) => format!(" 新面板保留为 {panel}。"),
        }
    }

    /// The child terminal this invocation created in `panel` stays when a later step fails.
    fn cli_agent_created_child(self, panel: &str) -> String {
        match self.locale {
            Locale::EnUs => format!(" The new child terminal stays open in {panel}."),
            Locale::ZhCn => format!(" 新子终端保留在 {panel} 中。"),
        }
    }

    pub(super) fn cli_agent_start_failure(self, failure: &Failure) -> String {
        if matches!(
            failure.usage.as_deref(),
            Some(crate::invocation::UsageReason::CallerContextUnavailable)
        ) {
            return match self.locale {
                Locale::EnUs => "Calling terminal context is missing or invalid. Run inside an Orchbee terminal, or pass --panel <id> to agent start. Inspect `orchbee agent start --help`.\n",
                Locale::ZhCn => "调用终端上下文缺失或无效。请在 Orchbee 终端内运行，或为 agent start 传入 --panel <id>。查看 `orchbee agent start --help`。\n",
            }.to_owned();
        }
        let field = |key| {
            failure
                .details
                .as_ref()
                .and_then(|details| details.get(key))
                .and_then(|value| value.as_str())
                .unwrap_or("")
        };
        let child = failure
            .details
            .as_ref()
            .and_then(|details| details.get("createdChild"))
            .and_then(|child| child["panelId"].as_str());
        let created = match (field("createdPanelId"), child) {
            // The terminal is gone, maybe with the place opened for it, so nothing is known to stay.
            _ if field("reason") == "binding-changed" => String::new(),
            ("", Some(panel)) => {
                self.cli_agent_created_child(&crate::invocation::handles::panel(panel))
            }
            ("", None) => String::new(),
            (panel, _) => self
                .cli_agent_created_panel(field("place"), &crate::invocation::handles::panel(panel)),
        };
        if field("reason") == "place-failed" {
            let message = self.cli_agent_place_failed(failure, field("place"), !created.is_empty());
            return format!("{message}{created}\n");
        }
        if field("reason") == "startup-failed"
            && let Some(cause) = failure
                .details
                .as_ref()
                .and_then(|details| details.get("cause"))
            && cause["kind"] == "not-found"
        {
            let message = match self.locale {
                Locale::EnUs => {
                    "The target panel was not found. Run `orchbee panel list`, then pass an existing panel ID to --panel."
                }
                Locale::ZhCn => {
                    "未找到目标面板。请运行 `orchbee panel list`，再将现有面板 ID 传给 --panel。"
                }
            };
            return format!("{message}{created}\n");
        }
        if let Some(left) = failure.agent()
            && let Some(message) =
                self.cli_agent_left(left, field("reason"), field("task"), created.trim_start())
        {
            return message;
        }
        let cause = failure
            .details
            .as_ref()
            .and_then(|details| details.get("cause"))
            .filter(|cause| cause["stage"] == "capability")
            .and_then(|cause| cause["reason"].as_str());
        let nothing_typed = matches!(field("reason"), "prompt-unconfirmed" | "terminal-not-idle")
            || cause.is_some();
        let message = match (self.locale, cause, field("reason"), field("promptState")) {
            (Locale::EnUs, Some("agent-provider-doubao"), ..) => {
                "Nothing was started: the Session's Server is older and doesn't know Doubao CLI yet. Restart or update the Session, then try again."
            }
            (Locale::ZhCn, Some("agent-provider-doubao"), ..) => {
                "未启动任何内容：会话的 Server 版本较旧，还不支持 Doubao CLI。请重启或更新会话，然后重试。"
            }
            (Locale::EnUs, Some("session-too-old"), ..) => {
                "Nothing was typed: the Session is too old to confirm the prompt. Update Orchbee on the Session's machine and restart the Session."
            }
            (Locale::ZhCn, Some("session-too-old"), ..) => {
                "未输入任何内容：会话版本太旧，无法确认提示符。请更新会话所在机器上的 Orchbee，并重启会话。"
            }
            (Locale::EnUs, Some("terminal-too-old"), ..) => {
                "Nothing was typed: the target terminal was started by an older Orchbee. Open a new terminal."
            }
            (Locale::ZhCn, Some("terminal-too-old"), ..) => {
                "未输入任何内容：目标终端由旧版 Orchbee 启动。请新开一个终端。"
            }
            (Locale::EnUs, _, "prompt-unconfirmed", "unmarked") if cfg!(windows) => {
                "Nothing was typed: the target terminal has not shown a marked prompt. Wait for the prompt, or use a PowerShell or cmd terminal started by Orchbee."
            }
            (Locale::EnUs, _, "prompt-unconfirmed", "unmarked") => {
                "Nothing was typed: the target terminal has not shown a marked prompt. Wait for the prompt, or use a zsh, bash or fish terminal started by Orchbee."
            }
            (Locale::ZhCn, _, "prompt-unconfirmed", "unmarked") if cfg!(windows) => {
                "未输入任何内容：目标终端还没有出现带标记的提示符。请等提示符出现，或改用 Orchbee 启动的 PowerShell 或 cmd 终端。"
            }
            (Locale::ZhCn, _, "prompt-unconfirmed", "unmarked") => {
                "未输入任何内容：目标终端还没有出现带标记的提示符。请等提示符出现，或改用 Orchbee 启动的 zsh、bash 或 fish 终端。"
            }
            (Locale::EnUs, _, "prompt-unconfirmed", _) => {
                "Nothing was typed: the target shell is not waiting at an empty prompt. Finish the running program, or clear the input line and press Enter for a new prompt, then retry. If PROMPT was changed in that terminal, open a new one."
            }
            (Locale::ZhCn, _, "prompt-unconfirmed", _) => {
                "未输入任何内容：目标 shell 没有停在空的提示符上。请先结束正在运行的程序，或清空输入行后按回车获得新的提示符，然后重试。如果在那个终端里改过 PROMPT，请新开一个终端。"
            }
            (locale, _, reason, _) => self.cli_agent_start_reason(locale, reason),
        };
        let submitted = failure
            .details
            .as_ref()
            .and_then(|details| details.get("submission"))
            .is_some_and(|value| !value.is_null());
        // The shell came back to its prompt, so nothing the start typed still runs.
        let ended = matches!(
            field("reason"),
            "agent-exited" | "command-not-found" | "launch-command-failed"
        );
        // Any other start that submitted its line may have left the Agent running, so its failure
        // says so whether or not the Agent was named.
        let delivery = match (self.locale, submitted && !nothing_typed && !ended) {
            (Locale::EnUs, true) => {
                " Input was attempted once; the Agent may still be running. No process was terminated."
            }
            (Locale::ZhCn, true) => " 启动输入已尝试提交一次，Agent 可能仍在运行；没有终止进程。",
            _ => "",
        };
        let screen = failure
            .agent()
            .map_or_else(String::new, |left| self.cli_agent_screen(left));
        if screen.is_empty() {
            format!("{message}{delivery}{created}\n")
        } else {
            // The screen stands between the words about it and the place that stays.
            let created = created.trim_start();
            let created = if created.is_empty() {
                String::new()
            } else {
                format!("\n{created}\n")
            };
            format!("{message}{delivery}{screen}{created}")
        }
    }

    /// A start that left an Agent which has no task yet, or no confirmed one, with what the Agent
    /// shows and the command that goes on from there; none for a start its command ended.
    fn cli_agent_left(
        self,
        left: &AgentDisplay,
        reason: &str,
        task: &str,
        created: &str,
    ) -> Option<String> {
        let (address, product) = (left.address.as_str(), left.product.as_str());
        let untold = task == "not-given";
        let state = match (self.locale, reason, untold) {
            (Locale::EnUs, "agent-blocked", true) => format!(
                "Started {product}, but it asks a question first, so it did not get the task."
            ),
            (Locale::ZhCn, "agent-blocked", true) => {
                format!("已启动 {product}，但它先提出了一个问题，所以还没有拿到任务。")
            }
            (Locale::EnUs, "agent-blocked", false) => {
                format!("Started {product}, but it asks a question first.")
            }
            (Locale::ZhCn, "agent-blocked", false) => {
                format!("已启动 {product}，但它先提出了一个问题。")
            }
            (Locale::EnUs, "start-deadline", true) => format!(
                "{product} was not ready in time, so it did not get the task. It may still be starting."
            ),
            (Locale::ZhCn, "start-deadline", true) => {
                format!("{product} 没有在时限内就绪，所以还没有拿到任务。它可能仍在启动。")
            }
            (Locale::EnUs, "start-deadline", false) => {
                format!("{product} was not ready in time. It may still be starting.")
            }
            (Locale::ZhCn, "start-deadline", false) => {
                format!("{product} 没有在时限内就绪。它可能仍在启动。")
            }
            (Locale::EnUs, "input-not-accepted", true) => {
                format!("Started {product}, but its terminal did not take the whole task.")
            }
            (Locale::ZhCn, "input-not-accepted", true) => {
                format!("已启动 {product}，但它的终端没有收下整个任务。")
            }
            (Locale::EnUs, "task-not-delivered", _) => {
                format!("Started {product}, but the task could not be given to it.")
            }
            (Locale::ZhCn, "task-not-delivered", _) => {
                format!("已启动 {product}，但没能把任务交给它。")
            }
            (Locale::EnUs, "reply-not-confirmed", _) if task == "unconfirmed" => format!(
                "Started {product} and typed the task into its terminal, but it was not seen to start working on it."
            ),
            (Locale::ZhCn, "reply-not-confirmed", _) if task == "unconfirmed" => {
                format!("已启动 {product} 并把任务输入了它的终端，但没有看到它开始处理。")
            }
            _ => return None,
        };
        let next = match (self.locale, reason, untold) {
            (Locale::EnUs, "agent-blocked", true) => format!(
                "Answer it, for example with `orchbee agent send-keys {address} enter`, then give it the task: orchbee agent send {address} \"<task>\""
            ),
            (Locale::ZhCn, "agent-blocked", true) => format!(
                "请先回答它，例如 `orchbee agent send-keys {address} enter`，然后把任务交给它：orchbee agent send {address} \"<任务>\""
            ),
            (Locale::EnUs, "agent-blocked", false) => {
                format!("Answer it, for example: orchbee agent send-keys {address} enter")
            }
            (Locale::ZhCn, "agent-blocked", false) => {
                format!("请回答它，例如：orchbee agent send-keys {address} enter")
            }
            (Locale::EnUs, "start-deadline", true) => format!(
                "Give it the task once it is ready, which this command waits for: orchbee agent send {address} \"<task>\""
            ),
            (Locale::ZhCn, "start-deadline", true) => format!(
                "等它就绪后再交给它任务，这条命令会等待：orchbee agent send {address} \"<任务>\""
            ),
            (Locale::EnUs, "task-not-delivered", _) => {
                format!("Give it the task: orchbee agent send {address} \"<task>\"")
            }
            (Locale::ZhCn, "task-not-delivered", _) => {
                format!("把任务交给它：orchbee agent send {address} \"<任务>\"")
            }
            (Locale::EnUs, "start-deadline", false) => {
                format!("Wait for it: orchbee agent wait {address}")
            }
            (Locale::ZhCn, "start-deadline", false) => {
                format!("继续等待：orchbee agent wait {address}")
            }
            (Locale::EnUs, ..) => {
                format!("Look at it before you send the task again: orchbee agent read {address}")
            }
            (Locale::ZhCn, ..) => {
                format!("重新发送任务前，请先查看：orchbee agent read {address}")
            }
        };
        let screen = self.cli_agent_screen(left);
        let created = if created.is_empty() {
            String::new()
        } else {
            format!("{created}\n")
        };
        Some(format!("{state}{screen}\n{next}\n{created}"))
    }

    fn cli_agent_start_reason(self, locale: Locale, reason: &str) -> &'static str {
        match (locale, reason) {
            (Locale::EnUs, "terminal-not-idle") if cfg!(windows) => {
                "The target must be an idle cmd, PowerShell or pwsh terminal with no other running command."
            }
            (Locale::EnUs, "terminal-not-idle") => {
                "The target must be an idle zsh, bash or fish terminal with no other running command."
            }
            (Locale::ZhCn, "terminal-not-idle") if cfg!(windows) => {
                "目标必须是空闲的 cmd、PowerShell 或 pwsh 终端，且没有其他命令正在运行。"
            }
            (Locale::ZhCn, "terminal-not-idle") => {
                "目标必须是空闲的 zsh、bash 或 fish 终端，且没有其他命令正在运行。"
            }
            (Locale::EnUs, "name-in-use") => {
                "An Agent with this name runs already, so nothing was started. Choose another name; `orchbee agent list` shows the names in use."
            }
            (Locale::ZhCn, "name-in-use") => {
                "已有同名的 Agent 在运行，所以没有启动任何内容。请换一个名字；`orchbee agent list` 会列出正在使用的名字。"
            }
            (Locale::EnUs, "presentation-busy") => {
                "The terminal is already in use by an Agent. Inspect `orchbee agent list`."
            }
            (Locale::ZhCn, "presentation-busy") => {
                "这个终端已被一个 Agent 占用。请用 `orchbee agent list` 查看。"
            }
            (Locale::EnUs, "own-panel") => {
                "--here cannot type into the Panel this command runs in. Use --new-tab, or pass --panel <id> for another Panel."
            }
            (Locale::ZhCn, "own-panel") => {
                "--here 不能在运行本命令的面板中输入。请改用 --new-tab，或用 --panel <id> 指定另一个面板。"
            }
            (Locale::EnUs, "command-too-long") => {
                "The launch command, with the launch arguments set for this Agent, exceeds 8000 characters. Reduce the arguments."
            }
            (Locale::ZhCn, "command-too-long") => {
                "启动命令（含为这个 Agent 设置的启动参数）超过 8000 个字符，请缩短参数。"
            }
            (Locale::EnUs, "start-deadline") => {
                "Agent startup did not finish before the deadline; its command may still be running. Inspect its terminal."
            }
            (Locale::ZhCn, "start-deadline") => {
                "Agent 启动未在时限内完成，其命令可能仍在运行。请检查终端输出。"
            }
            (Locale::EnUs, "agent-blocked") => {
                "The Agent needs attention. Resolve the prompt shown in its terminal."
            }
            (Locale::ZhCn, "agent-blocked") => "Agent 需要人工处理，请查看其终端中的提示。",
            (Locale::EnUs, "agent-exited") => {
                "The Agent exited during startup. Inspect its terminal output."
            }
            (Locale::ZhCn, "agent-exited") => "Agent 在启动期间退出，请检查其终端输出。",
            (Locale::EnUs, "command-not-found") => {
                "Command not found: the shell came back to its prompt and no Agent process appeared. Inspect its terminal output."
            }
            (Locale::ZhCn, "command-not-found") => {
                "找不到命令：shell 已回到提示符，且没有出现 Agent 进程。请检查其终端输出。"
            }
            (Locale::EnUs, "launch-command-failed") if cfg!(windows) => {
                "The launch command failed in PowerShell before the Agent started, for example because the provider was not found. Inspect its terminal output."
            }
            (Locale::EnUs, "launch-command-failed") => {
                "The launch command failed in the shell before the Agent started, for example because the provider was not found. Inspect its terminal output."
            }
            (Locale::ZhCn, "launch-command-failed") if cfg!(windows) => {
                "启动命令在 PowerShell 中执行失败，Agent 未能启动，例如找不到提供方程序。请检查其终端输出。"
            }
            (Locale::ZhCn, "launch-command-failed") => {
                "启动命令在 shell 中执行失败，Agent 未能启动，例如找不到提供方程序。请检查其终端输出。"
            }
            (Locale::EnUs, "agent-provider-mismatch" | "agent-runtime-ambiguous") => {
                "The running Agent does not uniquely match the requested provider."
            }
            (Locale::ZhCn, "agent-provider-mismatch" | "agent-runtime-ambiguous") => {
                "运行中的 Agent 无法唯一匹配所请求的提供方。"
            }
            (Locale::EnUs, "binding-changed") => {
                "The target terminal was closed or replaced during startup."
            }
            (Locale::ZhCn, "binding-changed") => "目标终端在启动期间被关闭或替换。",
            (Locale::EnUs, "reply-not-confirmed") => {
                "The startup operation's result is unknown. Inspect the Agent list and the terminal before retrying."
            }
            (Locale::ZhCn, "reply-not-confirmed") => {
                "启动操作的结果尚不确定。重试前请检查 Agent 列表和终端。"
            }
            (Locale::EnUs, "cancelled") => "Agent startup monitoring was cancelled.",
            (Locale::ZhCn, "cancelled") => "已取消等待 Agent 启动。",
            (Locale::EnUs, _) => {
                "Agent startup could not be confirmed. Inspect the command result and terminal."
            }
            (Locale::ZhCn, _) => "无法确认 Agent 启动成功，请检查命令结果和终端。",
        }
    }

    /// The command of every Agent a start takes, the ones most people use first.
    pub(super) fn cli_agent_start_programs(self) -> &'static str {
        static EN_US: LazyLock<String> =
            LazyLock::new(|| format!("The Agent's command: {}.", programs(", ")));
        static ZH_CN: LazyLock<String> =
            LazyLock::new(|| format!("Agent 的命令：{}。", programs("、")));
        match self.locale {
            Locale::EnUs => EN_US.as_str(),
            Locale::ZhCn => ZH_CN.as_str(),
        }
    }
}

fn programs(separator: &str) -> String {
    let mut choices = crate::agent_provider::choices().collect::<Vec<_>>();
    choices.sort_by_key(|choice| crate::agent_provider::popularity_rank(choice.id));
    let commands = choices.iter().map(|choice| choice.command);
    commands.collect::<Vec<_>>().join(separator)
}

/// `noun` with its first letter capitalized, to begin an English sentence.
fn capital(noun: &str) -> String {
    let mut letters = noun.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}
