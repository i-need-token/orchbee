//! Localized CLI failure routing and shared diagnostics; does not recover or retry operations.

use super::{Locale, failure_list_command, failure_target};
use crate::cli_outcome::{Awaited, Failure};
use crate::localization::RuntimeText;

impl super::CliText {
    /// Localized human diagnostic for one CLI failure. User-controlled data is
    /// escaped before it reaches the terminal.
    pub(crate) fn cli_failure(self, failure: &Failure) -> String {
        use crate::cli_outcome::FailureKind;
        // Whatever the command and its kind, a refusal by a Session started as administrator
        // names the one way out, as the TUI does.
        if failure.elevated_session() {
            return self
                .locale
                .startup_failure(&crate::local_startup::StartupFailure::ElevatedSession)
                .into_owned();
        }
        // A machine that did not answer for its terminal is named, whatever the command.
        if let Some(machine) = failure.silent_machine() {
            let machine = crate::cli_text::escape::unquoted(machine);
            return match (self.locale, failure.kind) {
                (Locale::EnUs, FailureKind::OutcomeUnknown) => format!(
                    "{machine} has not answered, so the input may or may not have reached the terminal there. Read that terminal before you send the input again. `orchbee machine list` shows the state of the machine.\n"
                ),
                (Locale::ZhCn, FailureKind::OutcomeUnknown) => format!(
                    "{machine} 没有回应，输入可能已到达那里的终端，也可能没有。再次发送前，请先读取该终端。`orchbee machine list` 会显示这台机器的状态。\n"
                ),
                (Locale::EnUs, _) => format!(
                    "{machine} does not answer right now, so its terminals can be neither read nor written to. This does not stop them. `orchbee machine list` shows the state of the machine.\n"
                ),
                (Locale::ZhCn, _) => format!(
                    "{machine} 现在没有回应，因此无法读取或写入那里的终端。这不会让它们停止运行。`orchbee machine list` 会显示这台机器的状态。\n"
                ),
            };
        }
        // A caller terminal that is gone names where the command found it, since the caller never
        // typed that ID, and what to name instead.
        if let Some(codex) = failure.stale_caller_of_codex() {
            let terminal = failure
                .details
                .as_ref()
                .and_then(|details| details.get("target"))
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default();
            return match (self.locale, codex) {
                (Locale::EnUs, false) => format!(
                    "The caller terminal {terminal}, named by ORCHBEE_TERMINAL_ID, no longer exists. A process started in an Orchbee terminal keeps that terminal's ORCHBEE_* variables after it closes. Name the Panel explicitly, and pass --client <id> from `orchbee client list` to a command that acts in a window; start a long-running process without ORCHBEE_TERMINAL_ID and ORCHBEE_WORKER_ID.
"
                ),
                (Locale::ZhCn, false) => format!(
                    "ORCHBEE_TERMINAL_ID 指明的调用方终端 {terminal} 已不存在。从 Orchbee 终端启动的进程在该终端关闭后仍保留它的 ORCHBEE_* 变量。请显式指定面板；命令要在窗口中操作时，再从 `orchbee client list` 选一个传入 --client <id>；启动常驻进程时请去掉 ORCHBEE_TERMINAL_ID 和 ORCHBEE_WORKER_ID。
"
                ),
                (Locale::EnUs, true) => format!(
                    "Orchbee cannot tell which terminal this Codex conversation runs in. Codex runs the commands of all its terminals in one background server, so ORCHBEE_TERMINAL_ID names the terminal that server was first started in, {terminal}. Name the Panel explicitly, as `orchbee agent list` shows it, and pass --client <id> from `orchbee client list` to a command that acts in a window.
"
                ),
                (Locale::ZhCn, true) => format!(
                    "Orchbee 无法确定这个 Codex 对话在哪个终端中运行。Codex 用同一个后台服务执行它所有终端里的命令，所以 ORCHBEE_TERMINAL_ID 指明的是最先启动该服务的终端 {terminal}。请显式指定面板，用 `orchbee agent list` 可以查到；命令要在窗口中操作时，再从 `orchbee client list` 选一个传入 --client <id>。
"
                ),
            };
        }
        // So does a local start that names what blocks it or what the system refused.
        if let Some(startup) = failure.startup() {
            return self.locale.startup_failure(startup).into_owned();
        }
        if failure.failure_schema.is_none()
            && failure
                .details
                .as_ref()
                .and_then(|details| details.get("stage"))
                .and_then(|stage| stage.as_str())
                == Some("plugin")
        {
            let reason = failure
                .details
                .as_ref()
                .and_then(|details| details.get("reason"))
                .and_then(|reason| reason.as_str())
                .unwrap_or("");
            if reason == "client-refused" {
                let client = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("clientReason"))
                    .and_then(|reason| reason.as_str())
                    .unwrap_or("");
                return self.cli_plugin_client_refused(client);
            }
            return self.cli_plugin_preparation_failure(reason).to_owned();
        }
        let layout_reason = failure
            .details
            .as_ref()
            .and_then(|details| details.get("reason"))
            .and_then(serde_json::Value::as_str);
        match (failure.failure_schema, layout_reason) {
            (Some("orchbee.cli.failure.layout"), Some("content-unsupported")) => {
                return self.cli_layout_view_unsupported().to_owned();
            }
            (
                Some("orchbee.cli.failure.layout-apply" | "orchbee.cli.failure.client-control"),
                Some("client-refused"),
            ) => {
                let reason = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("clientReason"))
                    .and_then(serde_json::Value::as_str)
                    .unwrap_or("");
                return format!("{}\n", self.cli_client_refused(reason));
            }
            (Some("orchbee.cli.failure.layout-apply"), Some(reason)) => {
                if let Some(message) = self.cli_layout_apply_failure(failure.kind, reason) {
                    return message.to_owned();
                }
            }
            _ => {}
        }
        if failure.failure_schema == Some("orchbee.cli.failure.workbench-query") {
            let reason = failure
                .details
                .as_ref()
                .and_then(|details| details.get("reason"))
                .and_then(|value| value.as_str());
            return self.cli_workbench_query_failure(reason).to_owned();
        }
        if failure.failure_schema == Some("orchbee.cli.failure.browser") {
            return self.cli_browser_failure(failure);
        }
        if failure.failure_schema == Some("orchbee.cli.failure.processes") {
            return self.cli_processes_failure(failure);
        }
        if failure.failure_schema
            == Some(crate::invocation::grammar::schemas::REPOSITORIES_FAILURE_ID)
        {
            return self.cli_repositories_failure(failure);
        }
        if failure.failure_schema == Some("orchbee.cli.failure.client-query") {
            return self.cli_client_query_failure(failure.kind).to_owned();
        }
        if failure.failure_schema == Some("orchbee.cli.failure.client-control")
            && let Some(message) = failure
                .details
                .as_ref()
                .and_then(|details| details.get("reason"))
                .and_then(|reason| reason.as_str())
                .and_then(|reason| {
                    self.cli_client_selection_failure(
                        reason,
                        failure.named_client_kinds(),
                        failure.named_client_panel(),
                    )
                })
        {
            return message;
        }
        if failure.failure_schema == Some("orchbee.cli.failure.configuration") {
            let field = failure
                .details
                .as_ref()
                .and_then(|details| details.get("field"))
                .and_then(|v| v.as_str())
                .unwrap_or("file");
            let reason = failure
                .details
                .as_ref()
                .and_then(|details| details.get("reason"))
                .and_then(|v| v.as_str())
                .unwrap_or("io-error");
            // The home variable that holds the default data root differs by platform, and so does
            // the start of a full path the data root's variables take: a drive letter on Windows.
            if matches!(field, "USERPROFILE" | "HOME") && reason == "missing" {
                return match (self.locale, cfg!(windows)) {
                    (Locale::EnUs, true) => format!(
                        "{field} is not set, so the local Session has no data folder. Set {field} or ORCHBEE_HOME to a full path that starts with a drive letter and retry.\n"
                    ),
                    (Locale::EnUs, false) => format!(
                        "{field} is not set, so the local Session has no data folder. Set {field} or ORCHBEE_HOME to a full path that starts with / and retry.\n"
                    ),
                    (Locale::ZhCn, true) => format!(
                        "未设置 {field}，本地会话没有数据文件夹。请将 {field} 或 ORCHBEE_HOME 设为以盘符开头的完整路径后重试。\n"
                    ),
                    (Locale::ZhCn, false) => format!(
                        "未设置 {field}，本地会话没有数据文件夹。请将 {field} 或 ORCHBEE_HOME 设为以 / 开头的完整路径后重试。\n"
                    ),
                };
            }
            // A variable that holds no path the data root takes, named as Desktop names it, with an
            // example of one this system takes.
            if field == "ORCHBEE_HOME" && reason == "invalid-path" {
                let example = data_root_example(true);
                return match (self.locale, cfg!(windows)) {
                    (Locale::EnUs, true) => format!(
                        "ORCHBEE_HOME does not hold a path Orchbee can use, so the local Session has no data folder. Set it to a full path that starts with a drive letter, such as {example}, and retry.\n"
                    ),
                    (Locale::EnUs, false) => format!(
                        "ORCHBEE_HOME does not hold a path Orchbee can use, so the local Session has no data folder. Set it to a full path that starts with /, such as {example}, and retry.\n"
                    ),
                    (Locale::ZhCn, true) => format!(
                        "ORCHBEE_HOME 中没有 Orchbee 能使用的路径，本地会话没有数据文件夹。请将它设为以盘符开头的完整路径，例如 {example}，然后重试。\n"
                    ),
                    (Locale::ZhCn, false) => format!(
                        "ORCHBEE_HOME 中没有 Orchbee 能使用的路径，本地会话没有数据文件夹。请将它设为以 / 开头的完整路径，例如 {example}，然后重试。\n"
                    ),
                };
            }
            if matches!(field, "USERPROFILE" | "HOME") && reason == "invalid-path" {
                let example = data_root_example(false);
                return match (self.locale, cfg!(windows)) {
                    (Locale::EnUs, true) => format!(
                        "{field} does not hold a path Orchbee can use, so the local Session has no data folder. Set it to the full path of your home folder, starting with a drive letter, such as {example}, and retry.\n"
                    ),
                    (Locale::EnUs, false) => format!(
                        "{field} does not hold a path Orchbee can use, so the local Session has no data folder. Set it to the full path of your home folder, starting with /, such as {example}, and retry.\n"
                    ),
                    (Locale::ZhCn, true) => format!(
                        "{field} 中没有 Orchbee 能使用的路径，本地会话没有数据文件夹。请将它设为主目录的完整路径，以盘符开头，例如 {example}，然后重试。\n"
                    ),
                    (Locale::ZhCn, false) => format!(
                        "{field} 中没有 Orchbee 能使用的路径，本地会话没有数据文件夹。请将它设为主目录的完整路径，以 / 开头，例如 {example}，然后重试。\n"
                    ),
                };
            }
            if reason.starts_with("source-query-") {
                return match self.locale {
                    Locale::EnUs => format!(
                        "Could not resolve the configured checkout directory ({reason}). Inspect the source with orchbee worktree list.\n"
                    ),
                    Locale::ZhCn => format!(
                        "无法解析配置的检出目录（{reason}）。请使用 orchbee worktree list 检查来源。\n"
                    ),
                };
            }
            let position = |name| {
                failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get(name))
                    .and_then(serde_json::Value::as_u64)
            };
            if let Some(message) =
                self.cli_configuration_refusal(reason, position("line").zip(position("column")))
            {
                return message;
            }
            let field = super::escape::escape(field);
            return match self.locale {
                Locale::EnUs => format!(
                    "Configuration preparation failed ({field}: {reason}). Check the file with orchbee config check.\n"
                ),
                Locale::ZhCn => format!(
                    "配置准备失败（{field}: {reason}）。请使用 orchbee config check 检查文件。\n"
                ),
            };
        }
        if failure.failure_schema.is_none()
            && failure
                .details
                .as_ref()
                .and_then(|details| details.get("stage"))
                .and_then(|stage| stage.as_str())
                == Some("workspace-creation")
        {
            return self
                .cli_workspace_preparation_failure(failure.kind)
                .to_owned();
        }
        if failure.failure_schema == Some("orchbee.cli.failure.agent-send") {
            return self.cli_agent_send_failure(failure);
        }
        if failure.failure_schema == Some("orchbee.cli.failure.agent-start") {
            return self.cli_agent_start_failure(failure);
        }
        // `server start` failures carry the local-runtime source; the shared
        // query/send wording for these kinds would misstate what a start
        // actually did, so each gets a dedicated start diagnostic.
        let local_runtime = failure
            .source
            .as_ref()
            .and_then(|source| source.get("kind"))
            .and_then(|value| value.as_str())
            == Some("local-runtime");
        // The dedicated `worktree list` failure envelope owns its own
        // wording; the schema marker is the unambiguous discriminator.
        if failure.failure_schema == Some(crate::invocation::grammar::schemas::WORKTREE_FAILURE_ID)
        {
            return self.cli_worktree_failure(failure);
        }
        // Agent read and cancelled failures answer under the dedicated Agent
        // envelope; the schema marker selects their wording the same way.
        if failure.failure_schema == Some(crate::invocation::grammar::schemas::AGENT_FAILURE_ID) {
            return self.cli_agent_failure(failure);
        }
        if failure.failure_schema == Some("orchbee.cli.failure.agent-projection") {
            return self.cli_projection_failure(failure);
        }
        // Launch-profile catalog reads and profile resolutions answer under
        // their dedicated envelope the same way.
        if failure.failure_schema
            == Some(crate::invocation::grammar::schemas::LAUNCH_PROFILE_FAILURE_ID)
        {
            return self.cli_launch_profile_failure(failure);
        }
        if failure.failure_schema == Some("orchbee.cli.failure.agent-names") {
            if failure.kind == FailureKind::NotFound {
                let refusal = match self.locale {
                    Locale::EnUs => "No Agent session or name matches the target.",
                    Locale::ZhCn => "没有与目标匹配的 Agent 会话或名称。",
                };
                return self.cli_with_list_hint(refusal, "orchbee agent list");
            }
            if failure
                .details
                .as_ref()
                .and_then(|details| details.get("reason"))
                .and_then(|reason| reason.as_str())
                == Some("launch-pending")
            {
                return match self.locale {
                    Locale::EnUs => "This Agent name or terminal is reserved by a pending launch. Retry after the reservation expires.\n",
                    Locale::ZhCn => "此 Agent 名称或终端正被启动预留占用。请在预留到期后重试。\n",
                }.to_owned();
            }
        }
        match failure.kind {
            FailureKind::Timeout if local_runtime => match self.locale {
                Locale::EnUs if cfg!(windows) => "Local startup reached its time limit before readiness was confirmed. Run orchbee doctor with the same --session selection before retrying.\n".to_owned(),
                Locale::ZhCn if cfg!(windows) => "本地启动达到时限，尚未确认就绪。请用相同 --session 选择运行 orchbee doctor，再决定是否重试。\n".to_owned(),
                Locale::EnUs => {
                    "The local session did not become ready within the time limit; a Server may still be starting, or activation state may have been left behind. No recovery was attempted.\n"
                        .to_owned()
                }
                Locale::ZhCn => {
                    "本地会话未在时限内就绪：Server 可能仍在启动，也可能遗留了激活状态。未尝试任何恢复。\n"
                        .to_owned()
                }
            },
            FailureKind::Rejected if local_runtime => {
                let reason = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("reason"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                match self.locale {
                    Locale::EnUs if cfg!(windows) && reason == "recovery-required" => self.locale.startup_failure(&crate::local_startup::StartupFailure::RecoveryRequired).into_owned(),
                    Locale::ZhCn if cfg!(windows) && reason == "recovery-required" => self.locale.startup_failure(&crate::local_startup::StartupFailure::RecoveryRequired).into_owned(),
                    Locale::EnUs => {
                        format!("The local session refused the start ({reason}); its activation state requires recovery and no repair was attempted.\n")
                    }
                    Locale::ZhCn => {
                        format!("本地会话拒绝了启动（{reason}）：其激活状态需要恢复，未尝试任何修复。\n")
                    }
                }
            }
            FailureKind::Denied if local_runtime => match self.locale {
                Locale::EnUs => "The local Session refused this connection.\n".to_owned(),
                Locale::ZhCn => "本地会话拒绝了此连接。\n".to_owned(),
            },
            FailureKind::ServiceUnavailable if local_runtime => {
                self.cli_server_unavailable(failure)
            }
            FailureKind::ConnectionCapacity if local_runtime => match self.locale {
                Locale::EnUs => {
                    "The local session has no Client Connection capacity for the start probe.\n"
                        .to_owned()
                }
                Locale::ZhCn => "本地会话没有可接纳启动探针的客户端连接 容量。\n".to_owned(),
            },
            FailureKind::TransportLoss if local_runtime => match self.locale {
                Locale::EnUs => {
                    "The connection to the local session was lost during the start admission.\n"
                        .to_owned()
                }
                Locale::ZhCn => "与本地会话的连接在启动准入期间中断。\n".to_owned(),
            },
            FailureKind::InvalidUsage => self.cli_usage(failure.usage.as_deref()),
            FailureKind::InvalidIdentifier => {
                let resource = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("resource"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("project");
                let target = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("target"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                self.cli_invalid_identifier(resource, target, failure_list_command(failure))
            }
            FailureKind::NotFound
                if failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("reason"))
                    .and_then(|reason| reason.as_str())
                    == Some(crate::cli_outcome::PANEL_WITHOUT_TERMINAL) =>
            {
                let (_, target) = failure_target(failure);
                self.cli_panel_without_terminal(&target, failure_list_command(failure))
            }
            FailureKind::NotFound => {
                let (resource, target) = failure_target(failure);
                self.cli_not_found(resource, &target, failure_list_command(failure))
            }
            FailureKind::Ambiguous => {
                let (resource, target) = failure_target(failure);
                self.cli_ambiguous(resource, &target, failure)
            }
            FailureKind::Denied => {
                let command = failure
                    .source
                    .as_ref()
                    .and_then(|source| source.get("kind"))
                    .and_then(|value| value.as_str())
                    == Some("workbench-command");
                match (self.locale, command) {
                    (Locale::EnUs, true) => {
                        "The local session denied the command; nothing was applied.\n".to_owned()
                    }
                    (Locale::EnUs, false) => {
                        "The local session denied the read request.\n".to_owned()
                    }
                    (Locale::ZhCn, true) => {
                        "本地会话拒绝了该命令；未应用任何修改。\n".to_owned()
                    }
                    (Locale::ZhCn, false) => "本地会话拒绝了读取请求。\n".to_owned(),
                }
            }
            FailureKind::Rejected => {
                let reason = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("reason"))
                    .and_then(|value| value.as_str())
                    .filter(|reason| !reason.is_empty());
                // A refusal without a stable reason omits the parenthetical instead of printing `()`.
                match (self.locale, reason) {
                    (_, Some("launch-request-too-large")) => {
                        format!("{}\n", self.locale.launch_request_too_large())
                    }
                    (Locale::EnUs, _) if failure.is_split_limit() => {
                        "This place is split too many times already: choose another place or a new Tab. Nothing was applied.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, _) if failure.is_split_limit() => {
                        "这里拆分的次数已达上限：请换个位置，或新建标签页。未应用任何修改。\n".to_owned()
                    }
                    (Locale::EnUs, Some("worktree")) => {
                        "A worktree stays with its repository, so its Workspace cannot change machine. Nothing was applied.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, Some("worktree")) => {
                        "worktree 跟着它的仓库，不能换机器。未应用任何修改。\n".to_owned()
                    }
                    (_, Some(reason)) if Self::is_branch_removal(failure) => {
                        self.cli_branch_removal_refusal(reason, failure)
                    }
                    (Locale::EnUs, Some("content-unsaved")) => {
                        "A window holds unsaved changes to this file: save or discard them there first. Nothing was closed.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, Some("content-unsaved")) => {
                        "有窗口中存在该文件未保存的修改：请先在那里保存或放弃修改。未关闭任何内容。\n"
                            .to_owned()
                    }
                    (Locale::EnUs, Some("page-unsaved")) => {
                        "The page asks before it is left, as a page with unsent input does: only a person can close it, in Desktop. Nothing was closed.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, Some("page-unsaved")) => {
                        "这个网页要求离开前确认，例如有没提交的输入：只有人能在桌面端关闭它。未关闭任何内容。\n"
                            .to_owned()
                    }
                    (Locale::EnUs, Some("area-unavailable")) => {
                        "That Area cannot take it: name an Area of Tabs, not the File Bar. Nothing was applied.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, Some("area-unavailable")) => {
                        "该区域无法接收：请指定一个标签页区域，而不是文件栏。未应用任何修改。\n"
                            .to_owned()
                    }
                    (Locale::EnUs, Some("main-terminal")) => {
                        "This is its Panel's main terminal, which closes only with its Panel: use orchbee panel close. Nothing was closed.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, Some("main-terminal")) => {
                        "这是面板的主终端，只能随面板一起关闭：请使用 orchbee panel close。未关闭任何终端。\n"
                            .to_owned()
                    }
                    (Locale::EnUs, Some(reason)) => {
                        format!("The local session rejected the command ({reason}); nothing was applied.\n")
                    }
                    (Locale::EnUs, None) => {
                        "The local session rejected the command; nothing was applied.\n".to_owned()
                    }
                    (Locale::ZhCn, Some(reason)) => {
                        format!("本地会话拒绝了该命令（{reason}）；未应用任何修改。\n")
                    }
                    (Locale::ZhCn, None) => "本地会话拒绝了该命令；未应用任何修改。\n".to_owned(),
                }
            }
            FailureKind::OutcomeUnknown => match self.locale {
                Locale::EnUs => {
                    "The command's outcome is unknown: the request may or may not have been applied.\nIt was not retried — inspect the Workbench state before deciding whether to repeat it.\n".to_owned()
                }
                Locale::ZhCn => {
                    "命令结果未知：请求可能已应用，也可能未应用。\n该命令未被重试——请先检查 Workbench 状态，再决定是否重复执行。\n".to_owned()
                }
            },
            FailureKind::ServiceUnavailable => self.cli_service_unavailable(failure),
            FailureKind::ConnectionCapacity => match self.locale {
                Locale::EnUs => {
                    "The local session has no Client Connection capacity for this query.\n".to_owned()
                }
                Locale::ZhCn => "本地会话没有可接纳本次查询的客户端连接 容量。\n".to_owned(),
            },
            FailureKind::TransportLoss => {
                let stage = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("stage"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("");
                match (self.locale, stage) {
                    (Locale::EnUs, "command") => {
                        "The connection to the local session failed before the command could be submitted; nothing was sent.\n".to_owned()
                    }
                    (Locale::ZhCn, "command") => {
                        "与本地会话的连接在命令提交前失败；未发送任何内容。\n".to_owned()
                    }
                    (Locale::EnUs, "viewer") => {
                        "The connection to the local session was lost during the terminal read.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, "viewer") => "与本地会话的连接在终端读取期间中断。\n".to_owned(),
                    (Locale::EnUs, "terminal-runtime") => {
                        "The connection to the local session was lost while reading its terminal state.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, "terminal-runtime") => {
                        "与本地会话的连接在读取终端状态期间中断。\n".to_owned()
                    }
                    (Locale::EnUs, _) => {
                        "The connection to the local session was lost before a snapshot arrived.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, _) => "与本地会话的连接在快照返回前中断。\n".to_owned(),
                }
            }
            FailureKind::ProtocolInvalid => match self.locale {
                Locale::EnUs => {
                    "The local session answered with an invalid protocol response.\n".to_owned()
                }
                Locale::ZhCn => "本地会话返回了无效的协议响应。\n".to_owned(),
            },
            FailureKind::Incompatible => self.cli_incompatible(failure),
            FailureKind::CheckFailed => self.cli_check_failed(failure),
            // An Agent wait names the conditions it was waiting for.
            FailureKind::Timeout if failure.waited().is_some() => self.cli_agent_timeout(failure),
            FailureKind::Timeout => {
                // The diagnosis names the deadline that elapsed: the
                // `terminal send` source stage (`stage:"input"`) read input
                // and awaited nothing; a marked wait names the outcome it
                // awaited while the local session kept answering; every
                // other producer waited on the local session.
                let input_stage = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("stage"))
                    .and_then(|value| value.as_str())
                    == Some("input");
                match (self.locale, input_stage, failure.awaited()) {
                    (Locale::EnUs, true, _) => {
                        "The declared input could not be read within the time limit; nothing was sent.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, true, _) => "声明的输入未能在时限内读取；未发送任何内容。\n".to_owned(),
                    (Locale::EnUs, false, Some(Awaited::TerminalText)) => {
                        "The wait deadline elapsed before the text appeared in the terminal.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, false, Some(Awaited::TerminalText)) => {
                        "等待期限内终端中未出现目标文本。\n".to_owned()
                    }
                    (Locale::EnUs, false, Some(Awaited::CloseFinished)) => {
                        "The wait deadline elapsed before the close was confirmed finished.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, false, Some(Awaited::CloseFinished)) => {
                        "等待期限内未能确认关闭已完成。\n".to_owned()
                    }
                    (Locale::EnUs, false, None) => {
                        "The local session did not answer within the time limit.\n".to_owned()
                    }
                    (Locale::ZhCn, false, None) => "本地会话未在时限内应答。\n".to_owned(),
                }
            }
            FailureKind::Cancelled => {
                // The diagnosis names what the interrupt cut short: the
                // `terminal send` source read, a wait for an outcome, or
                // otherwise the command itself — which never cancels work
                // the local session already accepted.
                let input_stage = failure
                    .details
                    .as_ref()
                    .and_then(|details| details.get("stage"))
                    .and_then(|value| value.as_str())
                    == Some("input");
                let waiting = failure.awaited().is_some() || failure.waited().is_some();
                match (self.locale, input_stage, waiting) {
                    (Locale::EnUs, true, _) => {
                        "Reading the declared input was cancelled; nothing was sent.\n".to_owned()
                    }
                    (Locale::ZhCn, true, _) => "声明输入的读取已被取消；未发送任何内容。\n".to_owned(),
                    (Locale::EnUs, false, true) => {
                        "The wait was cancelled; no match is reported.\n".to_owned()
                    }
                    (Locale::ZhCn, false, true) => "等待已被取消；未报告任何匹配。\n".to_owned(),
                    (Locale::EnUs, false, false) => "The command was interrupted.\n".to_owned(),
                    (Locale::ZhCn, false, false) => "命令已中断。\n".to_owned(),
                }
            }
            FailureKind::OutputTooLarge => match self.locale {
                Locale::EnUs => {
                    "The result exceeded the 8 MiB output bound; nothing was written.\n".to_owned()
                }
                Locale::ZhCn => "结果超过 8 MiB 输出上限；未写出任何内容。\n".to_owned(),
            },
            FailureKind::InternalFailure => match self.locale {
                Locale::EnUs => "The CLI hit an internal failure; no data was written.\n".to_owned(),
                Locale::ZhCn => "CLI 发生内部错误；未写出任何数据。\n".to_owned(),
            },
        }
    }

    fn cli_invalid_identifier(self, resource: &str, target: &str, list: &str) -> String {
        let escaped = crate::cli_text::escape::quoted(target);
        let handle = format!("{resource}:{target}");
        // A handle keeps its kind in front of its number.
        let meant = target.starts_with("0x") && crate::invocation::names_handle(&handle);
        let refusal = match self.locale {
            Locale::EnUs if meant => {
                format!("Invalid {resource} identifier {escaped}. Did you mean \"{handle}\"?")
            }
            Locale::ZhCn if meant => {
                format!("无效的 {resource} 标识符 {escaped}。是否要输入 \"{handle}\"？")
            }
            Locale::EnUs => format!("Invalid {resource} identifier {escaped}."),
            Locale::ZhCn => format!("无效的 {resource} 标识符 {escaped}。"),
        };
        self.cli_with_list_hint(&refusal, list)
    }

    fn cli_not_found(self, resource: &str, target: &str, list: &str) -> String {
        let escaped = crate::cli_text::escape::quoted(target);
        let refusal = match self.locale {
            Locale::EnUs => format!("No {resource} matches {escaped}."),
            Locale::ZhCn => format!("没有与 {escaped} 匹配的 {resource}。"),
        };
        self.cli_with_list_hint(&refusal, list)
    }

    /// A Panel named for a terminal that holds none, only other contents such as files.
    fn cli_panel_without_terminal(self, target: &str, list: &str) -> String {
        let escaped = crate::cli_text::escape::quoted(target);
        let refusal = match self.locale {
            Locale::EnUs => format!("Panel {escaped} holds no terminal."),
            Locale::ZhCn => format!("面板 {escaped} 里没有终端。"),
        };
        self.cli_with_list_hint(&refusal, list)
    }

    /// A layout export refused because a Panel of the Tab shows a view without a file, which
    /// lives only in editor state an export never writes.
    fn cli_layout_view_unsupported(self) -> &'static str {
        match self.locale {
            Locale::EnUs => {
                "A Panel in this Tab shows a view without a file, such as changes or a search editor; a layout holds only terminals, files and pages.\n"
            }
            Locale::ZhCn => {
                "此标签页中有面板显示的不是单个文件（例如更改或搜索编辑器）；布局只能包含终端、文件和网页。\n"
            }
        }
    }

    /// Every not-found and invalid-identifier refusal ends with the one command
    /// that lists the valid targets, so the next step is always visible.
    pub(super) fn cli_with_list_hint(self, refusal: &str, list: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("{refusal} Run '{list}' to see valid targets.\n"),
            Locale::ZhCn => format!("{refusal}请运行 ‘{list}’ 查看可用目标。\n"),
        }
    }

    /// The bounded candidate list and the true total: list handles with
    /// labels when the resolver supplied them, otherwise the JSON identifiers.
    fn cli_ambiguous(self, resource: &str, target: &str, failure: &Failure) -> String {
        let escaped = crate::cli_text::escape::quoted(target);
        let details = failure.details.as_ref();
        let ids = || {
            details
                .and_then(|details| details.get("candidates"))
                .and_then(|value| value.as_array())
                .into_iter()
                .flatten()
                .filter_map(|value| value.as_str())
        };
        // A target that already is a candidate's full ID names a terminal and a Panel at once.
        if let Some([terminal, panel]) = failure.candidate_lines()
            && ids().any(|id| id == target)
        {
            return match self.locale {
                Locale::EnUs => format!(
                    "This ID names both a terminal and a Panel. Use {terminal} for the terminal or {panel} for the Panel.\n"
                ),
                Locale::ZhCn => format!(
                    "此 ID 同时对应一个终端和一个面板。请用 {terminal} 指定该终端，或用 {panel} 指定该面板。\n"
                ),
            };
        }
        let listed: Vec<String> = match failure.candidate_lines() {
            Some(lines) => lines.to_vec(),
            None => ids().map(str::to_owned).collect(),
        };
        let total = details
            .and_then(|details| details.get("totalCount"))
            .and_then(serde_json::Value::as_u64)
            .map_or(listed.len(), |total| {
                usize::try_from(total).unwrap_or(usize::MAX)
            });
        if listed.is_empty() {
            return match self.locale {
                Locale::EnUs => {
                    format!("More than one {resource} matches {escaped}; use its exact ID.\n")
                }
                Locale::ZhCn => format!("多个 {resource} 与 {escaped} 匹配；请使用精确 ID。\n"),
            };
        }
        let more = if total > listed.len() { ", …" } else { "" };
        let list = listed.join(", ");
        match self.locale {
            Locale::EnUs => format!(
                "{total} {resource} candidates match {escaped}: {list}{more}. Use one of these handles or the full ID.\n"
            ),
            Locale::ZhCn => format!(
                "共有 {total} 个 {resource} 与 {escaped} 匹配：{list}{more}。请改用其中一个句柄或完整 ID。\n"
            ),
        }
    }

    fn cli_service_unavailable(self, failure: &Failure) -> String {
        self.cli_service_unavailable_for_selection(
            failure,
            crate::local_activation::selected_session_name().as_deref(),
        )
    }

    pub(crate) fn cli_service_unavailable_for_selection(
        self,
        failure: &Failure,
        selected_session: Option<&str>,
    ) -> String {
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
            .and_then(|value| value.as_str());
        match (self.locale, stage) {
            // A known directory cause is an input to check, not a transient Session fault.
            (Locale::EnUs, "command") if reason == Some("directory-unavailable") => {
                "The working directory is unavailable: it may not exist or may not be accessible. Check the path; nothing was applied.\n"
                    .to_owned()
            }
            (Locale::ZhCn, "command") if reason == Some("directory-unavailable") => {
                "工作目录不可用：目录可能不存在或无法访问。请检查路径；未应用任何修改。\n".to_owned()
            }
            // A checkout that is gone and that Git forgot has no branch to read, however often the
            // command runs again.
            (Locale::EnUs, "branch-removal") => {
                "Couldn't read which branch the checkout has, so nothing was removed. Run the command again, or without --delete-branch to keep the branch.\n"
                    .to_owned()
            }
            (Locale::ZhCn, "branch-removal") => {
                "没能读取检出目录的分支，因此未移除任何内容。请重新运行；若要保留分支，请去掉 --delete-branch。\n"
                    .to_owned()
            }
            // The Session's terminal bound frees only as terminals close, so retrying alone waits.
            (Locale::EnUs, "command") if reason == Some("terminal-limit-reached") => {
                "This session reached its 1,024-terminal limit. Close some terminals, then try again; nothing was applied.\n"
                    .to_owned()
            }
            (Locale::ZhCn, "command") if reason == Some("terminal-limit-reached") => {
                "此会话已达到 1,024 个终端的上限。请关闭一些终端后再试；未应用任何修改。\n".to_owned()
            }
            // Nothing connects a machine a person disconnected, so the words say how to, as the TUI
            // and Desktop do. A change of machine names the machine it was for, and a Workspace's
            // also says why its folder there did not take it.
            (Locale::EnUs, "command") if reason == Some("machine-disconnected") => {
                match failure.machine_name() {
                    Some(name) if failure.workspace_machine() => format!(
                        "{} is disconnected, and this Workspace has no folder there yet. To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'. Nothing was applied.\n",
                        crate::cli_text::escape::unquoted(name)
                    ),
                    Some(name) => format!(
                        "{} is disconnected. To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'. Nothing was applied.\n",
                        crate::cli_text::escape::unquoted(name)
                    ),
                    None => "This Workspace's machine is disconnected. To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'. Nothing was applied.\n"
                        .to_owned(),
                }
            }
            (Locale::ZhCn, "command") if reason == Some("machine-disconnected") => {
                match failure.machine_name() {
                    Some(name) if failure.workspace_machine() => format!(
                        "{} 已断开，且此工作区在那里还没有文件夹。要连接它，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。未应用任何修改。\n",
                        crate::cli_text::escape::unquoted(name)
                    ),
                    Some(name) => format!(
                        "{} 已断开。要连接它，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。未应用任何修改。\n",
                        crate::cli_text::escape::unquoted(name)
                    ),
                    None => "此工作区所在的机器已断开。要连接它，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。未应用任何修改。\n"
                        .to_owned(),
                }
            }
            // `~`, `home` and an omitted folder of a terminal on another machine name its home,
            // which that machine reports; a path written out needs no answer from it.
            (Locale::EnUs, "machine-home") => format!(
                "{} did not report its home folder. Give --cwd an absolute path on that machine, or try again; nothing was applied.\n",
                crate::cli_text::escape::unquoted(failure.machine_name().unwrap_or("The machine"))
            ),
            (Locale::ZhCn, "machine-home") => format!(
                "{} 没有报告它的主目录。请为 --cwd 指定那台机器上的绝对路径，或稍后重试；未应用任何修改。\n",
                crate::cli_text::escape::unquoted(failure.machine_name().unwrap_or("那台机器"))
            ),
            (Locale::EnUs, "admission") if reason == Some("stopping") => {
                "The local session is shutting down and accepts no new requests.\n".to_owned()
            }
            (Locale::ZhCn, "admission") if reason == Some("stopping") => {
                "本地会话正在关闭，不再接受新请求。\n".to_owned()
            }
            (Locale::EnUs, "platform") => {
                "This command is unavailable on this platform.\n".to_owned()
            }
            (Locale::ZhCn, "platform") => "当前平台尚不支持此命令。\n".to_owned(),
            (Locale::EnUs, "release") => {
                "This feature is not available in this release.\n".to_owned()
            }
            (Locale::ZhCn, "release") => "当前发布版本暂不提供此功能。\n".to_owned(),
            (Locale::EnUs, "discovery") | (Locale::ZhCn, "discovery") => {
                self.cli_missing_session(selected_session)
            }
            (Locale::EnUs, "snapshot") => {
                "The local session could not produce a snapshot right now.\n".to_owned()
            }
            (Locale::ZhCn, "snapshot") => "本地会话当前无法产出快照。\n".to_owned(),
            (Locale::EnUs, "terminal-runtime") => {
                "The local session could not report its terminal state right now.\n".to_owned()
            }
            (Locale::ZhCn, "terminal-runtime") => "本地会话当前无法报告终端状态。\n".to_owned(),
            (_, "viewer") => self.cli_viewer_unavailable(reason).to_owned(),
            (Locale::EnUs, "command") => {
                "The local session could not execute the command right now; nothing was applied.\n"
                    .to_owned()
            }
            (Locale::ZhCn, "command") => "本地会话当前无法执行该命令；未应用任何修改。\n".to_owned(),
            (Locale::EnUs, _) => {
                "The local session could not admit this query connection.\n".to_owned()
            }
            (Locale::ZhCn, _) => "本地会话无法接纳本次查询连接。\n".to_owned(),
        }
    }

    /// Viewer-stage unavailability: the typed Host reason stays in the JSON
    /// details; text names the cause in words and one next step.
    fn cli_viewer_unavailable(self, reason: Option<&str>) -> &'static str {
        match (self.locale, reason) {
            (Locale::EnUs, None) => {
                "The terminal could not be observed for reading right now. Retry the command shortly.\n"
            }
            (Locale::ZhCn, None) => "该终端当前无法进行读取观察。请稍后重试该命令。\n",
            (Locale::EnUs, Some("stale-revision" | "stale-generation")) => {
                "The terminal output kept changing, so no consistent copy could be read before the deadline. Retry the read once the output settles.\n"
            }
            (Locale::ZhCn, Some("stale-revision" | "stale-generation")) => {
                "终端输出持续变化，截止时间前未能读取一致的内容。请在输出稳定后重试读取。\n"
            }
            (Locale::EnUs, Some("history-evicted")) => {
                "The requested terminal history was discarded while it was being read. Retry the read with fewer lines.\n"
            }
            (Locale::ZhCn, Some("history-evicted")) => {
                "所请求的终端历史在读取过程中已被丢弃。请减少行数后重试读取。\n"
            }
            (Locale::EnUs, Some(_)) => {
                "The terminal history could not be read right now. Retry the read shortly.\n"
            }
            (Locale::ZhCn, Some(_)) => "该终端的历史当前无法读取。请稍后重试读取。\n",
        }
    }

    pub(crate) fn cli_missing_session(self, selected: Option<&str>) -> String {
        match (self.locale, selected) {
            (Locale::EnUs, Some(name)) => format!(
                "No running local session named `{name}` was found. Start it with: orchbee --session {name} server start.\n"
            ),
            (Locale::ZhCn, Some(name)) => format!(
                "未找到名为 `{name}` 的运行中本地会话。请运行：orchbee --session {name} server start。\n"
            ),
            (Locale::EnUs, None) => "No running local session was found for this user. Start one with: orchbee server start.\n".to_owned(),
            (Locale::ZhCn, None) => "未找到当前用户正在运行的本地会话。请运行：orchbee server start。\n".to_owned(),
        }
    }

    fn cli_check_failed(self, failure: &Failure) -> String {
        let stage = failure
            .details
            .as_ref()
            .and_then(|details| details.get("stage"))
            .and_then(|value| value.as_str())
            .unwrap_or("");
        // A refused item reads as the TUI words it, whichever step met it.
        if let Some(refusal) = failure.refused() {
            return self
                .locale
                .startup_failure(&crate::local_startup::StartupFailure::Refused(Box::new(
                    refusal.clone(),
                )))
                .into_owned();
        }
        match (self.locale, stage) {
            (_, "cohort") => self.cli_cohort_failure(failure),
            (Locale::EnUs, "platform") => "config check is supported on Linux only.\n".to_owned(),
            (Locale::ZhCn, "platform") => "config check 仅在 Linux 上受支持。\n".to_owned(),
            (Locale::EnUs, "socket") => {
                "A local session socket failed its safety checks.\n".to_owned()
            }
            (Locale::ZhCn, "socket") => "本地会话套接字未通过安全检查。\n".to_owned(),
            (Locale::EnUs, "runtime-directory") => {
                "The local session runtime directory failed its safety checks.\n".to_owned()
            }
            (Locale::ZhCn, "runtime-directory") => "本地会话运行时目录未通过安全检查。\n".to_owned(),
            (Locale::EnUs, "data-root") => {
                "The data folder is missing, invalid, or unsafe.\n".to_owned()
            }
            (Locale::ZhCn, "data-root") => "数据文件夹缺失、无效或不安全。\n".to_owned(),
            (Locale::EnUs, "probe") => {
                "The directory is not a Git repository, or Git does not trust its owner. Run `git status` in that directory to see which.\n".to_owned()
            }
            (Locale::ZhCn, "probe") => {
                "该目录不是 Git 仓库，或 Git 不信任其所有者。请在该目录运行 `git status` 查看原因。\n".to_owned()
            }
            (Locale::EnUs, "list") => "Git could not list the repository's worktrees.\n".to_owned(),
            (Locale::ZhCn, "list") => "Git 无法列出该仓库的 worktree。\n".to_owned(),
            (Locale::EnUs, _) => "The runtime base is missing, invalid, or unsafe.\n".to_owned(),
            (Locale::ZhCn, _) => "运行时基座缺失、无效或不安全。\n".to_owned(),
        }
    }

    /// A handshake refusal shares the startup copy, which names the older side; a cohort check
    /// that found this installation's files changed says so, since no Session is involved; any
    /// other mismatch concerns this installation.
    fn is_branch_removal(failure: &Failure) -> bool {
        failure
            .details
            .as_ref()
            .and_then(|details| details.get("stage"))
            .and_then(|value| value.as_str())
            == Some("branch-removal")
    }

    /// Why `worktree remove --delete-branch` removed nothing.
    fn cli_branch_removal_refusal(self, reason: &str, failure: &Failure) -> String {
        if let Some(message) = self.cli_branches_removal_refusal(reason, failure) {
            return message;
        }
        match (self.locale, reason) {
            (Locale::EnUs, "detached") => {
                "The checkout has no branch checked out, so there is no branch to delete. Nothing was removed.\n"
            }
            (Locale::ZhCn, "detached") => "检出目录没有检出任何分支，没有可删除的分支。未移除任何内容。\n",
            (Locale::EnUs, "protected") => {
                "Orchbee keeps this branch: it is the base or default branch, or another checkout has it. Nothing was removed; run the command without --delete-branch.\n"
            }
            (Locale::ZhCn, "protected") => {
                "Orchbee 会保留这个分支：它是基准分支或默认分支，或者另一个检出目录正在使用它。未移除任何内容；请去掉 --delete-branch 再运行。\n"
            }
            (Locale::EnUs, "unmerged") => {
                "The branch has commits that aren't merged and would be lost. Nothing was removed; add --force to delete it anyway.\n"
            }
            (Locale::ZhCn, "unmerged") => {
                "这个分支有尚未合入的提交，删除后无法恢复。未移除任何内容；确定要删除请加上 --force。\n"
            }
            (Locale::EnUs, _) => {
                "The Workspace changed while its branch was read. Nothing was removed; run the command again.\n"
            }
            (Locale::ZhCn, _) => "读取分支时工作区发生了变化。未移除任何内容；请重新运行命令。\n",
        }
        .to_owned()
    }

    /// The same for a Workspace that has worktrees of several repositories, which are named.
    fn cli_branches_removal_refusal(self, reason: &str, failure: &Failure) -> Option<String> {
        let names: Vec<_> = failure
            .details
            .as_ref()?
            .get("repositories")?
            .as_array()?
            .iter()
            .filter_map(|name| name.as_str().map(crate::cli_text::escape::escape))
            .collect();
        let names = names.join(", ");
        Some(match (self.locale, reason) {
            (Locale::EnUs, "unmerged") => format!(
                "The branches of these repositories have commits that aren't merged and would be lost: {names}. Nothing was removed; add --force to delete them anyway.\n"
            ),
            (Locale::ZhCn, "unmerged") => format!(
                "这些仓库的分支有尚未合入的提交，删除后无法恢复：{names}。未移除任何内容；确定要删除请加上 --force。\n"
            ),
            (Locale::EnUs, _) => format!(
                "None of these repositories has a branch to delete here: {names}. Each has no branch checked out, its base or default branch, or one that another checkout has. Nothing was removed; run the command without --delete-branch.\n"
            ),
            (Locale::ZhCn, _) => format!(
                "这些仓库在这里都没有可删除的分支：{names}。它们没有检出任何分支，或检出的是基准分支、默认分支或另一个检出目录正在使用的分支。未移除任何内容；请去掉 --delete-branch 再运行。\n"
            ),
        })
    }

    fn cli_incompatible(self, failure: &Failure) -> String {
        use crate::local_activation::{RefusedVersions, StartupFailure};
        let detail = |name: &str| {
            failure
                .details
                .as_ref()
                .and_then(|details| details.get(name))
                .and_then(|value| value.as_str())
        };
        let versions = || {
            Box::new(RefusedVersions {
                client: detail("clientVersion")
                    .unwrap_or(crate::local_client::CLIENT_VERSION)
                    .to_owned(),
                session: detail("sessionVersion").map(str::to_owned),
            })
        };
        if detail("stage") == Some("cohort") {
            return self.cli_cohort_failure(failure);
        }
        if detail("stage") == Some("data-root") {
            let layout = failure
                .details
                .as_ref()
                .and_then(|details| details.get("layout"))
                .and_then(serde_json::Value::as_u64);
            let refusal = match layout {
                Some(layout) => orchbee_local_runtime::LayoutRefusal::Newer {
                    layout,
                    newest_version: detail("newestVersion").map(str::to_owned),
                },
                None => orchbee_local_runtime::LayoutRefusal::Unreadable,
            };
            let root = std::path::Path::new(detail("dataRoot").unwrap_or_default());
            return self.locale.data_root_layout_refusal(root, &refusal);
        }
        let refusal = match detail("reason") {
            Some("client-too-old") => StartupFailure::ClientTooOld(versions()),
            Some("session-too-old") => StartupFailure::SessionTooOld(versions()),
            Some("environment-mismatch") => StartupFailure::OtherEnvironment,
            Some("fingerprint-mismatch") => StartupFailure::DevelopmentBuildMismatch,
            Some("project-identity") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot give a Project an ID from another Session.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法让项目使用另一个会话的 ID。\n",
                }
                .to_owned();
            }
            Some("child-terminal-actions") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot close one child terminal alone.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法单独关闭一个子终端。\n",
                }
                .to_owned();
            }
            Some("terminal-focus") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot focus one exact terminal.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法聚焦到指定的终端。\n",
                }
                .to_owned();
            }
            Some("workbench-areas") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot move, show or close one Panel content.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法移动、显示或关闭单项面板内容。\n",
                }
                .to_owned();
            }
            Some("workbench-local-pages") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot show a file as a web page.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法把文件显示为网页。\n",
                }
                .to_owned();
            }
            Some("machine-placement") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot choose the machine a Tab or terminal runs on.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法选择标签页或终端运行在哪台机器上。\n",
                }
                .to_owned();
            }
            Some("workbench-processes") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot show or stop what runs in its terminals.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法显示或停止其终端里运行的程序。\n",
                }
                .to_owned();
            }
            Some("worktree-branch-removal") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot delete a worktree's branch. Nothing was removed; run the command without --delete-branch to keep the branch.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法删除 worktree 的分支。未移除任何内容；去掉 --delete-branch 再运行即可保留分支。\n",
                }
                .to_owned();
            }
            Some("worktree-sets") => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running Session was started by an earlier Orchbee and cannot list repositories, make worktrees in several of them, or delete a worktree that no Workspace has. Nothing was changed; without --repository, 'orchbee worktree create' makes a worktree in a single repository.\n"
                    }
                    Locale::ZhCn => "正在运行的会话由较早的 Orchbee 启动，无法列出仓库、在多个仓库中创建 worktree，也无法删除没有工作区的 worktree。未做任何改动；不加 --repository 时，'orchbee worktree create' 会在单个仓库中创建。\n",
                }
                .to_owned();
            }
            _ => {
                return match self.locale {
                    Locale::EnUs => {
                        "The running local session is incompatible with this Orchbee installation.\n"
                    }
                    Locale::ZhCn => "正在运行的本地会话与此 Orchbee 安装不兼容。\n",
                }
                .to_owned();
            }
        };
        self.locale.startup_failure(&refusal).into_owned()
    }

    /// Why this installation's files could not be checked. Only a check that came to its end says
    /// anything about the files.
    pub(crate) fn cli_cohort_failure(self, failure: &Failure) -> String {
        if !failure.check_ran_out_of_time() {
            return self.cli_cohort_diagnostic(failure.missing_artifact());
        }
        match self.locale {
            Locale::EnUs => {
                "Checking the files of this Orchbee installation took too long. The computer may be busy; run the command again.\n"
            }
            Locale::ZhCn => "检查此 Orchbee 安装的文件用时过长，电脑可能正忙。请重新运行命令。\n",
        }
        .to_owned()
    }

    pub(crate) fn cli_cohort_diagnostic(self, missing_artifact: Option<&str>) -> String {
        let io_details = if cfg!(windows) {
            match self.locale {
                Locale::EnUs => " Run `orchbee doctor --format json` for I/O details.",
                Locale::ZhCn => "运行 `orchbee doctor --format json` 查看 I/O 详情。",
            }
        } else {
            ""
        };
        match (self.locale, missing_artifact) {
            (Locale::EnUs, Some(name)) => format!(
                "Required file `{name}` is missing from this Orchbee installation. Rebuild or reinstall the complete application.{io_details}\n"
            ),
            (Locale::ZhCn, Some(name)) => format!(
                "此 Orchbee 安装缺少必需的文件 `{name}`。请重新构建或重新安装完整应用。{io_details}\n"
            ),
            (Locale::EnUs, None) => format!(
                "This Orchbee installation could not be validated. Verify that all of its files are present, readable, and unchanged.{io_details}\n"
            ),
            (Locale::ZhCn, None) => format!(
                "无法验证此 Orchbee 安装。请确认其所有文件均存在、可读取且未被修改。{io_details}\n"
            ),
        }
    }

    pub(crate) const fn cli_output_failed(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Writing the result to stdout failed.\n",
            Locale::ZhCn => "向标准输出写入结果失败。\n",
        }
    }

    pub(crate) const fn cli_config_failed(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "One or more configuration checks failed.\n",
            Locale::ZhCn => "一项或多项配置检查失败。\n",
        }
    }

    /// The startup diagnostic when a derived Session socket path cannot fit one
    /// socket address on this platform.
    pub(crate) const fn cli_socket_path_too_long(self) -> &'static str {
        self.locale.socket_path_too_long()
    }
}

/// A full path the data root's variables take on this system, which a refusal shows as an example:
/// the data folder itself for `ORCHBEE_HOME`, otherwise the home folder it sits in.
const fn data_root_example(data_folder: bool) -> &'static str {
    match (cfg!(windows), cfg!(target_os = "macos"), data_folder) {
        (true, _, true) => r"C:\Users\you\.orchbee",
        (true, _, false) => r"C:\Users\you",
        (false, true, true) => "/Users/you/.orchbee",
        (false, true, false) => "/Users/you",
        (false, false, true) => "/home/you/.orchbee",
        (false, false, false) => "/home/you",
    }
}
