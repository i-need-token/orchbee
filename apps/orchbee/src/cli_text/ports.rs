//! The words of the `port` and `process` commands: their help, the headings, marks and sentences
//! of what they list, and their own refusals.

use super::{CliText, HelpDetails, escape::unquoted};
use crate::{cli_outcome::Failure, invocation::CommandPath, localization::Locale};
use orchbee_workbench_protocol::{
    PortHolderKind, ProcessesMachineState, TerminalRuntimeMachineState,
};
use serde::Deserialize;
use serde_json::Value;
use std::num::NonZeroU16;

/// A machine as a sentence names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MachineName<'a> {
    /// The one the command runs on.
    Here,
    /// The Session's computer, for a command that runs on another machine.
    Session,
    /// By the label this computer saved for it, else its ID.
    Other(&'a str),
}

impl CliText {
    pub(crate) const fn cli_port_help(self, path: CommandPath) -> HelpDetails {
        let en = matches!(self.locale, Locale::EnUs);
        match path {
            CommandPath::PortGet => HelpDetails::new(
                "orchbee port get <port> [--format text|json]",
                if en {
                    "Show who holds a port of the computer the command runs on: a service in one of the Session's terminals, with the command, the terminal or Agent that started it and its Workspace, or any other program with its kind and PID. Ask before you start a server on a fixed port. It exits 3 with not-found when nothing holds the port.\norchbee --machine <name-or-id> port get <port> asks about another machine that runs a terminal of the Session. A machine that cannot be read is an error, never a free port. JSON emits orchbee.port.get v1."
                } else {
                    "显示命令所在电脑的一个端口被谁占用：会话终端里的服务会写明命令、启动它的终端或 Agent 以及工作区，其他程序写明类型和 PID。要在固定端口启动服务前，先用它查一下。没有程序占用时以 not-found 退出，退出码 3。\norchbee --machine <name-or-id> port get <port> 查询另一台运行着会话终端的机器。读不到的机器会报错，绝不当作端口空闲。JSON 输出 orchbee.port.get v1。"
                },
            ),
            CommandPath::ProcessList => HelpDetails::new(
                "orchbee process list [--workspace <workspace>] [--terminal <terminal>] [--sort name|cpu|memory|time] [--format text|json]",
                if en {
                    "List what runs in the Session's terminals: each terminal with its Agent, its Workspace and the CPU and memory it uses, and under it its processes with their ID, CPU, memory, running time, ports and command. Terminals are ordered by their totals and the processes in each by their own values: by memory unless --sort says otherwise, the largest or longest first. * marks the terminal the command runs in.\nCPU is the share of one core, so a process that keeps two cores busy shows 200%. Memory is what a process holds alone. A value that is not known yet shows as – in text and \"unknown\" in JSON.\nThis computer and every machine that runs a terminal of the Session are read; one that cannot be is named with its reason. orchbee --machine <name-or-id> process list keeps one machine. JSON emits orchbee.process.list v1."
                } else {
                    "列出会话的终端里运行的程序：每个终端写明它的 Agent、工作区以及占用的 CPU 和内存，下面是它的进程，写明 ID、CPU、内存、已运行时间、端口和命令。终端按合计排序，终端里的进程按各自的数值排序；默认按内存，--sort 可改，最大或最久的排在最前。* 标出命令所在的终端。\nCPU 是占一个核心的比例，占满两个核心的进程显示 200%。内存是进程独占的部分。还不知道的数值在文本中显示为 –，在 JSON 中为 \"unknown\"。\n会读取这台电脑和每台运行着会话终端的机器；读不到的机器会写明原因。orchbee --machine <name-or-id> process list 只看一台机器。JSON 输出 orchbee.process.list v1。"
                },
            ),
            _ => HelpDetails::new(
                "orchbee port list [--workspace <workspace>] [--others] [--format text|json]",
                if en {
                    "List the services in the Session's terminals: the programs that listen on a port, each with its command, the terminal or Agent that started it and how long it has run. The caller's Workspace comes first, the others follow as the sidebar has them. Look here before you start a server: one that already runs can be used as it is.\nNot listed are the ports of an Agent itself, of a browser it drives, of a debugger and of Orchbee. --others adds them and every other program that holds a port, with its kind and PID.\nThis computer and every machine that runs a terminal of the Session are read, which can take a few seconds. A machine that cannot be read is named with its reason and what it listed before is marked, so an empty list never hides one. orchbee --machine <name-or-id> port list keeps one machine. JSON emits orchbee.port.list v1."
                } else {
                    "列出会话的终端里的服务，即监听端口的程序，写明命令、启动它的终端或 Agent 以及已运行多久。调用方所在的工作区排在最前，其余按侧栏的顺序。启动服务前先看这里：已经在运行的可以直接使用。\n不列出 Agent 自用的端口、它驱动的浏览器、调试器和 Orchbee 自己的端口；--others 会加上它们以及其他所有占用端口的程序，写明类型和 PID。\n会读取这台电脑和每台运行着会话终端的机器，可能需要几秒。读不到的机器会写明原因，之前列出的内容会标明，所以空列表不会掩盖读不到的机器。orchbee --machine <name-or-id> port list 只看一台机器。JSON 输出 orchbee.port.list v1。"
                },
            ),
        }
    }

