//! Formats named-Session discovery and deletion facts without probing storage or stopping a Session.
use super::Locale;
use crate::cli_outcome::SessionState;
use crate::invocation::CommandPath;
use orchbee_local_runtime::NamedSessionDeleteReason as Reason;

impl super::CliText {
    pub(crate) fn cli_session_state(self, state: SessionState) -> &'static str {
        match self.locale {
            Locale::EnUs => match state {
                SessionState::Absent => "not created",
                SessionState::Deleting => "delete incomplete",
                SessionState::RecoveryRequired => "recovery required",
                _ => state.token(),
            },
            Locale::ZhCn => match state {
                SessionState::Running => "运行中",
                SessionState::Stopping => "停止中",
                SessionState::Stopped => "已停止",
                SessionState::Absent => "尚未创建",
                SessionState::Starting => "启动中",
                SessionState::Deleting => "删除未完成",
                SessionState::RecoveryRequired => "需要恢复",
                SessionState::Recoverable => "可自动恢复",
                SessionState::Unreadable => "不可读",
            },
        }
    }

    pub(crate) fn cli_session_create(
        self,
        name: &str,
        copy: Option<&str>,
        reason: Option<&str>,
    ) -> String {
        let name = crate::cli_text::escape::escape(name);
        let copy = copy.map(crate::cli_text::escape::escape);
        let message = match (self.locale, reason, copy) {
            (Locale::EnUs, None, None) => {
                "Created the session with the default settings and no saved machines.".to_owned()
            }
            (Locale::ZhCn, None, None) => "已创建会话，使用默认设置，没有已保存的机器。".to_owned(),
            (Locale::EnUs, None, Some(copy)) => {
                format!("Created the session with the Agent settings and saved machines of {copy}.")
            }
            (Locale::ZhCn, None, Some(copy)) => {
                format!("已创建会话，带有 {copy} 的 Agent 设置和已保存的机器。")
            }
            (Locale::EnUs, Some("not-found"), Some(copy)) => {
                format!("No session named {copy} exists to copy.")
            }
            (Locale::ZhCn, Some("not-found"), Some(copy)) => format!("没有可复制的会话 {copy}。"),
            (Locale::EnUs, Some("deleting"), Some(copy)) => {
                format!("{copy} is being deleted, so it cannot be copied.")
            }
            (Locale::ZhCn, Some("deleting"), Some(copy)) => {
                format!("{copy} 正在删除，无法复制。")
            }
            (Locale::EnUs, Some("exists"), _) => "A session with this name already exists.".to_owned(),
            (Locale::ZhCn, Some("exists"), _) => "已有同名会话。".to_owned(),
            (Locale::EnUs, Some("settings"), _) => {
                "The settings to copy could not be read or saved; check them with orchbee config check."
                    .to_owned()
            }
            (Locale::ZhCn, Some("settings"), _) => {
                "无法读取或保存要复制的设置；请使用 orchbee config check 检查。".to_owned()
            }
            (_, Some(reason), _) => self.cli_session_change_refusal(reason).to_owned(),
        };
        format!("{name}: {message}\n")
    }

    pub(crate) fn cli_session_rename(
        self,
        name: &str,
        label: &str,
        outcome: &str,
        reason: Option<&str>,
    ) -> String {
        let name = crate::cli_text::escape::escape(name);
        let label = crate::cli_text::escape::quoted(label);
        let message = match (self.locale, reason, outcome) {
            (Locale::EnUs, None, "unchanged") => format!("The display name is already {label}."),
            (Locale::ZhCn, None, "unchanged") => format!("显示名称已是 {label}。"),
            (Locale::EnUs, None, _) => format!("The display name is now {label}."),
            (Locale::ZhCn, None, _) => format!("显示名称已改为 {label}。"),
            (Locale::EnUs, Some("not-found"), _) => "No session with this name exists.".to_owned(),
            (Locale::ZhCn, Some("not-found"), _) => "没有此名称的会话。".to_owned(),
            (Locale::EnUs, Some("deleting"), _) => {
                "The session is being deleted; repeat the same delete command to finish.".to_owned()
            }
            (Locale::ZhCn, Some("deleting"), _) => {
                "会话正在删除；再次执行相同的删除命令即可完成。".to_owned()
            }
            (_, Some(reason), _) => self.cli_session_change_refusal(reason).to_owned(),
        };
        format!("{name}: {message}\n")
    }

    /// The refusals `session create` and `session rename` share.
    fn cli_session_change_refusal(self, reason: &str) -> &'static str {
        match (self.locale, reason) {
            (Locale::EnUs, "in-use") => "Another session is starting or being deleted; try again.",
            (Locale::ZhCn, "in-use") => "有会话正在启动或删除；请重试。",
            (Locale::EnUs, "unreadable") => {
                "This version of Orchbee cannot read a session record; inspect it with orchbee config check."
            }
            (Locale::ZhCn, "unreadable") => {
                "此版本的 Orchbee 无法读取会话记录；请使用 orchbee config check 检查。"
            }
            (Locale::EnUs, _) => {
                "Session storage could not be written; check ownership and file sharing."
            }
            (Locale::ZhCn, _) => "无法写入会话存储；请检查所有权和文件占用。",
        }
    }

    pub(crate) fn cli_session_delete(
        self,
        name: &str,
        outcome: &str,
        reason: Option<Reason>,
    ) -> String {
        let name = crate::cli_text::escape::escape(name);
        let message = match (self.locale, reason) {
            (Locale::EnUs, Some(Reason::DefaultSession)) => {
                "The default session cannot be deleted."
            }
            (Locale::ZhCn, Some(Reason::DefaultSession)) => "不能删除默认会话。",
            (Locale::EnUs, Some(Reason::InUse)) => {
                "Session resources are in use; stop the session before deleting it."
            }
            (Locale::ZhCn, Some(Reason::InUse)) => "会话资源正在使用；请先停止会话再删除。",
            (Locale::EnUs, Some(Reason::RecoveryRequired)) => {
                "The session has no proven stopped state; inspect it with orchbee doctor."
            }
            (Locale::ZhCn, Some(Reason::RecoveryRequired)) => {
                "无法证明会话已停止；请使用 orchbee doctor 检查。"
            }
            (Locale::EnUs, Some(Reason::Filesystem)) => {
                "Session storage could not be admitted or removed; check ownership and file sharing."
            }
            (Locale::ZhCn, Some(Reason::Filesystem)) => {
                "无法准入或删除会话存储；请检查所有权和文件占用。"
            }
            (Locale::EnUs, Some(Reason::Unsupported)) => {
                "Session deletion is unavailable on this platform."
            }
            (Locale::ZhCn, Some(Reason::Unsupported)) => "此平台不支持删除会话。",
            (Locale::EnUs, Some(Reason::Interrupted)) => {
                "Deletion was interrupted and may have changed storage; inspect session list or repeat the same delete command."
            }
            (Locale::ZhCn, Some(Reason::Interrupted)) => {
                "删除已中断，存储可能已改变；请检查 session list 或再次执行相同删除命令。"
            }
            (Locale::EnUs, Some(Reason::TimedOut)) => "Session deletion reached its deadline.",
            (Locale::ZhCn, Some(Reason::TimedOut)) => "会话删除已超时。",
            (Locale::EnUs, None) if outcome == "absent" => "Session storage is already absent.",
            (Locale::ZhCn, None) if outcome == "absent" => "会话存储已不存在。",
            (Locale::EnUs, None) => "Deleted session storage.",
            (Locale::ZhCn, None) => "已删除会话存储。",
        };
        let recovery = match (self.locale, outcome) {
            (Locale::EnUs, "incomplete") => {
                " Deletion remains pending; resolve the cause and repeat the same delete command."
            }
            (Locale::ZhCn, "incomplete") => " 删除仍未完成；解决原因后请再次执行相同的删除命令。",
            _ => "",
        };
        format!("{name}: {message}{recovery}\n")
    }

    pub(crate) fn cli_session_command_help(
        self,
        path: CommandPath,
    ) -> crate::cli_text::HelpDetails {
        match (self.locale, path) {
            (Locale::EnUs, CommandPath::SessionList) => crate::cli_text::HelpDetails::new(
                "orchbee session list [--format text|json]",
                "Read local named sessions plus default without starting or creating them.\nAt most 256 entries, default first then the rest in the order they were created, with their display names, within one 5-second deadline.\nStates: running, stopping, stopped, absent, starting, deleting, recoverable, recovery-required.\nRecoverable is a guarded observation that all exact owners are gone; later startup checks again.\nUncertain state is not reported as stopped. Inventory is the data root's session folders.\nJSON emits orchbee.session.list v1.",
            ),
            (Locale::ZhCn, CommandPath::SessionList) => crate::cli_text::HelpDetails::new(
                "orchbee session list [--format text|json]",
                "只读列出本地命名会话及 default，不启动或创建会话。最多 256 条，default 在前，其余按创建先后排列并显示其显示名称，共用 5 秒期限。状态：running、stopping、stopped、absent、starting、deleting、recoverable、recovery-required。\nRecoverable 是当次受门保护的观察：全部确切所有者消失；稍后启动仍重新检查。不确定状态不会报告为已停止。清单来自数据根目录中的会话文件夹。\nJSON 输出 orchbee.session.list v1。",
            ),
            (Locale::EnUs, CommandPath::SessionCreate) => crate::cli_text::HelpDetails::new(
                "orchbee session create <name> [--label <label>] [--copy <session>] [--format text|json]",
                "Create a stopped local session; it starts the first time it is used, as --session <name> starts one.\n--label sets its display name: 1–64 characters in any language.\n--copy starts it with another session's Agent settings and saved machines, not its Projects, Workspaces or terminals.\nCopied machines keep their IDs, so the SSH answers this computer remembers for them still apply.\nA name another session has, in any letter case, is refused. JSON emits orchbee.session.create v1.",
            ),
            (Locale::ZhCn, CommandPath::SessionCreate) => crate::cli_text::HelpDetails::new(
                "orchbee session create <name> [--label <label>] [--copy <session>] [--format text|json]",
                "创建一个已停止的本地会话；第一次使用时启动，如同 --session <name> 启动会话。\n--label 设置显示名称：1–64 个字符，可用任何语言。\n--copy 让新会话带有另一个会话的 Agent 设置和已保存的机器，不复制其项目、工作区和终端。\n复制的机器保留原 ID，因此这台电脑为它们记住的 SSH 回答仍然适用。\n已被其他会话使用的名称（不区分大小写）会被拒绝。JSON 输出 orchbee.session.create v1。",
            ),
            (Locale::EnUs, CommandPath::SessionRename) => crate::cli_text::HelpDetails::new(
                "orchbee session rename <name> --label <label> [--format text|json]",
                "Set the display name of a local session: 1–64 characters in any language.\nThe name stays the session's folder and runtime name and never changes.\nJSON emits orchbee.session.rename v1.",
            ),
            (Locale::ZhCn, CommandPath::SessionRename) => crate::cli_text::HelpDetails::new(
                "orchbee session rename <name> --label <label> [--format text|json]",
                "设置本地会话的显示名称：1–64 个字符，可用任何语言。\n名称仍是会话的文件夹和运行时名称，不会改变。\nJSON 输出 orchbee.session.rename v1。",
            ),
            (Locale::EnUs, CommandPath::SessionAttach) => crate::cli_text::HelpDetails::new(
                "orchbee session attach <name> [--mouse on|off]",
                "Activate the selected local session if needed and attach the TUI.\nMouse defaults to on. Requires an interactive terminal; --format is not accepted.\nCtrl+b q (default keys) detaches the client; session and child processes continue.",
            ),
            (Locale::ZhCn, CommandPath::SessionAttach) => crate::cli_text::HelpDetails::new(
                "orchbee session attach <name> [--mouse on|off]",
                "按需激活所选本地会话并连接 TUI。鼠标默认开启。需要交互终端，不接受 --format。\n默认按 Ctrl+b q 脱离客户端，会话和子进程继续运行。",
            ),
            (Locale::EnUs, CommandPath::SessionStop) => crate::cli_text::HelpDetails::new(
                "orchbee session stop <name> --confirm [--request-id <id>] [--detach] [--retry] [--timeout <ms>] [--format text|json]",
                "Stop the selected managed session and its terminals using the server stop protocol.\n--retry requires the prior --request-id. Default timeout: 65000 ms; bounds: 1..=3600000.\n--detach returns an accepted receipt; inspect it with --session <name> operation status <id>.\nClean stop preserves the workbench checkpoint.\nDevelopment and test builds require --confirm; release builds refuse it and run only in an interactive console after the person types the Session name.",
            ),
            (Locale::ZhCn, CommandPath::SessionStop) => crate::cli_text::HelpDetails::new(
                "orchbee session stop <name> --confirm [--request-id <id>] [--detach] [--retry] [--timeout <ms>] [--format text|json]",
                "通过 server stop 协议停止所选托管会话及其终端。\n--retry 要求提供先前的 --request-id。默认超时 65000 毫秒；范围 1..=3600000。\n--detach 返回已接受回执；用 --session <name> operation status <id> 查询。正常停止保留工作区检查点。\n开发版和测试版必须提供 --confirm；正式版拒绝该选项，只在交互式控制台中由人输入会话名称后执行。",
            ),
            (Locale::EnUs, CommandPath::SessionDelete) => crate::cli_text::HelpDetails::new(
                "orchbee session delete <name> --confirm [--format text|json]",
                "Delete only the selected stopped/unused named session's folder and runtime files: checkpoints, owned checkpoint.corrupt-*.raw archives, kept terminal output, the TUI position and files earlier versions left there.\nDefault, running, uncertain, unsafe or unknown-file state is refused. No processes are killed. Default-session raw archives require a separately authorized repair.\nThe 5-second workflow serializes against activation; partial deletion blocks restart until the same command completes it.\nMissing storage succeeds as absent. User project/worktree directories are preserved.\nDevelopment and test builds require --confirm; release builds refuse it and run only in an interactive console after the person types the Session name.",
            ),
            (Locale::ZhCn, CommandPath::SessionDelete) => crate::cli_text::HelpDetails::new(
                "orchbee session delete <name> --confirm [--format text|json]",
                "只删除所选已停止或未使用命名会话的文件夹与运行时文件：checkpoint、自有 checkpoint.corrupt-*.raw 归档、保留的终端输出、TUI 位置，以及旧版本留下的文件。拒绝 default、运行中、不确定、不安全或含未知文件的状态；不杀进程。default 会话的 raw 归档需要另行授权的修复。流程期限 5 秒，与激活串行化；部分删除会阻止重启，直到相同命令完成清理。存储不存在时成功返回 absent。保留用户项目与 worktree 目录。\n开发版和测试版必须提供 --confirm；正式版拒绝该选项，只在交互式控制台中由人输入会话名称后执行。",
            ),
            _ => unreachable!("session help ownership"),
        }
    }
}
