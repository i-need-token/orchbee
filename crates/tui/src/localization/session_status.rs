//! Localized session connection, display, and mutation feedback; does not change session state.

use super::Locale;
use crate::agent_provider::IntegrationId;
mod parameters;
pub(crate) use parameters::{
    ClientProjectionStatus, DisplayController, DisplayProvenance, DisplayRetirement,
    DuplicateProgress, DuplicateStop, FailedDirectory, FailedMachine, FailedMember, LaunchFailure,
    LaunchProfile, NoticeContext, RefreshStatus, WorkbenchClientNotice,
};
pub use parameters::{DisplayPhase, TerminalStatus};

impl Locale {
    /// The provider's display name, shared by every locale's Agent messages.
    pub(crate) const fn agent_provider_name(
        self,
        id: crate::agent_provider::IntegrationId,
    ) -> &'static str {
        match id {
            IntegrationId::ClaudeCode => "Claude Code",
            IntegrationId::Codex => "Codex",
            IntegrationId::Grok => "Grok",
            IntegrationId::Opencode => "OpenCode",
            IntegrationId::Kilo => "Kilo",
            IntegrationId::Cursor => "Cursor",
            IntegrationId::QoderCli => "Qoder CLI",
            IntegrationId::AntigravityCli => "Antigravity CLI",
            IntegrationId::Mastracode => "Mastracode",
            IntegrationId::Droid => "Droid",
            IntegrationId::Kimi => "Kimi",
            IntegrationId::Letta => "Letta",
            IntegrationId::Devin => "Devin",
            IntegrationId::Hermes => "Hermes",
            IntegrationId::Pi => "Pi",
            IntegrationId::Omp => "OMP",
            IntegrationId::Gemini => "Gemini CLI",
            IntegrationId::GitHubCopilot => "GitHub Copilot CLI",
            IntegrationId::Cline => "Cline",
            IntegrationId::QwenCode => "Qwen Code",
        }
    }

    pub const fn launch_request_too_large(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Launch request too large. Shorten the custom program's arguments or environment variables before trying again."
            }
            Self::ZhCn => "启动请求过大。请缩短自定义程序的参数或环境变量后再试。",
        }
    }
    pub(crate) const fn terminal_status(
        self,
        status: crate::localization::TerminalStatus,
    ) -> &'static str {
        use crate::localization::TerminalStatus;
        match (self, status) {
            (_, TerminalStatus::Connecting | TerminalStatus::Blocked) => self.connecting_status(),
            (Self::EnUs, TerminalStatus::Controlling) => "Terminal connected",
            (Self::ZhCn, TerminalStatus::Controlling) => "终端已连接",
            (_, TerminalStatus::ReadOnly) => self.send_typing_here(),
            (Self::EnUs, TerminalStatus::Unavailable) => "Terminal disconnected",
            (Self::ZhCn, TerminalStatus::Unavailable) => "终端已断开",
            (_, TerminalStatus::OutcomeUnknown) => self.outcome_unknown(),
        }
    }

    /// Format only the selected duplication observation; priority belongs to Workbench. A finished
    /// duplication shows itself and says nothing.
    pub(crate) fn duplication_progress(self, progress: DuplicateProgress) -> Option<String> {
        Some(match (progress.stop, progress.complete) {
            (_, true) => return None,
            (None, false) => self.say("Duplicating Tabs…", "正在复制标签页…"),
            (Some(DuplicateStop::TerminalNotStarted | DuplicateStop::Recovery), _) => {
                self.outcome_unknown().to_owned()
            }
            (
                Some(DuplicateStop::Changed | DuplicateStop::Deadline | DuplicateStop::NotCreated),
                _,
            ) => self.say("Couldn't duplicate the Tabs.", "没能复制标签页。"),
        })
    }

    pub(crate) const fn native_unbound_terminal(self) -> &'static str {
        match self {
            Self::EnUs => "No terminal here",
            Self::ZhCn => "这里没有终端",
        }
    }

    /// Render the feature-selected phase facts without inspecting or retaining a view.
    pub(crate) fn native_phase_status_values(
        self,
        phase: crate::localization::DisplayPhase,
        label: Option<&str>,
        controller: Option<crate::localization::DisplayController>,
        provenance: Option<crate::localization::DisplayProvenance>,
        retirement: Option<crate::localization::DisplayRetirement>,
    ) -> String {
        use crate::localization::{
            DisplayController as Controller, DisplayPhase as Phase,
            DisplayProvenance as Provenance, DisplayRetirement as Retirement,
        };

        if let Some(retirement) = retirement {
            return match retirement {
                Retirement::LaunchRequestTooLarge => self.launch_request_too_large().to_owned(),
                Retirement::OutcomeUnknown => self
                    .terminal_status(crate::localization::TerminalStatus::OutcomeUnknown)
                    .to_owned(),
                Retirement::Unavailable => self
                    .terminal_status(crate::localization::TerminalStatus::Unavailable)
                    .to_owned(),
            };
        }

        match phase {
            Phase::Empty => match self {
                Self::EnUs => "No terminal tabs".to_owned(),
                Self::ZhCn => "没有终端标签页".to_owned(),
            },
            Phase::Starting => self.native_starting_status(label),
            Phase::Switching => self.native_switching_status(label),
            Phase::Ready => {
                let Some(label) = label else {
                    return self
                        .terminal_status(crate::localization::TerminalStatus::Unavailable)
                        .to_owned();
                };
                match controller {
                    Some(Controller::Controlling) => self.native_ready_controlling(label),
                    Some(Controller::ReadOnly) => self.native_ready_read_only(label),
                    None => self.native_terminal_unavailable(label),
                }
            }
            Phase::Creating | Phase::CreateCommittedNeedDetach => self.native_creating().to_owned(),
            // The change landed but this window cannot show it until the person refreshes; the
            // status line offers the refresh key beside it.
            Phase::ProjectionUnavailable
            | Phase::PanelProjectionUnavailable
            | Phase::RenameProjectionUnavailable => {
                self.say("Couldn't show the latest change.", "没能显示最新的更改。")
            }
            Phase::SelectedWithoutAttachment => {
                let Some(label) = label else {
                    return self
                        .terminal_status(crate::localization::TerminalStatus::Unavailable)
                        .to_owned();
                };
                match provenance {
                    Some(Provenance::Pending) => self.native_terminal_pending(label),
                    Some(Provenance::Unavailable) => self.native_terminal_unavailable(label),
                    Some(Provenance::Failed) => self.native_terminal_failed(label),
                    Some(Provenance::OutcomeUnknown) => self.native_terminal_outcome_unknown(label),
                    Some(Provenance::Started | Provenance::BindingOnly) | None => {
                        self.native_terminal_unavailable(label)
                    }
                }
            }
            Phase::RetryableAttachUnavailable => match (label, provenance) {
                // A committed launch failure observed after selection ends the retry story.
                (Some(label), Some(Provenance::Failed)) => self.native_terminal_failed(label),
                (Some(label), _) => self.native_terminal_unavailable(label),
                (None, _) => self
                    .terminal_status(crate::localization::TerminalStatus::Unavailable)
                    .to_owned(),
            },
            Phase::Retired => self
                .terminal_status(crate::localization::TerminalStatus::Unavailable)
                .to_owned(),
        }
    }

    pub(crate) fn native_refresh_status(
        self,
        status: crate::localization::RefreshStatus,
    ) -> String {
        use crate::localization::RefreshStatus;
        match status {
            RefreshStatus::Refreshing => self.native_refreshing().to_owned(),
            RefreshStatus::Success => String::new(),
            RefreshStatus::Failure => self.say("Couldn't refresh the Tabs.", "没能刷新标签页。"),
        }
    }

    /// A notice as the status line states it, with only the matching operation's sanitized display
    /// context, then the forms that replace it when it does not fit, longest first. The shorter
    /// form keeps the context, then stands alone, so the outcome always shows and the context
    /// shows while it fits.
    pub(crate) fn native_notice_forms(
        self,
        notice: crate::localization::WorkbenchClientNotice,
        context: Option<&NoticeContext>,
    ) -> Vec<String> {
        use crate::localization::WorkbenchClientNotice as N;
        match (notice, context) {
            (N::ConfirmationAllowed(kind), Some(NoticeContext::Confirmation(text))) => {
                // One form: the line cuts a long command at its end.
                return vec![self.confirmation_allowed(kind, text)];
            }
            // The terminal it names is the notice's own subject: the shorter form keeps it, and
            // only the shortest stands without it.
            (N::TerminalsLeft(count), Some(NoticeContext::LeftTerminal { name, workspace })) => {
                let (name, workspace) = (
                    crate::terminal_text::sanitize_terminal_text(name),
                    crate::terminal_text::sanitize_terminal_text(workspace),
                );
                let others = count.saturating_sub(1);
                return vec![
                    self.terminals_left(&name, &workspace, others),
                    self.terminals_left_shorter(&name, &workspace, others),
                    self.terminals_left_counted(count),
                ];
            }
            (
                N::WorkspaceStayedBehind { terminals, pages },
                Some(NoticeContext::StayedBehind(stayed)),
            ) => return self.workspace_stayed_forms(stayed, (terminals, pages)),
            _ => {}
        }
        let full = self.native_notice(notice);
        match (context, self.native_notice_shorter(notice)) {
            (None, None) => vec![full],
            (None, Some(shorter)) => vec![full, shorter],
            (Some(context), None) => vec![self.with_notice_context(&full, context), full],
            (Some(context), Some(shorter)) => vec![
                self.with_notice_context(&full, context),
                self.with_notice_context(&shorter, context),
                shorter,
            ],
        }
    }

    fn with_notice_context(self, message: &str, context: &NoticeContext) -> String {
        match context {
            NoticeContext::LaunchProfile(name) => {
                format!("{message} · {}", self.launch_profile_label(name))
            }
            NoticeContext::ConfiguredCommand(id) => format!(
                "{} · {message}",
                crate::terminal_text::sanitize_terminal_text(id)
            ),
            // Only their own notices name them: a confirmation's has one form, and those about
            // terminals left on older Hosts and about what stayed behind its Workspace name them in
            // their own words.
            NoticeContext::Confirmation(_)
            | NoticeContext::LeftTerminal { .. }
            | NoticeContext::StayedBehind(_) => message.to_owned(),
        }
    }

    /// The documented shorter form that replaces a notice too wide for the status line. Every
    /// notice whose full text can exceed the status line at the Compact minimum width has one: it
    /// keeps the outcome and drops the advice.
    pub(crate) fn native_notice_shorter(
        self,
        notice: crate::localization::WorkbenchClientNotice,
    ) -> Option<String> {
        use crate::localization::WorkbenchClientNotice as N;
        match notice {
            N::RecordUnusable(record, problem) => Some(self.record_status(record, problem)),
            N::AgentStart(phase) => self.agent_start_phase_shorter(phase),
            N::Settings(notice) => self.settings_notice_shorter(notice).map(str::to_owned),
            N::Unsupported(capability) => Some(self.unsupported_capability_shorter(capability)),
            N::LaunchRequestTooLarge => Some(self.say("Launch request too large", "启动请求过大")),
            N::TerminalLimitReached => Some(self.say("Terminal limit reached", "已达终端上限")),
            N::NoWorkspace => Some(self.say("No workspace open", "当前未打开工作区")),
            N::LaunchProfileUnavailable => {
                Some(self.say("Couldn't create the terminal.", "没能创建终端。"))
            }
            N::ConfirmationStopped => Some(self.confirmation_stopped_forms()[1].to_owned()),
            N::CopyModeSearchLimit => Some(self.say("Couldn't search for that.", "没能搜索。")),
            N::ImagePasteNoSpace => {
                Some(self.say("Couldn't paste: disk full.", "没能粘贴：磁盘已满。"))
            }
            N::ImagePasteTooLarge => {
                Some(self.say("Couldn't paste: over 64 MB.", "没能粘贴：超过 64 MB。"))
            }
            N::ImagePasteNotSent => Some(self.say("Couldn't paste the image.", "没能粘贴图片。")),
            N::SplitLimit => Some(self.say(
                "Couldn't split here: too many splits.",
                "没能在这里拆分：次数已达上限。",
            )),
            N::ContentUnsaved => Some(self.say(
                "Couldn't close: unsaved changes elsewhere.",
                "没能关闭：别处有未保存的修改。",
            )),
            N::PageUnsaved => Some(self.say(
                "Couldn't close: the page asks first. Use Desktop.",
                "没能关闭：网页要先确认，请在桌面端关闭。",
            )),
            N::PageAddressRefused => Some(self.say("Couldn't open the page.", "没能打开网页。")),
            N::TypingStopped => Some(self.say(
                "Terminal moved. Click to type here.",
                "终端已移走，点一下在这里输入。",
            )),
            N::CommandRefused(
                orchbee_workbench_protocol::ConfiguredCommandFailure::SourceExited,
            ) => Some(self.say("Terminal exited.", "终端已退出。")),
            _ => None,
        }
    }

    /// A resume that typed nothing, naming the Agent when it is known.
    fn agent_not_resumed(self, agent: Option<crate::agent_provider::IntegrationId>) -> String {
        match (self, agent) {
            (Self::EnUs, Some(id)) => format!(
                "Couldn't resume the {} conversation.",
                self.agent_provider_name(id)
            ),
            (Self::EnUs, None) => "Couldn't resume the Agent conversation.".into(),
            (Self::ZhCn, Some(id)) => {
                format!("没能续接 {} 对话。", self.agent_provider_name(id))
            }
            (Self::ZhCn, None) => "没能续接 Agent 对话。".into(),
        }
    }

    pub(crate) fn native_notice(
        self,
        notice: crate::localization::WorkbenchClientNotice,
    ) -> String {
        use crate::localization::WorkbenchClientNotice as N;
        let say = |english: &str, chinese: &str| self.say(english, chinese);
        match notice {
            N::Unsupported(capability) => self.unsupported_capability(capability),
            N::Settings(notice) => self.settings_notice(notice).to_owned(),
            N::AgentStart(phase) => self.agent_start_phase(phase),
            N::LocalBusy => say("Couldn't run the action.", "没能执行操作。"),
            N::MenuUnavailable => say("This isn't available right now.", "此操作现在不可用。"),
            N::TerminalClearRefused | N::TerminalClearUnavailable => {
                say("Couldn't clear the terminal.", "没能清除终端。")
            }
            N::TerminalInputNotSent => self.terminal_input_not_sent().to_owned(),
            N::TerminalResizeNotDone => say("Couldn't resize the terminal.", "没能调整终端大小。"),
            N::ImagePasteSending => say(
                "Sending to this terminal's machine…",
                "正在发送到此终端所在的机器…",
            ),
            N::ImagePasteNoSpace => say(
                "Couldn't paste: this terminal's machine is out of disk space.",
                "没能粘贴：此终端所在的机器磁盘空间不足。",
            ),
            N::ImagePasteTooLarge => say(
                "Couldn't paste: a paste to another machine carries at most 64 MB.",
                "没能粘贴：粘贴到另一台机器的内容最多 64 MB。",
            ),
            N::ImagePasteNotRead => say(
                "Couldn't paste the clipboard image.",
                "没能粘贴剪贴板图片。",
            ),
            N::ImagePasteNotSent => say(
                "Couldn't paste: the image didn't reach this terminal's machine.",
                "没能粘贴：图片没有送达此终端所在的机器。",
            ),
            N::TerminalClearUnconfirmed
            | N::TerminalClearUnknown
            | N::TerminalActionUnknown
            | N::DuplicatePending
            | N::DuplicateOutcomeUnknown
            | N::ChangeOutcomeUnknown
            | N::CommandUnknown
            | N::CommandRefused(
                orchbee_workbench_protocol::ConfiguredCommandFailure::PhysicalUnknown,
            )
            | N::LinkUnknown
            | N::CopyUnknown
            | N::BellUnknown => self.outcome_unknown().to_owned(),
            N::NoTabAtPosition(position) => self.native_no_tab(position),
            N::CreateNotCreated => self.native_create_not_created().to_owned(),
            N::LaunchRequestTooLarge => self.launch_request_too_large().to_owned(),
            N::TerminalLimitReached => say(
                "This session reached its 1,024-terminal limit. Close some terminals to open new ones.",
                "此会话已达到 1,024 个终端的上限，请关闭一些终端后再打开新终端。",
            ),
            N::MachineChangeFailed => say("Couldn't change the machine.", "没能更换机器。"),
            // Without the terminals its context names, the count stands alone.
            N::TerminalsLeft(count) => self.terminals_left_counted(count),
            N::WorkspaceStayedBehind { terminals, pages } => {
                self.workspace_stayed_counted(terminals, pages)
            }
            N::CreateOrderConflict => {
                say("Couldn't create the Tab there.", "没能在这里创建标签页。")
            }
            N::DuplicateNotStarted | N::RestoreNotStarted => {
                say("Couldn't start the terminal.", "没能启动终端。")
            }
            N::CloseRequestNotApplied | N::ConfirmationCancelled => {
                say("Couldn't close it.", "没能关闭。")
            }
            N::WorkspaceCloseUnavailable => {
                say("Select a Workspace to close.", "请选择要关闭的工作区。")
            }
            N::WorkspaceChanged | N::DraftCancelled | N::ChoiceNotApplied => {
                say("Couldn't apply the change.", "没能应用更改。")
            }
            // Without its command the notice still says what happened.
            N::ConfirmationAllowed(kind) => self.confirmation_allowed(kind, "…"),
            N::ConfirmationStopped => self.confirmation_stopped_forms()[0].to_owned(),
            N::AgentUnavailable => say("Couldn't go to the Agent.", "没能跳到这个 Agent。"),
            N::NoWorkspace => self.no_current_workspace().to_owned(),
            N::WorkspaceNotReady => say(
                "Couldn't start the worktree action.",
                "没能开始 worktree 操作。",
            ),
            N::RenameNotRenamed => say("Couldn't rename the Tab.", "没能重命名标签页。"),
            N::PanelNotApplied => say("Couldn't change the Panel.", "没能更改面板。"),
            N::ContentNotClosed => say("Couldn't close the content.", "没能关闭内容。"),
            N::MergeNotApplied => say("Couldn't merge the floating window.", "没能并入浮窗。"),
            N::AreaNotMerged => say("Couldn't merge the Area.", "没能合并区域。"),
            N::TabNotMoved => say("Couldn't move the Tab.", "没能移动标签页。"),
            N::AreaNotMoved => say("Couldn't move the Area.", "没能移动区域。"),
            N::AreaNotResized => say("Couldn't resize the Areas.", "没能调整区域大小。"),
            N::LastDockedArea => say(
                "The layout needs at least one Area of Tabs.",
                "布局里至少要有一块放标签页的区域。",
            ),
            N::SplitLimit => say(
                "Couldn't split here: too many splits already. Choose another place or a new Tab.",
                "没能在这里拆分：拆分次数已达上限。请换个位置，或新建标签页。",
            ),
            N::ContentUnsaved => say(
                "Couldn't close it: a file has unsaved changes in another window.",
                "没能关闭：有文件在另一个窗口里有未保存的修改。",
            ),
            N::PageUnsaved => say(
                "Couldn't close the page: it asks before you leave it. Close it in Desktop.",
                "没能关闭网页：它要求离开前确认，请在桌面端关闭。",
            ),
            N::PageNotOpened => say("Couldn't open the page.", "没能打开网页。"),
            N::ProcessesNotOpened => {
                say("Couldn't open Ports & Processes.", "没能打开端口与进程。")
            }
            N::ProcessesNotSwitched => say(
                "Couldn't switch between Ports and Processes.",
                "没能在端口与进程之间切换。",
            ),
            N::UsageNotOpened => say("Couldn't open Usage.", "没能打开用量。"),
            N::PageAddressRefused => say(
                "Couldn't open the page: Orchbee can't load that address.",
                "没能打开网页：Orchbee 无法加载这个地址。",
            ),
            N::TypingStopped => say(
                "The terminal you were typing in moved. Click to type here.",
                "你正在输入的终端被移走了。点一下即可在这里输入。",
            ),
            N::DialogRefused => self.presentation_notice(false).to_owned(),
            N::ModalOwnsInput => say("Close the open dialog first.", "请先关闭当前对话框。"),
            N::CommandRefused(
                orchbee_workbench_protocol::ConfiguredCommandFailure::SourceExited,
            ) => say(
                "Terminal exited. Focus a running Panel.",
                "终端已退出，请聚焦运行中的面板。",
            ),
            N::CommandFailed | N::CommandRefused(_) => {
                say("Couldn't run the command.", "没能运行命令。")
            }
            N::LaunchProfileUnavailable => say(
                "Couldn't create the terminal. Check its launch profile in Settings.",
                "没能创建终端。请在设置中检查启动配置。",
            ),
            N::RestoreDirectoryUnavailable => say("Couldn't find the folder.", "没能找到目录。"),
            N::RestoreAgentNotResumed => self.agent_not_resumed(None),
            N::AgentNotResumed(agent, _) => self.agent_not_resumed(agent),
            N::LinkNoLink => say("Couldn't find a link there.", "没能在这里找到链接。"),
            N::LinkBusy | N::LinkFailed => say("Couldn't open the link.", "没能打开链接。"),
            N::PopupLost => say(
                "Popup closed: its connection was lost.",
                "popup 已关闭：连接断开了。",
            ),
            N::HistoryUnavailable => say("Couldn't show earlier output.", "没能显示先前的输出。"),
            N::HistoryPositionLost => say(
                "Couldn't keep your place in the output.",
                "没能保留你在输出中的位置。",
            ),
            N::SelectionEvicted => say("Couldn't keep the selection.", "没能保留选区。"),
            N::CopyFailed => say("Couldn't copy to the clipboard.", "没能复制到剪贴板。"),
            N::NoDesktopWindow => say("No Desktop window is open.", "没有打开的桌面端窗口。"),
            N::DesktopOpenFailed => say("Couldn't open it in Desktop.", "没能在桌面端打开。"),
            N::CopyModeUnavailable => say("Couldn't start copy mode.", "没能进入复制模式。"),
            N::CopyModeBusy => say(
                "Couldn't do that in copy mode yet.",
                "没能在复制模式中执行。",
            ),
            N::CopyModeInvalidated => say(
                "Copy mode ended because its content or panel changed.",
                "内容或面板已改变，复制模式已退出。",
            ),
            N::CopyModeQueryFailed => {
                say("Couldn't read the matching output.", "没能读取匹配的输出。")
            }
            N::CopyModeNoMatch => say("No search match", "没有搜索匹配项"),
            N::CopyModeSearchLimit => say(
                "Couldn't search for that. Use at most 512 characters.",
                "没能搜索。最多输入 512 个字符。",
            ),
            N::FindUnavailable => say("Terminal disconnected", "终端已断开"),
            N::PanelTooSmall => say("Panel too small", "面板太小"),
            N::FindStopped => say("Couldn't finish the search.", "没能完成搜索。"),
            N::FindFailed => say("Couldn't search the terminal output.", "没能搜索终端输出。"),
            N::CopyModeNoSelection => say(
                "Start a selection with v or Space before copying",
                "请先用 v 或空格开始选择，再复制",
            ),
            N::BellFailed => say("Couldn't forward the terminal bell.", "没能转发终端响铃。"),
            N::PositionChanged => say(
                "Couldn't reopen the last Tab or Panel.",
                "没能重新打开上次的标签页或面板。",
            ),
            N::PositionChangedEmpty => say(
                "Couldn't reopen the last Tab.",
                "没能重新打开上次的标签页。",
            ),
            N::PositionLocationChanged | N::PositionLocationChangedEmpty => {
                say("Couldn't return to the last place.", "没能回到上次的位置。")
            }
            N::RecordUnusable(record, problem) => self.record_message(record, problem, None),
            N::PositionUnavailable => {
                say("Couldn't remember where you were.", "没能记住上次的位置。")
            }
        }
    }

    pub(crate) fn say(self, english: &str, chinese: &str) -> String {
        match self {
            Self::EnUs => english,
            Self::ZhCn => chinese,
        }
        .to_owned()
    }

    fn native_starting_status(self, label: Option<&str>) -> String {
        self.native_connection_status(label, crate::localization::TerminalStatus::Connecting)
    }

    fn native_switching_status(self, label: Option<&str>) -> String {
        self.native_connection_status(label, crate::localization::TerminalStatus::Unavailable)
    }

    /// Whatever a connection still waits for, it reads as connecting.
    fn native_connection_status(
        self,
        label: Option<&str>,
        missing_position: crate::localization::TerminalStatus,
    ) -> String {
        match label {
            Some(_) => self.connecting_status(),
            None => self.terminal_status(missing_position),
        }
        .to_owned()
    }

    const fn native_creating(self) -> &'static str {
        match self {
            Self::EnUs => "Creating Tab…",
            Self::ZhCn => "正在创建标签页…",
        }
    }

    const fn native_create_not_created(self) -> &'static str {
        match self {
            Self::EnUs => "Couldn't create the Tab.",
            Self::ZhCn => "没能创建标签页。",
        }
    }

    const fn native_refreshing(self) -> &'static str {
        match self {
            Self::EnUs => "Refreshing Tabs…",
            Self::ZhCn => "正在刷新标签页…",
        }
    }

    fn native_no_tab(self, position: u8) -> String {
        match self {
            Self::EnUs => format!("Couldn't go to Tab {position}."),
            Self::ZhCn => format!("没能切换到第 {position} 个标签页。"),
        }
    }

    /// Labels a one-based automatic Tab position without changing its canonical name.
    pub(crate) fn automatic_tab_label(self, position: usize) -> String {
        match self {
            Self::EnUs => format!("Tab {position}"),
            Self::ZhCn => format!("标签页 {position}"),
        }
    }

    /// Marks a maximized Panel, which hides the others in its Tab.
    pub(crate) const fn zoomed_panes(self) -> &'static str {
        self.status().zoomed
    }

    fn native_ready_controlling(self, label: &str) -> String {
        match self {
            Self::EnUs => format!("{label} · Ready"),
            Self::ZhCn => format!("{label} · 已就绪"),
        }
    }

    fn native_ready_read_only(self, label: &str) -> String {
        format!("{label} · {}", self.view_only())
    }

    fn native_terminal_pending(self, label: &str) -> String {
        format!("{label} · {}", self.connecting_status())
    }

    /// The state every terminal shows while the Server replaces a lost Worker, after its Tab's
    /// label when it has one.
    pub(crate) fn terminal_reconnecting(self, label: Option<&str>) -> String {
        let state = self.status().reconnecting;
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// The state every terminal shows once the Server gave up replacing a lost Worker, or
    /// reaching the node of the terminal's machine, after its Tab's label when it has one.
    pub(crate) fn terminal_cant_reconnect(self, label: Option<&str>) -> String {
        let state = self.status().cant_reconnect;
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// The state a terminal shows while a person disconnected the machine it runs on, after its
    /// Tab's label when it has one.
    pub(crate) fn terminal_machine_disconnected(self, label: Option<&str>) -> String {
        let state = self.status().machine_disconnected;
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// The state a terminal shows while an older Session keeps the machine connections, after its
    /// Tab's label when it has one.
    pub(crate) fn terminal_machine_held(self, label: Option<&str>) -> String {
        let state = self.status().waiting_for_session;
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// The state a terminal shows while an Orchbee running as administrator keeps the machine
    /// connections, after its Tab's label when it has one.
    pub(crate) fn terminal_machine_hub_elevated(self, label: Option<&str>) -> String {
        let state = self.status().hub_elevated;
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// What it means while an older Session keeps the machine connections: that Session, shown as
    /// `session` where the Server names it, still runs Orchbee `version`; the programs keep
    /// running, the machines connect by themselves once it updates, and switching to it, which
    /// moves it onto this version, updates it.
    pub(crate) fn terminal_machine_held_description(
        self,
        session: Option<&str>,
        version: &str,
    ) -> String {
        let version = crate::terminal_text::sanitize_terminal_text(version);
        match (self, session) {
            (Self::EnUs, Some(session)) => format!(
                "The Session “{session}” still runs Orchbee {version} and keeps the machine connections. Programs keep running there; anything you type isn't sent. Once that Session updates, machines connect here by themselves. Switching to it updates it."
            ),
            (Self::EnUs, None) => format!(
                "Another Session still runs Orchbee {version} and keeps the machine connections. Programs keep running there; anything you type isn't sent. Once that Session updates, machines connect here by themselves. Switching to an older Session updates it."
            ),
            (Self::ZhCn, Some(session)) => format!(
                "会话「{session}」仍在运行 Orchbee {version}，并占用着机器连接。程序会在那里继续运行；输入的内容不会发送。该会话更新后，机器会自动连接到这里。切换到它即可更新它。"
            ),
            (Self::ZhCn, None) => format!(
                "另一个会话仍在运行 Orchbee {version}，并占用着机器连接。程序会在那里继续运行；输入的内容不会发送。该会话更新后，机器会自动连接到这里。切换到较旧的会话即可更新它。"
            ),
        }
    }

    /// The state a terminal shows while Orchbee is installed on the machine it runs on, or while
    /// that machine's Orchbee or this computer's needs an update, after its Tab's label when it has
    /// one.
    pub(crate) fn terminal_machine_update(
        self,
        label: Option<&str>,
        update: MachineUpdate,
    ) -> String {
        let copy = self.status();
        let state = match update {
            MachineUpdate::Updating => copy.updating_machine,
            MachineUpdate::Remote => copy.machine_needs_update,
            MachineUpdate::Local => copy.local_needs_update,
        };
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// The status line's hint while the focused terminal's machine, saved as `machine`, or this
    /// computer needs an update, longest form first: it names the key that opens Settings ›
    /// Machines, whose page for that machine offers the update.
    pub(crate) fn machine_update_notice(
        self,
        update: MachineUpdate,
        machine: Option<&str>,
    ) -> Vec<String> {
        let key = super::MACHINES_KEY_SLOT;
        let needs = match (self, update, machine) {
            (_, MachineUpdate::Updating, _) => return Vec::new(),
            (Self::EnUs, MachineUpdate::Remote, Some(machine)) => {
                format!("{machine} needs update")
            }
            (Self::EnUs, MachineUpdate::Remote, None) => "Machine needs update".to_owned(),
            (Self::EnUs, MachineUpdate::Local, _) => "This computer needs update".to_owned(),
            (Self::ZhCn, MachineUpdate::Remote, Some(machine)) => {
                format!("{machine} 需要更新")
            }
            (Self::ZhCn, MachineUpdate::Remote, None) => "机器需要更新".to_owned(),
            (Self::ZhCn, MachineUpdate::Local, _) => "本机需要更新".to_owned(),
        };
        let machines = match self {
            Self::EnUs => "Machines",
            Self::ZhCn => "机器",
        };
        vec![format!("{needs} · {key} {machines}"), needs]
    }

    /// The status line's hint while the focused terminal's machine waits for the older Session shown
    /// as `session`, longest form first: it names the key that opens the Session switcher, where
    /// switching to that Session updates it.
    pub(crate) fn held_session_notice(self, session: &str) -> Vec<String> {
        let key = super::SESSIONS_KEY_SLOT;
        let needs = match self {
            Self::EnUs => format!("“{session}” needs update"),
            Self::ZhCn => format!("「{session}」需要更新"),
        };
        vec![format!("{needs} · {key} {}", self.sessions_title()), needs]
    }

    /// The state a terminal shows once `machine` stopped it for good, as a reclaim there stops it,
    /// after its Tab's label when it has one; `machine` is the saved machine's name, `None` for
    /// one saved under no name this Client knows.
    pub(crate) fn terminal_machine_stopped(
        self,
        label: Option<&str>,
        machine: Option<&str>,
    ) -> String {
        let state = match (self, machine) {
            (Self::EnUs, Some(machine)) => format!("Stopped by {machine}"),
            (Self::EnUs, None) => "Stopped by its machine".to_owned(),
            (Self::ZhCn, Some(machine)) => format!("被 {machine} 停止"),
            (Self::ZhCn, None) => "被所在的机器停止".to_owned(),
        };
        label.map_or_else(|| state.clone(), |label| format!("{label} · {state}"))
    }

    /// The state a terminal shows once a person removed its machine from the Session, after its
    /// Tab's label when it has one.
    pub(crate) fn terminal_machine_removed(self, label: Option<&str>) -> String {
        let state = match self {
            Self::EnUs => "Machine removed",
            Self::ZhCn => "机器已移除",
        };
        label.map_or_else(|| state.to_owned(), |label| format!("{label} · {state}"))
    }

    /// What a stop by `machine` means: its person reclaimed the terminals there, their programs
    /// ended, and a new terminal there borrows the machine again.
    pub(crate) fn terminal_machine_stopped_description(self, machine: Option<&str>) -> String {
        match (self, machine) {
            (Self::EnUs, Some(machine)) => format!(
                "{machine} reclaimed these terminals, and the programs in them ended. A new terminal on {machine} borrows it again."
            ),
            (Self::EnUs, None) => "Their machine reclaimed these terminals, and the programs in them ended. A new terminal on that machine borrows it again.".to_owned(),
            (Self::ZhCn, Some(machine)) => format!(
                "{machine} 收回了这些终端，里面的程序已经结束。在 {machine} 上新开终端会再次借用它。"
            ),
            (Self::ZhCn, None) => "所在的机器收回了这些终端，里面的程序已经结束。在那台机器上新开终端会再次借用它。".to_owned(),
        }
    }

    /// What reconnecting means for the programs and for what the person types.
    pub(crate) const fn terminal_reconnecting_description(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Orchbee lost contact with its terminals and is reconnecting. Programs keep running; anything you type until then isn't sent."
            }
            Self::ZhCn => {
                "Orchbee 与终端失去联系，正在重新连接。程序会继续运行；在此之前输入的内容不会发送。"
            }
        }
    }

    /// What it means for the programs and for what the person types while the node of the
    /// terminal's machine serves none of the Session's terminals: the Server reaches it again, a
    /// person disconnected the machine, which the words say how to connect, the Server gave up, or
    /// the machine is being updated or it or this computer needs an update, which the words say
    /// how to do, or an Orchbee running as administrator keeps the machine connections, which the
    /// words say how to end. An older Session that keeps the machine connections reads as
    /// [`Self::terminal_machine_held_description`] names it; these words stand for one the Server
    /// does not name.
    pub(crate) const fn terminal_machine_description(
        self,
        state: orchbee_workbench_protocol::TerminalRuntimeMachineState,
    ) -> &'static str {
        use orchbee_workbench_protocol::TerminalRuntimeMachineState as State;
        match (self, state) {
            (Self::EnUs, State::Reconnecting) => {
                "Orchbee lost contact with this terminal's machine and is reconnecting. Programs keep running there; anything you type until then isn't sent."
            }
            (Self::ZhCn, State::Reconnecting) => {
                "Orchbee 与此终端所在的机器失去联系，正在重新连接。程序会在那里继续运行；在此之前输入的内容不会发送。"
            }
            (Self::EnUs, State::Disconnected) => {
                "Programs keep running there; anything you type isn't sent. To connect the machine, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'."
            }
            (Self::ZhCn, State::Disconnected) => {
                "程序会在那里继续运行；输入的内容不会发送。要连接这台机器，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。"
            }
            (Self::EnUs, State::GivenUp) => {
                "Orchbee stopped reconnecting to this terminal's machine and can't reach its terminals. A new terminal on the machine tries again."
            }
            (Self::ZhCn, State::GivenUp) => {
                "Orchbee 已停止重新连接此终端所在的机器，无法连接那里的终端。在这台机器上新建终端时会再试一次。"
            }
            (Self::EnUs, State::Updating) => {
                "Orchbee is updating this terminal's machine to this computer's version. Programs keep running there; anything you type until then isn't sent."
            }
            (Self::ZhCn, State::Updating) => {
                "Orchbee 正在把此终端所在的机器更新到与本机相同的版本。程序会在那里继续运行；在此之前输入的内容不会发送。"
            }
            (Self::EnUs, State::NeedsUpdate) => {
                "Orchbee on this terminal's machine is older than this computer's. Programs keep running there; anything you type isn't sent. To update it, select Update on its page in Settings › Machines, or run 'orchbee machine connect --install'."
            }
            (Self::ZhCn, State::NeedsUpdate) => {
                "此终端所在机器上的 Orchbee 比本机的旧。程序会在那里继续运行；输入的内容不会发送。要更新它，请在 设置 › 机器 中打开它并点“更新”，或运行 ‘orchbee machine connect --install’。"
            }
            (Self::EnUs, State::LocalNeedsUpdate) => {
                "Orchbee on this terminal's machine is newer than this computer's. Programs keep running there; anything you type isn't sent. To update this computer, open Settings › About › Updates."
            }
            (Self::ZhCn, State::LocalNeedsUpdate) => {
                "此终端所在机器上的 Orchbee 比本机的新。程序会在那里继续运行；输入的内容不会发送。要更新本机，请打开 设置 › 关于 › 更新。"
            }
            (Self::EnUs, State::HeldBySession) => {
                "Another Session still runs an older Orchbee and keeps the machine connections. Programs keep running there; anything you type isn't sent. Once that Session updates, machines connect here by themselves."
            }
            (Self::ZhCn, State::HeldBySession) => {
                "另一个会话仍在运行较旧的 Orchbee，并占用着机器连接。程序会在那里继续运行；输入的内容不会发送。该会话更新后，机器会自动连接到这里。"
            }
            (Self::EnUs, State::HubElevated) => {
                "An Orchbee running as administrator on this computer, such as one opened over SSH or in an administrator terminal, keeps the machine connections, so this terminal's machine can't reconnect. Close that Orchbee, and the machine reconnects by itself. Programs keep running there; anything you type isn't sent."
            }
            (Self::ZhCn, State::HubElevated) => {
                "本机上一个以管理员身份运行的 Orchbee（例如通过 SSH 或在管理员终端中打开的）占用着机器连接，此终端所在的机器因此无法重新连接。关闭那个 Orchbee 后，机器会自动重新连接。程序会在那里继续运行；输入的内容不会发送。"
            }
        }
    }

    /// The status notice while the Server's attempts to reach the terminals keep failing; the key
    /// that leaves the view fills its slot when the status line is drawn.
    pub(crate) fn terminal_given_up_notice(self) -> String {
        let detach = super::shell::EXIT_KEY_SLOT;
        match self {
            Self::EnUs => format!(
                "Programs keep running, but Orchbee can't reach them. It keeps trying. To stop them, leave with {detach} and run orchbee server stop; the next start reopens your layout."
            ),
            Self::ZhCn => format!(
                "程序仍在运行，但 Orchbee 暂时无法连接它们，会继续尝试。如需停止，按 {detach} 离开后运行 orchbee server stop，下次启动时恢复布局。"
            ),
        }
    }

    fn native_terminal_unavailable(self, label: &str) -> String {
        match self {
            Self::EnUs => format!("{label} · terminal unavailable"),
            Self::ZhCn => format!("{label} · 终端不可用"),
        }
    }

    fn native_terminal_failed(self, label: &str) -> String {
        match self {
            Self::EnUs => format!("{label} · Couldn't start the terminal."),
            Self::ZhCn => format!("{label} · 没能启动终端。"),
        }
    }

    fn native_terminal_outcome_unknown(self, label: &str) -> String {
        format!("{label} · {}", self.outcome_unknown())
    }
}

/// Why a terminal's machine waits on an update while its node serves none of the Session's
/// terminals.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MachineUpdate {
    /// Orchbee is being installed there.
    Updating,
    /// Its Orchbee is older than this computer's, and nothing installs it there by itself.
    Remote,
    /// Its Orchbee is newer than this computer's.
    Local,
}

impl MachineUpdate {
    /// The update `state` names, if it names one.
    pub(crate) const fn of(
        state: orchbee_workbench_protocol::TerminalRuntimeMachineState,
    ) -> Option<Self> {
        use orchbee_workbench_protocol::TerminalRuntimeMachineState as State;
        match state {
            State::Updating => Some(Self::Updating),
            State::NeedsUpdate => Some(Self::Remote),
            State::LocalNeedsUpdate => Some(Self::Local),
            State::Reconnecting
            | State::Disconnected
            | State::GivenUp
            | State::HeldBySession
            | State::HubElevated => None,
        }
    }
}

#[cfg(all(test, unix))]
mod tests;