    /// The heading row of `port list`.
    pub(crate) const fn cli_service_headers(self) -> [&'static str; 6] {
        match self.locale {
            Locale::EnUs => [
                "PORT",
                "SERVICE",
                "STARTED BY",
                "RUNNING",
                "MACHINE",
                "HANDLE",
            ],
            Locale::ZhCn => ["端口", "服务", "启动者", "已运行", "机器", "句柄"],
        }
    }

    /// The heading row of the forwards no listed service stands for.
    pub(crate) const fn cli_forward_headers(self) -> [&'static str; 3] {
        match self.locale {
            Locale::EnUs => ["PORT", "MACHINE", "REACHABLE AT"],
            Locale::ZhCn => ["端口", "机器", "访问地址"],
        }
    }

    /// The heading row of the programs that hold a port and are no service.
    pub(crate) const fn cli_holder_headers(self) -> [&'static str; 5] {
        match self.locale {
            Locale::EnUs => ["PORT", "PROGRAM", "KIND", "PID", "MACHINE"],
            Locale::ZhCn => ["端口", "程序", "类型", "PID", "机器"],
        }
    }

    /// The heading row of `process list`.
    pub(crate) const fn cli_terminal_headers(self) -> [&'static str; 6] {
        match self.locale {
            Locale::EnUs => [
                "TERMINAL / PROCESS",
                "CPU",
                "MEMORY",
                "RUNNING",
                "PORTS",
                "WORKSPACE / COMMAND",
            ],
            Locale::ZhCn => [
                "终端 / 进程",
                "CPU",
                "内存",
                "已运行",
                "端口",
                "工作区 / 命令",
            ],
        }
    }

    /// A Workspace above its services, with the machine it runs on when that is another.
    pub(crate) fn cli_workspace_heading(
        self,
        label: &str,
        caller: bool,
        machine: Option<MachineName<'_>>,
    ) -> String {
        let label = unquoted(label);
        let machine = machine.map(|machine| self.on(machine));
        match (self.locale, caller, machine) {
            (_, false, None) => label,
            (Locale::EnUs, true, None) => format!("{label} (this Workspace)"),
            (Locale::ZhCn, true, None) => format!("{label}（当前工作区）"),
            (Locale::EnUs, false, Some(machine)) => format!("{label} ({machine})"),
            (Locale::ZhCn, false, Some(machine)) => format!("{label}（在{machine}）"),
            (Locale::EnUs, true, Some(machine)) => format!("{label} (this Workspace, {machine})"),
            (Locale::ZhCn, true, Some(machine)) => format!("{label}（当前工作区，在{machine}）"),
        }
    }

