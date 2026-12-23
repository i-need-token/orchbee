//! Copy for the Ports & Processes page: its categories and columns, what a row, a note and an empty
//! list say, the row's actions, and the questions before a program ends. The words for the page and
//! its actions are the ones the GUI and the command line use. An absent machine name stands for
//! this computer.

use super::{Locale, Words, words};
use crate::processes_page::values::{Act, HintLabel, NoteKind, Outcome, Running, Sort, Statement};
use orchbee_workbench_protocol::{
    PortHolderKind, ProcessesFailure, ProcessesView, TerminalRuntimeMachineState,
};
use std::borrow::Cow;
use std::num::NonZeroU16;

/// What ends with a process a person is about to end.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum EndedWith<'a> {
    /// The process alone, which runs in `terminal` of `workspace`.
    Nothing {
        terminal: &'a str,
        workspace: &'a str,
    },
    /// The terminal, whose first program it is.
    Terminal(&'a str),
    /// The Agent of the terminal, which stays open.
    Agent,
}

/// What a row's menu and its hints call `act`.
pub(crate) const fn processes_act(act: Act) -> Words {
    match act {
        Act::Open => words("Open", "打开"),
        Act::OpenInSystemBrowser => words("Open in System Browser", "在系统浏览器中打开"),
        Act::CopyAddress => words("Copy Address", "复制地址"),
        Act::GoToTerminal => words("Go to Terminal", "转到终端"),
        Act::Forward => words("Forward to This Computer", "转发到本机"),
        Act::StopForwarding => words("Stop Forwarding", "停止转发"),
        Act::CopyCommand => words("Copy Command", "复制命令"),
        Act::Stop => words("Stop", "停止"),
        Act::EndProcess => words("End Process", "结束进程"),
    }
}

