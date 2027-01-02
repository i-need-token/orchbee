//! Localized Start Agent picker and start notice labels.

use super::Locale;

/// The slot a notice built without the binding owner leaves for the Start Agent picker's key;
/// the shell's `ShellBindings::fill_notice` fills it when the status line is drawn. Private-use
/// characters keep it apart from any text a person typed.
pub(crate) const START_AGENT_KEY_SLOT: &str = "\u{e000}start-agent\u{e001}";

/// What the status line says about an Agent start. A start that succeeds says nothing; the
/// Agent's own row shows it opening.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentStartStatus {
    Failed,
    NotFound(&'static str),
    Exited(&'static str),
    /// The new shell takes no start command, so the named product's Agent was not started.
    UnsupportedShell(&'static str),
    Refused(AgentStartRefusal),
    Unknown,
    /// The Panel stopped being an idle prompt before the command was sent, so the Agent opens
    /// in a new Tab instead.
    PanelBusy,
}

/// Why a start typed nothing because the shell's prompt could not be confirmed.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentStartRefusal {
    /// The shell is busy or not at an empty prompt, or the terminal runs no shell.
    NotAtPrompt,
    /// The terminal has not shown a marked prompt.
    Unmarked,
    /// The Session cannot confirm a prompt.
    SessionTooOld,
    /// The terminal was started by an Orchbee that cannot confirm a prompt.
    TerminalTooOld,
}

/// The Start Agent picker's and start notices' localized copy.
#[derive(Clone, Copy, Debug)]
pub(crate) struct AgentBoardText {
    pub(crate) picker: AgentPickerText,
    pub(crate) start_failed: &'static str,
    /// `{product}` is the provider's product name.
    pub(crate) start_not_found: &'static str,
    pub(crate) start_exited: &'static str,
    /// The new shell takes no start command, so nothing was typed into it.
    pub(crate) start_unsupported_shell: &'static str,
    /// Nothing was typed because the shell's prompt could not be confirmed; each ends in what
    /// to do before starting again.
    pub(crate) start_not_at_prompt: &'static str,
    pub(crate) start_unmarked: &'static str,
    pub(crate) start_session_too_old: &'static str,
    pub(crate) start_terminal_too_old: &'static str,
    pub(crate) start_unknown: &'static str,
    pub(crate) start_panel_busy: &'static str,
    /// The shorter forms the status line shows when a start notice does not fit; each keeps
    /// the outcome and drops the advice.
    pub(crate) start_short: AgentStartShortText,
    pub(crate) close_hint: &'static str,
    pub(crate) select_hint: &'static str,
}

impl AgentBoardText {
    pub(crate) const fn start_refusal(self, refusal: AgentStartRefusal) -> &'static str {
        match refusal {
            AgentStartRefusal::NotAtPrompt => self.start_not_at_prompt,
            AgentStartRefusal::Unmarked => self.start_unmarked,
            AgentStartRefusal::SessionTooOld => self.start_session_too_old,
            AgentStartRefusal::TerminalTooOld => self.start_terminal_too_old,
        }
    }
}

/// The Start Agent picker's copy. Product names and commands are never translated.
#[derive(Clone, Copy, Debug)]
pub(crate) struct AgentPickerText {
    pub(crate) title: &'static str,
    pub(crate) search: &'static str,
    pub(crate) opens_in: &'static str,
    pub(crate) this_panel: &'static str,
    pub(crate) new_tab: &'static str,
    pub(crate) split_right: &'static str,
    pub(crate) split_down: &'static str,
    /// The place whose start first opens the New Worktree form.
    pub(crate) new_worktree: &'static str,
    pub(crate) recent: &'static str,
    pub(crate) installed: &'static str,
    /// The Not found group's heading over providers that are all not found.
    pub(crate) not_found: &'static str,
    /// The same heading over providers that all can't be checked.
    pub(crate) not_found_cant_check: &'static str,
    /// The same heading over some of each.
    pub(crate) not_found_both: &'static str,
    pub(crate) not_checked: &'static str,
    /// The fold row over providers that are all not found; `{count}` is how many it holds.
    pub(crate) fold_not_found: &'static str,
    /// The fold row over providers that all can't be checked; `{count}` is how many it holds.
    pub(crate) fold_cant_check: &'static str,
    /// The fold row over some of each; `{count}` is how many it holds.
    pub(crate) fold_both: &'static str,
    pub(crate) meta_not_found: &'static str,
    pub(crate) meta_cant_check: &'static str,
    pub(crate) no_match: &'static str,
    pub(crate) checking: &'static str,
    /// No lookup completed on the Session's machine and the last one failed or cannot run there.
    pub(crate) couldnt_check: &'static str,
    pub(crate) unsupported: &'static str,
    /// Why this Panel is unavailable as a place: the Session cannot type at a confirmed prompt.
    pub(crate) this_panel_session_too_old: &'static str,
    /// Why a place is unavailable when its terminal runs on another machine than this computer,
    /// whose installed Agents nothing reads yet.
    pub(crate) other_machine: &'static str,
    pub(crate) start_hint: &'static str,
    /// The footer verb for `Tab`, which moves to the next place.
    pub(crate) place_hint: &'static str,
}