    /// Above the services whose terminal stands in no Workspace.
    pub(crate) const fn cli_no_workspace(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "No Workspace",
            Locale::ZhCn => "没有工作区",
        }
    }

    /// In place of a list without a service. `whole` says that every machine it would come from
    /// was read.
    pub(crate) const fn cli_no_services(self, whole: bool) -> &'static str {
        match (self.locale, whole) {
            (Locale::EnUs, true) => "No services are running.",
            (Locale::ZhCn, true) => "没有正在运行的服务。",
            (Locale::EnUs, false) => "No services were found.",
            (Locale::ZhCn, false) => "没有找到服务。",
        }
    }

    /// In place of a list without a terminal, as [`Self::cli_no_services`] says it.
    pub(crate) const fn cli_no_terminals(self, whole: bool) -> &'static str {
        match (self.locale, whole) {
            (Locale::EnUs, true) => "No terminals are running.",
            (Locale::ZhCn, true) => "没有正在运行的终端。",
            (Locale::EnUs, false) => "No terminals were found.",
            (Locale::ZhCn, false) => "没有找到终端。",
        }
    }

    pub(crate) const fn cli_forwards_heading(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Forwarded ports",
            Locale::ZhCn => "已转发的端口",
        }
    }

    pub(crate) const fn cli_holders_heading(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Other programs using ports",
            Locale::ZhCn => "其他占用端口的程序",
        }
    }

    pub(crate) const fn cli_no_holders(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "None were found.",
            Locale::ZhCn => "没有找到。",
        }
    }

    /// How long something has run, in its largest whole unit.
    pub(crate) fn cli_running_time(self, seconds: u64) -> String {
        const MINUTE: u64 = 60;
        const HOUR: u64 = 60 * MINUTE;
        const DAY: u64 = 24 * HOUR;
        let (amount, english, chinese) = match seconds {
            0..MINUTE => (seconds, "s", "秒"),
            MINUTE..HOUR => (seconds / MINUTE, "min", "分钟"),
            HOUR..DAY => (seconds / HOUR, "h", "小时"),
            _ => (seconds / DAY, "d", "天"),
        };
        match self.locale {
            Locale::EnUs => format!("{amount} {english}"),
            Locale::ZhCn => format!("{amount} {chinese}"),
        }
    }

    /// In place of a running time, for what a machine listed before it could no longer be read.
    pub(crate) const fn cli_from_before(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "from before",
            Locale::ZhCn => "之前的情况",
        }
    }

    /// Where the port `local_port` of the Session's computer is reached.
    pub(crate) fn cli_forward_address(self, local_port: NonZeroU16, here: bool) -> String {
        match (here, self.locale) {
            (true, _) => format!("localhost:{local_port}"),
            (false, Locale::EnUs) => format!("port {local_port} of the Session's computer"),
            (false, Locale::ZhCn) => format!("会话所在电脑的 {local_port} 端口"),
        }
    }

    /// [`Self::cli_forward_address`] of a service's `port` and, when that is another port than its
    /// own, why.
    pub(crate) fn cli_forward_target(
        self,
        port: NonZeroU16,
        local_port: NonZeroU16,
        here: bool,
    ) -> String {
        let address = self.cli_forward_address(local_port, here);
        match (self.locale, here && port != local_port) {
            (_, false) => address,
            (Locale::EnUs, true) => {
                format!("{address} (port {port} is taken on this computer)")
            }
            (Locale::ZhCn, true) => format!("{address}（本机的 {port} 端口已被占用）"),
        }
    }

    /// Under a forwarded service: where it is reached.
    pub(crate) fn cli_forwarded(self, target: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Forwarded to {target}"),
            Locale::ZhCn => format!("已转发到 {target}"),
        }
    }

    pub(crate) const fn cli_holder_kind(self, kind: PortHolderKind) -> &'static str {
        match (self.locale, kind) {
            (Locale::EnUs, PortHolderKind::Outside) => "Outside Orchbee",
            (Locale::ZhCn, PortHolderKind::Outside) => "Orchbee 之外",
            (Locale::EnUs, PortHolderKind::Agent) => "Used by an Agent",
            (Locale::ZhCn, PortHolderKind::Agent) => "Agent 自用",
            (Locale::EnUs, PortHolderKind::Browser) => "Browser automation",
            (Locale::ZhCn, PortHolderKind::Browser) => "浏览器自动化",
            (Locale::EnUs, PortHolderKind::Debugger) => "Debugger",
            (Locale::ZhCn, PortHolderKind::Debugger) => "调试器",
            (_, PortHolderKind::Orchbee) => "Orchbee",
            (Locale::EnUs, PortHolderKind::Private) => "Internal port",
            (Locale::ZhCn, PortHolderKind::Private) => "内部端口",
        }
    }

    /// Of a holder its machine does not name.
    pub(crate) const fn cli_unknown_program(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Unknown program",
            Locale::ZhCn => "未知程序",
        }
    }

    /// The field names of `port get`.
    pub(crate) const fn cli_holder_fields(self) -> &'static HolderFields {
        match self.locale {
            Locale::EnUs => &HolderFields {
                service: "Service",
                program: "Program",
                kind: "Kind",
                addresses: "Listens on",
                starter: "Started by",
                terminal: "Terminal",
                handle: "Handle",
                workspace: "Workspace",
                machine: "Machine",
                running: "Running",
                forwarded: "Forwarded",
                forwards: "Forwards",
                pid: "PID",
                process: "Process ID",
            },
            Locale::ZhCn => &HolderFields {
                service: "服务",
                program: "程序",
                kind: "类型",
                addresses: "监听地址",
                starter: "启动者",
                terminal: "终端",
                handle: "句柄",
                workspace: "工作区",
                machine: "机器",
                running: "已运行",
                forwarded: "转发",
                forwards: "转发自",
                pid: "PID",
                process: "进程 ID",
            },
        }
    }

    /// What `port` of the machine `name` is, for the listener of a forward.
    pub(crate) fn cli_forward_origin(self, port: NonZeroU16, name: &str) -> String {
        let name = unquoted(name);
        match self.locale {
            Locale::EnUs => format!("port {port} of {name}"),
            Locale::ZhCn => format!("{name} 的 {port} 端口"),
        }
    }

    /// Why what a machine lists is not all that runs there now; none for one that lists it all.
    /// `listed` says that rows of it from before are shown.
    pub(crate) fn cli_machine_standing(
        self,
        machine: MachineName<'_>,
        state: &ProcessesMachineState,
        partial: bool,
        listed: bool,
    ) -> Option<String> {
        let on = self.on(machine);
        Some(match (self.locale, state) {
            (Locale::EnUs, ProcessesMachineState::Unreachable { reason }) => format!(
                "{} · {} ({})",
                self.name(machine),
                self.cli_labels().machine_state(*reason),
                if listed {
                    "what is listed there is from before"
                } else {
                    "what runs there is not known"
                }
            ),
            (Locale::ZhCn, ProcessesMachineState::Unreachable { reason }) => format!(
                "{} · {}（{}）",
                self.name(machine),
                self.cli_labels().machine_state(*reason),
                if listed {
                    "列出的是之前的情况"
                } else {
                    "不知道那里运行着什么"
                }
            ),
            (Locale::EnUs, ProcessesMachineState::Unsupported {}) => {
                format!("The Orchbee {on} is too old to show what runs there. Update it first.")
            }
            (Locale::ZhCn, ProcessesMachineState::Unsupported {}) => {
                format!(
                    "{}的 Orchbee 版本太旧，无法显示那里运行的程序，请先更新。",
                    on.trim_start()
                )
            }
            (Locale::EnUs, ProcessesMachineState::Reading {}) => {
                format!("Still reading what runs {on}. Try again in a moment.")
            }
            (Locale::ZhCn, ProcessesMachineState::Reading {}) => {
                format!("仍在读取{on}运行的程序，请稍后再试。")
            }
            (Locale::EnUs, ProcessesMachineState::Current {}) if partial => {
                format!("Some terminals {on} still run on an older version and are not listed.")
            }
            (Locale::ZhCn, ProcessesMachineState::Current {}) if partial => {
                format!("{}有些终端仍在旧版本里运行，没有列出。", on.trim_start())
            }
            (Locale::EnUs | Locale::ZhCn, ProcessesMachineState::Current {}) => return None,
        })
    }

    /// For a machine a list was narrowed to that runs no terminal of the Session.
    pub(crate) fn cli_machine_without_terminals(self, machine: MachineName<'_>) -> String {
        let on = self.on(machine);
        match self.locale {
            Locale::EnUs => {
                format!("This Session runs no terminals {on}, so nothing there was read.")
            }
            Locale::ZhCn => format!("这个会话没有在{on}运行终端，因此没有读取那里的程序。"),
        }
    }

    /// `on mac` in English; in Chinese `mac 上`, which starts a sentence or follows a verb. A
    /// Latin name keeps a space from the Chinese around it.
    fn on(self, machine: MachineName<'_>) -> String {
        match (self.locale, machine) {
            (Locale::EnUs, machine) => format!("on {}", self.name(machine)),
            (Locale::ZhCn, MachineName::Here | MachineName::Session) => {
                format!("{}上", self.name(machine))
            }
            (Locale::ZhCn, MachineName::Other(_)) => format!(" {} 上", self.name(machine)),
        }
    }

    fn name(self, machine: MachineName<'_>) -> String {
        match (self.locale, machine) {
            (Locale::EnUs, MachineName::Here) => "this computer".to_owned(),
            (Locale::ZhCn, MachineName::Here) => "这台电脑".to_owned(),
            (Locale::EnUs, MachineName::Session) => "the Session's computer".to_owned(),
            (Locale::ZhCn, MachineName::Session) => "会话所在的电脑".to_owned(),
            (_, MachineName::Other(name)) => unquoted(name),
        }
    }

    /// A refusal of these commands' own.
    pub(crate) fn cli_processes_failure(self, failure: &Failure) -> String {
        let detail = |name: &str| {
            failure
                .details
                .as_ref()
                .and_then(|details| details.get(name))
        };
        let text = |name: &str| detail(name).and_then(Value::as_str);
        let port = detail("port").and_then(Value::as_u64).unwrap_or_default();
        let machine = match (text("machine"), detail("onThisComputer")) {
            (_, Some(Value::Bool(true))) | (None, _) => MachineName::Here,
            (Some("local"), _) => MachineName::Session,
            (Some(id), _) => MachineName::Other(text("machineLabel").unwrap_or(id)),
        };
        let reason = text("reason").unwrap_or_default();
        if reason == "machine-not-read" {
            return format!("{}\n", self.cli_machine_without_terminals(machine));
        }
        let state = match reason {
            "machine-reading" => Some(ProcessesMachineState::Reading {}),
            "machine-unsupported" => Some(ProcessesMachineState::Unsupported {}),
            "machine-unreachable" => detail("machineState")
                .and_then(|state| TerminalRuntimeMachineState::deserialize(state).ok())
                .map(|reason| ProcessesMachineState::Unreachable { reason }),
            _ => None,
        };
        if let Some(line) =
            state.and_then(|state| self.cli_machine_standing(machine, &state, false, false))
        {
            return format!("{line}\n");
        }
        let here = machine == MachineName::Here;
        let on = self.on(machine);
        let line = match (self.locale, reason) {
            (Locale::EnUs, "port-free") if here => format!("Nothing uses port {port}."),
            (Locale::ZhCn, "port-free") if here => format!("没有程序占用 {port} 端口。"),
            (Locale::EnUs, "port-free") => format!("Nothing uses port {port} {on}."),
            (Locale::ZhCn, "port-free") => {
                format!("{}没有程序占用 {port} 端口。", on.trim_start())
            }
            (Locale::EnUs, _) => "The command was refused.".to_owned(),
            (Locale::ZhCn, _) => "命令被拒绝。".to_owned(),
        };
        format!("{line}\n")
    }
}

/// The names of what `port get` says of a holder.
pub(crate) struct HolderFields {
    pub(crate) service: &'static str,
    pub(crate) program: &'static str,
    pub(crate) kind: &'static str,
    pub(crate) addresses: &'static str,
    pub(crate) starter: &'static str,
    pub(crate) terminal: &'static str,
    pub(crate) handle: &'static str,
    pub(crate) workspace: &'static str,
    pub(crate) machine: &'static str,
    pub(crate) running: &'static str,
    pub(crate) forwarded: &'static str,
    pub(crate) forwards: &'static str,
    pub(crate) pid: &'static str,
    pub(crate) process: &'static str,
}