impl Locale {
    pub(crate) const fn processes_category(self, view: ProcessesView) -> &'static str {
        match (self, view) {
            (Self::EnUs, ProcessesView::Ports) => "Ports",
            (Self::ZhCn, ProcessesView::Ports) => "端口",
            (Self::EnUs, ProcessesView::Processes) => "Processes",
            (Self::ZhCn, ProcessesView::Processes) => "进程",
        }
    }

    /// The head of the column `sort` orders by.
    pub(crate) const fn processes_column(self, sort: Sort) -> &'static str {
        match (self, sort) {
            (Self::EnUs, Sort::Name) => "Name",
            (Self::ZhCn, Sort::Name) => "名称",
            (_, Sort::Processor) => "CPU",
            (Self::EnUs, Sort::Memory) => "Memory",
            (Self::ZhCn, Sort::Memory) => "内存",
            (Self::EnUs, Sort::Running) => "Time",
            (Self::ZhCn, Sort::Running) => "运行时间",
        }
    }

    /// How long something has run.
    pub(crate) fn running_time(self, running: Running) -> Cow<'static, str> {
        match (self, running) {
            (Self::EnUs, Running::JustStarted) => "just now".into(),
            (Self::ZhCn, Running::JustStarted) => "刚刚".into(),
            (Self::EnUs, Running::Minutes(count)) => format!("{count} min").into(),
            (Self::ZhCn, Running::Minutes(count)) => format!("{count} 分钟").into(),
            (Self::EnUs, Running::Hours(count)) => format!("{count} h").into(),
            (Self::ZhCn, Running::Hours(count)) => format!("{count} 小时").into(),
            (Self::EnUs, Running::Days(count)) => format!("{count} d").into(),
            (Self::ZhCn, Running::Days(count)) => format!("{count} 天").into(),
        }
    }

    pub(crate) const fn forwarded_ports(self) -> &'static str {
        match self {
            Self::EnUs => "Forwarded ports",
            Self::ZhCn => "已转发的端口",
        }
    }

    pub(crate) const fn other_programs(self) -> &'static str {
        match self {
            Self::EnUs => "Other programs using ports",
            Self::ZhCn => "其他占用端口的程序",
        }
    }

    pub(crate) const fn no_other_programs(self) -> &'static str {
        match self {
            Self::EnUs => "No other program uses a port.",
            Self::ZhCn => "没有其他程序占用端口。",
        }
    }

    /// Why a program that is no service holds its port; nothing for the usual one, which runs
    /// outside the Session.
    pub(crate) const fn port_holder_kind(self, kind: PortHolderKind) -> &'static str {
        match (self, kind) {
            (_, PortHolderKind::Outside) => "",
            (Self::EnUs, PortHolderKind::Agent) => "Used by an Agent",
            (Self::ZhCn, PortHolderKind::Agent) => "Agent 自用",
            (Self::EnUs, PortHolderKind::Browser) => "Browser automation",
            (Self::ZhCn, PortHolderKind::Browser) => "浏览器自动化",
            (Self::EnUs, PortHolderKind::Debugger) => "Debugger",
            (Self::ZhCn, PortHolderKind::Debugger) => "调试器",
            (_, PortHolderKind::Orchbee) => "Orchbee",
            (Self::EnUs, PortHolderKind::Private) => "Internal port",
            (Self::ZhCn, PortHolderKind::Private) => "内部端口",
        }
    }

    /// A program whose machine does not name it.
    pub(crate) const fn unknown_program(self) -> &'static str {
        match self {
            Self::EnUs => "Unknown program",
            Self::ZhCn => "未知程序",
        }
    }

    /// Where this computer reaches a machine's `port`, and why at another number.
    pub(crate) fn forwarded_to(self, port: NonZeroU16, local: NonZeroU16) -> String {
        match (self, local == port) {
            (Self::EnUs, true) => format!("Forwarded to localhost:{local}"),
            (Self::ZhCn, true) => format!("已转发到 localhost:{local}"),
            (Self::EnUs, false) => {
                format!("Forwarded to localhost:{local}, as port {port} is taken on this computer")
            }
            (Self::ZhCn, false) => {
                format!("已转发到 localhost:{local}，因为本机的 {port} 端口已被占用")
            }
        }
    }

    /// What is worth knowing about the part of the list that `machine` gives.
    pub(crate) fn processes_note(self, kind: NoteKind, machine: Option<&str>) -> String {
        match (self, kind) {
            (Self::EnUs, NoteKind::Reading) => format!(
                "Reading what runs on {}…",
                machine.unwrap_or("this computer")
            ),
            (Self::ZhCn, NoteKind::Reading) => machine.map_or_else(
                || "正在读取本机上运行的程序…".to_owned(),
                |machine| format!("正在读取 {machine} 上运行的程序…"),
            ),
            (Self::EnUs, NoteKind::Unreachable { listed: true, .. }) => format!(
                "{} isn't connected. The list shows what ran there before.",
                machine.unwrap_or("This computer")
            ),
            (Self::ZhCn, NoteKind::Unreachable { listed: true, .. }) => format!(
                "{}未连接，列表里是之前在那里运行的程序。",
                machine.map_or_else(|| "本机".to_owned(), |machine| format!("{machine} "))
            ),
            (_, NoteKind::Unreachable { listed: false, .. }) => self.machine_not_connected(machine),
            // Only terminals from before an update keep this computer from being read, and they end
            // on their own time.
            (Self::EnUs, NoteKind::Unsupported) => machine.map_or_else(
                || {
                    "The terminals on this computer still run on an older version and are not \
                     listed."
                        .to_owned()
                },
                |machine| {
                    format!(
                        "The Orchbee on {machine} is too old to show what runs there. Update it \
                         first."
                    )
                },
            ),
            (Self::ZhCn, NoteKind::Unsupported) => machine.map_or_else(
                || "本机上的终端仍在旧版本里运行，没有列出。".to_owned(),
                |machine| {
                    format!("{machine} 上的 Orchbee 版本太旧，无法显示那里运行的程序，请先更新。")
                },
            ),
            (Self::EnUs, NoteKind::Partial) => format!(
                "Some terminals on {} still run on an older version and are not listed.",
                machine.unwrap_or("this computer")
            ),
            (Self::ZhCn, NoteKind::Partial) => machine.map_or_else(
                || "本机上有些终端仍在旧版本里运行，没有列出。".to_owned(),
                |machine| format!("{machine} 上有些终端仍在旧版本里运行，没有列出。"),
            ),
        }
    }

    /// Why a machine cannot be reached, by the words its terminals show for `state`; nothing where
    /// they say no more than that it is not connected. A machine Settings › Machines lists says more
    /// there.
    pub(crate) fn machine_away_reason(self, state: TerminalRuntimeMachineState) -> Option<String> {
        use TerminalRuntimeMachineState as State;
        Some(match state {
            State::Reconnecting => self.machine_connecting().to_owned(),
            State::Disconnected => return None,
            State::GivenUp => self.terminal_cant_reconnect(None),
            State::Updating => self.terminal_machine_update(None, super::MachineUpdate::Updating),
            State::NeedsUpdate => self.terminal_machine_update(None, super::MachineUpdate::Remote),
            State::LocalNeedsUpdate => {
                self.terminal_machine_update(None, super::MachineUpdate::Local)
            }
            State::HeldBySession => self.terminal_machine_held(None),
            State::HubElevated => self.terminal_machine_hub_elevated(None),
        })
    }

    const fn machine_connecting(self) -> &'static str {
        match self {
            Self::EnUs => "Connecting…",
            Self::ZhCn => "正在连接…",
        }
    }

    fn machine_not_connected(self, machine: Option<&str>) -> String {
        match self {
            Self::EnUs => format!("{} isn't connected.", machine.unwrap_or("This computer")),
            Self::ZhCn => machine.map_or_else(
                || "本机未连接。".to_owned(),
                |machine| format!("{machine} 未连接。"),
            ),
        }
    }

    /// What an empty list says under `filter`, and for a list nobody has filled yet how it fills.
    pub(crate) fn processes_statement(
        self,
        statement: Statement,
        filter: &str,
    ) -> (Cow<'static, str>, Option<&'static str>) {
        match (self, statement) {
            (Self::EnUs, Statement::NoServices) => (
                "No services are running.".into(),
                Some("A server you or an Agent starts in a terminal shows up here by itself."),
            ),
            (Self::ZhCn, Statement::NoServices) => (
                "没有正在运行的服务。".into(),
                Some("你或 Agent 在终端里启动的服务会自动出现在这里。"),
            ),
            (Self::EnUs, Statement::NoTerminals) => ("No terminals are running.".into(), None),
            (Self::ZhCn, Statement::NoTerminals) => ("没有正在运行的终端。".into(), None),
            (Self::EnUs, Statement::NoMatches) => {
                (format!("Nothing matches “{filter}”.").into(), None)
            }
            (Self::ZhCn, Statement::NoMatches) => {
                (format!("没有与“{filter}”匹配的内容。").into(), None)
            }
            (Self::EnUs, Statement::FreePort(port)) => {
                (format!("Nothing uses port {port}.").into(), None)
            }
            (Self::ZhCn, Statement::FreePort(port)) => {
                (format!("没有程序占用 {port} 端口。").into(), None)
            }
        }
    }

    /// What a row says while `act` ends it.
    pub(crate) const fn processes_ending(self, act: Act) -> &'static str {
        match (self, act) {
            (Self::EnUs, Act::EndProcess) => "Ending…",
            (Self::ZhCn, Act::EndProcess) => "正在结束…",
            (Self::EnUs, _) => "Stopping…",
            (Self::ZhCn, _) => "正在停止…",
        }
    }

    /// What became of the last action on a row whose program runs on `machine`.
    pub(crate) fn processes_outcome(
        self,
        outcome: Outcome,
        machine: Option<&str>,
    ) -> Cow<'static, str> {
        match (self, outcome) {
            (_, Outcome::Failed(_, ProcessesFailure::MachineUnreachable)) => {
                return self.machine_not_connected(machine).into();
            }
            (Self::EnUs, Outcome::StillRunning) => "It is still running.",
            (Self::ZhCn, Outcome::StillRunning) => "它还在运行。",
            (Self::EnUs, Outcome::Failed(_, ProcessesFailure::Refused)) => {
                "The system did not let Orchbee end it."
            }
            (Self::ZhCn, Outcome::Failed(_, ProcessesFailure::Refused)) => {
                "系统不允许 Orchbee 结束它。"
            }
            (Self::EnUs, Outcome::Failed(_, ProcessesFailure::NoPortFree)) => {
                "No more ports can be forwarded. Stop a forward you no longer need first."
            }
            (Self::ZhCn, Outcome::Failed(_, ProcessesFailure::NoPortFree)) => {
                "不能再转发更多端口了，请先停止一个不再需要的转发。"
            }
            (Self::EnUs, Outcome::Failed(Act::EndProcess, _)) => "Couldn't end it.",
            (Self::ZhCn, Outcome::Failed(Act::EndProcess, _)) => "没能结束它。",
            (Self::EnUs, Outcome::Failed(Act::Stop, _)) => "Couldn't stop it.",
            (Self::ZhCn, Outcome::Failed(Act::Stop, _)) => "没能停止它。",
            (Self::EnUs, Outcome::Failed(Act::StopForwarding, _)) => {
                "Couldn't stop forwarding the port."
            }
            (Self::ZhCn, Outcome::Failed(Act::StopForwarding, _)) => "没能停止转发这个端口。",
            // Only a remote port that has to be forwarded first keeps the others from being done.
            (Self::EnUs, Outcome::Failed(..)) => "Couldn't forward the port.",
            (Self::ZhCn, Outcome::Failed(..)) => "没能转发这个端口。",
        }
        .into()
    }

    /// What says enough of `outcome` where the whole of [`Self::processes_outcome`] has no room.
    pub(crate) const fn processes_outcome_short(self, outcome: Outcome) -> Option<&'static str> {
        match (self, outcome) {
            (Self::EnUs, Outcome::Failed(_, ProcessesFailure::NoPortFree)) => {
                Some("No more ports can be forwarded.")
            }
            (Self::ZhCn, Outcome::Failed(_, ProcessesFailure::NoPortFree)) => {
                Some("不能再转发更多端口了。")
            }
            _ => None,
        }
    }

    pub(crate) const fn processes_hint(self, label: HintLabel) -> &'static str {
        match (self, label) {
            (_, HintLabel::Act(act)) => self.words(processes_act(act)),
            (_, HintLabel::Category(view)) => self.processes_category(view),
            (Self::EnUs, HintLabel::Expand) => "Expand",
            (Self::ZhCn, HintLabel::Expand) => "展开",
            (Self::EnUs, HintLabel::Collapse) => "Collapse",
            (Self::ZhCn, HintLabel::Collapse) => "收起",
            (Self::EnUs, HintLabel::Actions) => "Actions",
            (Self::ZhCn, HintLabel::Actions) => "操作",
            (Self::EnUs, HintLabel::Filter) => "Filter",
            (Self::ZhCn, HintLabel::Filter) => "筛选",
            (Self::EnUs, HintLabel::Sort) => "Sort",
            (Self::ZhCn, HintLabel::Sort) => "排序",
            (Self::EnUs, HintLabel::Reverse) => "Reverse",
            (Self::ZhCn, HintLabel::Reverse) => "反向",
            (Self::EnUs, HintLabel::KeepFilter) => "Done",
            (Self::ZhCn, HintLabel::KeepFilter) => "完成",
            (Self::EnUs, HintLabel::ClearFilter) => "Clear filter",
            (Self::ZhCn, HintLabel::ClearFilter) => "清除筛选",
        }
    }

    /// What the filter of `view` finds, longest first, for a row that has less room.
    pub(crate) const fn processes_filter_prompts(self, view: ProcessesView) -> [&'static str; 2] {
        match (self, view) {
            (Self::EnUs, ProcessesView::Ports) => {
                ["Filter by port, program or Workspace", "Filter"]
            }
            (Self::ZhCn, ProcessesView::Ports) => ["按端口、程序或工作区筛选", "筛选"],
            (Self::EnUs, ProcessesView::Processes) => ["Filter by program or terminal", "Filter"],
            (Self::ZhCn, ProcessesView::Processes) => ["按程序或终端筛选", "筛选"],
        }
    }

    pub(crate) const fn stop_service_title(self) -> &'static str {
        match self {
            Self::EnUs => "Stop this service and its terminal?",
            Self::ZhCn => "停止这个服务和它的终端？",
        }
    }

    pub(crate) fn stop_service_text(self, command: &str, terminal: &str) -> String {
        match self {
            Self::EnUs => format!(
                "“{command}” is what the terminal “{terminal}” runs, so the terminal ends with it."
            ),
            Self::ZhCn => {
                format!("终端“{terminal}”运行的就是“{command}”，停止后终端也会结束。")
            }
        }
    }

    pub(crate) fn end_process_title(self, program: &str) -> String {
        match self {
            Self::EnUs => format!("End “{program}”?"),
            Self::ZhCn => format!("结束“{program}”？"),
        }
    }

    /// What ends with a process, a sentence each.
    pub(crate) fn end_process_text(
        self,
        with: EndedWith<'_>,
    ) -> (Cow<'static, str>, Option<&'static str>) {
        match (self, with) {
            (
                Self::EnUs,
                EndedWith::Nothing {
                    terminal,
                    workspace,
                },
            ) => (
                format!("It runs in “{terminal}” in {workspace}.").into(),
                Some("Anything it has not saved is lost."),
            ),
            (
                Self::ZhCn,
                EndedWith::Nothing {
                    terminal,
                    workspace,
                },
            ) => (
                format!("它运行在 {workspace} 的“{terminal}”里，尚未保存的内容会丢失。").into(),
                None,
            ),
            (Self::EnUs, EndedWith::Terminal(terminal)) => (
                format!("The terminal “{terminal}” ends with it.").into(),
                None,
            ),
            (Self::ZhCn, EndedWith::Terminal(terminal)) => {
                (format!("终端“{terminal}”会随之结束。").into(), None)
            }
            (Self::EnUs, EndedWith::Agent) => (
                "This is the Agent itself.".into(),
                Some("Its terminal stays open."),
            ),
            (Self::ZhCn, EndedWith::Agent) => ("这就是 Agent 本身，它的终端会保留。".into(), None),
        }
    }
}