/// Shorter start notices for a narrow status line. A panel-busy notice is already short.
#[derive(Clone, Copy, Debug)]
pub(crate) struct AgentStartShortText {
    pub(crate) failed: &'static str,
    pub(crate) not_found: &'static str,
    pub(crate) exited: &'static str,
    pub(crate) unsupported_shell: &'static str,
    pub(crate) not_at_prompt: &'static str,
    pub(crate) unmarked: &'static str,
    pub(crate) session_too_old: &'static str,
    pub(crate) terminal_too_old: &'static str,
    pub(crate) unknown: &'static str,
}

const EN_US_BOARD: AgentBoardText = AgentBoardText {
    picker: AgentPickerText {
        title: "Start Agent",
        search: "Search",
        opens_in: "Opens in: {place}",
        this_panel: "this Panel",
        new_tab: "new Tab",
        split_right: "split right",
        split_down: "split down",
        new_worktree: "new Worktree…",
        recent: "Recent",
        installed: "Installed",
        not_found: "Not found",
        not_found_cant_check: "Not checked",
        not_found_both: "Not found or not checked",
        not_checked: "Not checked on this machine",
        fold_not_found: "{count} more not found on this computer",
        fold_cant_check: "{count} more couldn’t be checked",
        fold_both: "{count} more not found or not checked",
        meta_not_found: "not found",
        meta_cant_check: "can’t check",
        no_match: "No Agent matches.",
        checking: "Looking for installed Agents…",
        couldnt_check: "Couldn’t check installed Agents",
        unsupported: "Starting an Agent is not supported on this platform.",
        this_panel_session_too_old: "This Session is too old to start an Agent in this Panel.",
        other_machine: "This opens on another machine, where Agents can’t start yet.",
        start_hint: "start",
        place_hint: "place",
    },
    start_failed: "Couldn't start the Agent. Check its Panel.",
    start_not_found: "{product} not found · {key} choose another",
    start_exited: "{product} exited · see its Tab",
    start_unsupported_shell: "{product} not started: Orchbee can't start Agents in this shell. Run it there yourself, or make a PowerShell, zsh, bash or fish 3.1+ profile the default.",
    start_not_at_prompt: "Nothing was typed: the shell is not at an empty prompt. Finish the running command, or clear the line and press Enter for a new prompt, then try again.",
    start_unmarked: "Nothing was typed: this terminal has not shown a marked prompt. Wait for its prompt, or use a PowerShell, cmd, zsh, bash or fish terminal Orchbee started.",
    start_session_too_old: "Nothing was typed: this Session is too old to confirm the prompt. Update Orchbee and restart the Session.",
    start_terminal_too_old: "Nothing was typed: this terminal was started by an older Orchbee. Open a new terminal.",
    start_unknown: "Not sure it finished. Check, then try again.",
    start_panel_busy: "Panel busy · opened a new Tab",
    start_short: AgentStartShortText {
        failed: "Couldn't start the Agent.",
        not_found: "{product} not found",
        exited: "{product} exited",
        unsupported_shell: "{product} not started: unsupported shell",
        not_at_prompt: "Nothing was typed: shell not at an empty prompt",
        unmarked: "Nothing was typed: no marked prompt yet",
        session_too_old: "Nothing was typed: Session too old",
        terminal_too_old: "Nothing was typed: terminal from an older Orchbee",
        unknown: "Not sure it finished.",
    },
    close_hint: "close",
    select_hint: "select",
};

const ZH_CN_BOARD: AgentBoardText = AgentBoardText {
    picker: AgentPickerText {
        title: "启动 Agent",
        search: "搜索",
        opens_in: "打开位置：{place}",
        this_panel: "当前面板",
        new_tab: "新标签页",
        split_right: "向右拆分",
        split_down: "向下拆分",
        new_worktree: "新 worktree…",
        recent: "最近使用",
        installed: "已安装",
        not_found: "未找到",
        not_found_cant_check: "无法检查",
        not_found_both: "未找到或无法检查",
        not_checked: "未在此机器上检查",
        fold_not_found: "另有 {count} 个未在此电脑上找到",
        fold_cant_check: "另有 {count} 个无法检查",
        fold_both: "另有 {count} 个未找到或无法检查",
        meta_not_found: "未找到",
        meta_cant_check: "无法检查",
        no_match: "没有匹配的 Agent。",
        checking: "正在查找已安装的 Agent…",
        couldnt_check: "无法检查已安装的 Agent",
        unsupported: "此平台尚不支持启动 Agent。",
        this_panel_session_too_old: "这个会话版本太旧，无法在当前面板启动 Agent。",
        other_machine: "这会开在别的机器上，那里暂时不能启动 Agent。",
        start_hint: "启动",
        place_hint: "位置",
    },
    start_failed: "没能启动 Agent。请检查它的面板。",
    start_not_found: "未找到 {product} · {key} 换一个",
    start_exited: "{product} 已退出 · 请查看其标签页",
    start_unsupported_shell: "{product} 未启动：Orchbee 没法在这个 shell 里启动 Agent。可以自己在里面运行 {product}，或把 PowerShell、zsh、bash 或 fish 3.1+ 的启动配置设为默认。",
    start_not_at_prompt: "未输入任何内容：shell 不在空的提示符上。请先结束正在运行的命令，或清空输入行后按回车获得新的提示符，再重试。",
    start_unmarked: "未输入任何内容：这个终端还没有出现带标记的提示符。请等提示符出现，或改用 Orchbee 启动的 PowerShell、cmd、zsh、bash 或 fish 终端。",
    start_session_too_old: "未输入任何内容：这个会话版本太旧，无法确认提示符。请更新 Orchbee 并重启会话。",
    start_terminal_too_old: "未输入任何内容：这个终端由旧版 Orchbee 启动。请新开一个终端。",
    start_unknown: "不确定是否完成，请先看一下再重试。",
    start_panel_busy: "面板忙碌 · 已在新标签页打开",
    start_short: AgentStartShortText {
        failed: "没能启动 Agent。",
        not_found: "未找到 {product}",
        exited: "{product} 已退出",
        unsupported_shell: "{product} 未启动：不支持这个 shell",
        not_at_prompt: "未输入任何内容：shell 不在空的提示符上",
        unmarked: "未输入任何内容：尚无带标记的提示符",
        session_too_old: "未输入任何内容：会话版本太旧",
        terminal_too_old: "未输入任何内容：终端由旧版 Orchbee 启动",
        unknown: "不确定是否完成。",
    },
    close_hint: "关闭",
    select_hint: "选择",
};

impl Locale {
    pub(super) const fn agent_board_text(self) -> AgentBoardText {
        match self {
            Self::EnUs => EN_US_BOARD,
            Self::ZhCn => ZH_CN_BOARD,
        }
    }

    pub(crate) fn agent_start_phase(self, status: impl Into<AgentStartStatus>) -> String {
        use AgentStartStatus as Status;
        let text = self.agent_board_text();
        match status.into() {
            Status::Failed => text.start_failed,
            Status::NotFound(product) => {
                // The status line fills the key slot from the effective binding when it draws.
                return text
                    .start_not_found
                    .replace("{product}", product)
                    .replace("{key}", START_AGENT_KEY_SLOT);
            }
            Status::Exited(product) => return text.start_exited.replace("{product}", product),
            Status::UnsupportedShell(product) => {
                return text.start_unsupported_shell.replace("{product}", product);
            }
            Status::Refused(refusal) => text.start_refusal(refusal),
            Status::Unknown => text.start_unknown,
            Status::PanelBusy => text.start_panel_busy,
        }
        .to_owned()
    }

    /// The status line's shorter form of a start notice, for every notice that has one.
    pub(crate) fn agent_start_phase_shorter(
        self,
        status: impl Into<AgentStartStatus>,
    ) -> Option<String> {
        use AgentStartStatus as Status;
        let short = self.agent_board_text().start_short;
        Some(
            match status.into() {
                Status::Failed => short.failed,
                Status::NotFound(product) => {
                    return Some(short.not_found.replace("{product}", product));
                }
                Status::Exited(product) => {
                    return Some(short.exited.replace("{product}", product));
                }
                Status::UnsupportedShell(product) => {
                    return Some(short.unsupported_shell.replace("{product}", product));
                }
                Status::Refused(AgentStartRefusal::NotAtPrompt) => short.not_at_prompt,
                Status::Refused(AgentStartRefusal::Unmarked) => short.unmarked,
                Status::Refused(AgentStartRefusal::SessionTooOld) => short.session_too_old,
                Status::Refused(AgentStartRefusal::TerminalTooOld) => short.terminal_too_old,
                Status::Unknown => short.unknown,
                Status::PanelBusy => return None,
            }
            .to_owned(),
        )
    }
}
