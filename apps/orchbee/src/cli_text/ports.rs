//! The words of the `port` and `process` commands: their help, the headings, marks and sentences
//! of what they list, and their own refusals.

use super::{CliText, HelpDetails, escape::unquoted};
use crate::{
    cli_outcome::Failure,
    invocation::{CommandPath, handles::is_plain_name},
    localization::Locale,
    terminal_title::display_name,
};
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
            CommandPath::PortOpen => HelpDetails::new(
                "orchbee port open [--format text|json]",
                if en {
                    "Show the Ports & Processes page of your Workspace, on its ports. A Workspace has one such page: it is shown where it is, or opens in the floating window. The keyboard moves to it only in a window that is on the Panel the command runs in, so an Agent never takes it from what a person types in elsewhere. Outside an Orchbee terminal, the one window that shows the Session is asked. For a list in the terminal, use port list. JSON emits orchbee.processes.open v1."
                } else {
                    "显示你所在工作区的“端口与进程”页面，并切到“端口”。每个工作区只有一个这样的页面：已有就在原处显示，否则在浮窗里打开。只有当窗口正停在命令所在的面板上时，键盘才会移过去，所以 Agent 不会抢走别人正在别处输入的键盘。在 Orchbee 终端之外，会使用显示该会话的唯一窗口。要在终端里看列表，请用 port list。JSON 输出 orchbee.processes.open v1。"
                },
            ),
            CommandPath::ProcessOpen => HelpDetails::new(
                "orchbee process open [--format text|json]",
                if en {
                    "Show the Ports & Processes page of your Workspace, on its processes. It opens and moves the keyboard as port open does. For a list in the terminal, use process list. JSON emits orchbee.processes.open v1."
                } else {
                    "显示你所在工作区的“端口与进程”页面，并切到“进程”。打开方式和键盘的移动与 port open 相同。要在终端里看列表，请用 process list。JSON 输出 orchbee.processes.open v1。"
                },
            ),
            CommandPath::PortStop => HelpDetails::new(
                "orchbee port stop <port> --confirm [--workspace <workspace>] [--end-terminal] [--format text|json]",
                if en {
                    "Stop the service on a port, with what was started to run it, such as npm run dev around vite. --confirm is required. In an Orchbee terminal it stops only a service of your own Workspace; for one of another Workspace it prints the command that does, so a port number alone never stops someone else's server. --workspace names that Workspace, and orchbee --machine <name-or-id> port stop <port> the machine. Only a service that port list shows can be stopped.\nWhen the service is what its terminal runs, the terminal ends with it, which needs --end-terminal. The command answers once the processes are gone, within 45 seconds. JSON emits orchbee.port.stop v1."
                } else {
                    "停止一个端口上的服务，以及为运行它而启动的程序，例如 vite 外层的 npm run dev。必须加 --confirm。在 Orchbee 终端里只会停止你所在工作区的服务；如果服务属于另一个工作区，会给出停止它的命令，所以只写端口号绝不会停掉别人的服务。--workspace 指定那个工作区，orchbee --machine <name-or-id> port stop <port> 指定机器。只能停止 port list 列出的服务。\n如果服务就是终端运行的程序，终端会随之结束，此时必须加 --end-terminal。进程都结束后命令才返回，最多 45 秒。JSON 输出 orchbee.port.stop v1。"
                },
            ),
            CommandPath::PortForward => HelpDetails::new(
                "orchbee port forward <port> [--format text|json]",
                if en {
                    "Make a port of another machine reachable on the Session's computer, at localhost and the same number, or the next free one when that is taken. The answer names the address. orchbee port forward <port> --machine <name-or-id> names the machine; in a terminal on another machine, a port of that machine is meant without it. A port that is forwarded already keeps its address. The forward stays until port unforward ends it; port list shows it. JSON emits orchbee.port.forward v1."
                } else {
                    "让会话所在的电脑能访问另一台机器的端口：地址是 localhost 加相同的端口号，该端口已被占用时使用下一个可用的。命令会返回这个地址。用 orchbee port forward <port> --machine <name-or-id> 指定机器；在另一台机器的终端里可以省略，表示那台机器的端口。已经转发的端口保持原来的地址。转发一直有效，直到用 port unforward 停止；port list 会列出它。JSON 输出 orchbee.port.forward v1。"
                },
            ),
            CommandPath::PortUnforward => HelpDetails::new(
                "orchbee port unforward <port> [--format text|json]",
                if en {
                    "Stop forwarding a port of another machine to the Session's computer. orchbee port unforward <port> --machine <name-or-id> names the machine; in a terminal on another machine, a port of that machine is meant without it. The service on that machine keeps running. JSON emits orchbee.port.forward v1."
                } else {
                    "停止把另一台机器的端口转发到会话所在的电脑。用 orchbee port unforward <port> --machine <name-or-id> 指定机器；在另一台机器的终端里可以省略，表示那台机器的端口。那台机器上的服务继续运行。JSON 输出 orchbee.port.forward v1。"
                },
            ),
            CommandPath::ProcessEnd => HelpDetails::new(
                "orchbee process end <id> --confirm [--end-terminal] [--format text|json]",
                if en {
                    "End one process in the Session's terminals, by the ID orchbee process list prints. The ID holds the PID and the time the process was created, so it never reaches a later process with the same PID; a PID alone is refused. --confirm is required: anything the process has not saved is lost. To stop a server with everything around it, use port stop.\nWhen the process is what its terminal runs, the terminal ends with it, which needs --end-terminal. The command answers once the process is gone, within 45 seconds. orchbee --machine <name-or-id> process end <id> looks on one machine only. JSON emits orchbee.process.end v1."
                } else {
                    "按 orchbee process list 输出的 ID，结束会话终端里的一个进程。ID 包含 PID 和进程的创建时间，所以绝不会结束后来使用同一 PID 的进程；单独的 PID 会被拒绝。必须加 --confirm：进程里尚未保存的内容会丢失。要停止一个服务及其外层程序，请用 port stop。\n如果进程就是终端运行的程序，终端会随之结束，此时必须加 --end-terminal。进程结束后命令才返回，最多 45 秒。orchbee --machine <name-or-id> process end <id> 只在一台机器上查找。JSON 输出 orchbee.process.end v1。"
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
    pub(crate) const fn cli_service_headers(self) -> [&'static str; 7] {
        match self.locale {
            Locale::EnUs => [
                "PORT",
                "SERVICE",
                "STARTED BY",
                "COMMAND",
                "RUNNING",
                "MACHINE",
                "HANDLE",
            ],
            Locale::ZhCn => ["端口", "服务", "启动者", "命令", "已运行", "机器", "句柄"],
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
    pub(crate) const fn cli_holder_headers(self) -> [&'static str; 6] {
        match self.locale {
            Locale::EnUs => ["PORT", "PROGRAM", "KIND", "PID", "MACHINE", "COMMAND"],
            Locale::ZhCn => ["端口", "程序", "类型", "PID", "机器", "命令"],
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
                format!("{address}, as port {port} is taken on this computer")
            }
            (Locale::ZhCn, true) => {
                format!("{address}，因为本机的 {port} 端口已被占用")
            }
        }
    }

    /// Under a forwarded service: where it is reached.
    pub(crate) fn cli_forwarded(self, target: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Forwarded to {target}"),
            Locale::ZhCn => format!("已转发到{}{target}", gap(target)),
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
                command: "Command",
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
                command: "命令",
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

    /// The `port` of `machine` that the listener of a forward serves.
    pub(crate) fn cli_forward_origin(self, port: NonZeroU16, machine: MachineName<'_>) -> String {
        match self.locale {
            Locale::EnUs => format!("port {port} of {}", self.name(machine)),
            Locale::ZhCn => format!("{}的 {port} 端口", self.start(machine)),
        }
    }

    /// What `port open` and `process open` did: the page of `workspace` opened, or the one it had
    /// is shown, on the category asked for.
    pub(crate) fn cli_processes_opened(self, result: &Value, workspace: &str) -> String {
        let text = |value: &Value| value.as_str().map(unquoted).unwrap_or_default();
        let handle = text(&result["handle"]);
        let workspace = unquoted(workspace);
        let category = match (self.locale, result["view"] == "processes") {
            (Locale::EnUs, false) => "Ports",
            (Locale::ZhCn, false) => "端口",
            (Locale::EnUs, true) => "Processes",
            (Locale::ZhCn, true) => "进程",
        };
        let opened = match (self.locale, result["outcome"] == "existing") {
            (Locale::EnUs, false) => {
                format!("Opened Ports & Processes in {workspace} as {handle}.")
            }
            (Locale::ZhCn, false) => {
                format!("已在 {workspace} 打开“端口与进程”（{handle}）。")
            }
            (Locale::EnUs, true) => format!(
                "Ports & Processes is already open in {workspace} as {handle}. It shows {category} now."
            ),
            (Locale::ZhCn, true) => {
                format!("{workspace} 已打开“端口与进程”（{handle}），现在显示“{category}”。")
            }
        };
        let focus = &result["focus"];
        let keyboard = match (self.locale, &focus["requested"], &focus["moved"]) {
            (Locale::EnUs, Value::Bool(true), Value::Bool(true)) => {
                Some("The keyboard moved to it.".to_owned())
            }
            (Locale::ZhCn, Value::Bool(true), Value::Bool(true)) => {
                Some("键盘已移到这个页面。".to_owned())
            }
            (Locale::EnUs, Value::Bool(true), _) => Some(format!(
                "The keyboard stayed where it was ({}).",
                text(&focus["reason"])
            )),
            (Locale::ZhCn, Value::Bool(true), _) => {
                Some(format!("键盘没有移动（{}）。", text(&focus["reason"])))
            }
            _ => None,
        };
        let lines: Vec<_> = [
            Some(opened),
            self.windows_showing(&result["windows"]),
            keyboard,
        ]
        .into_iter()
        .flatten()
        .collect();
        lines.join("\n") + "\n"
    }

    /// What `port stop` did with the service `name`: stopped it, or found it ended.
    pub(crate) fn cli_port_stopped(self, name: &str, port: NonZeroU16, stopped: bool) -> String {
        match (self.locale, stopped) {
            (Locale::EnUs, true) => format!("Stopped {name} on port {port}."),
            (Locale::ZhCn, true) => format!("已停止 {port} 端口的 {name}。"),
            (Locale::EnUs, false) => format!("{name} on port {port} had already ended."),
            (Locale::ZhCn, false) => format!("{port} 端口的 {name} 此前已经结束。"),
        }
    }

    /// As [`Self::cli_port_stopped`], of `process end`.
    pub(crate) fn cli_process_ended(self, id: &str, name: &str, ended: bool) -> String {
        match (self.locale, ended) {
            (Locale::EnUs, true) => format!("Ended {id}: {name}"),
            (Locale::ZhCn, true) => format!("已结束 {id}：{name}"),
            (Locale::EnUs, false) => format!("{id} had already ended: {name}"),
            (Locale::ZhCn, false) => format!("{id} 此前已经结束：{name}"),
        }
    }

    /// Of the terminal that ran what was ended. Its Panel stays, with what was printed there.
    pub(crate) fn cli_terminal_ended(self, name: Option<&str>) -> String {
        match (self.locale, name.map(unquoted)) {
            (Locale::EnUs, Some(name)) => format!("The terminal “{name}” ended with it."),
            (Locale::ZhCn, Some(name)) => format!("终端“{name}”已随之结束。"),
            (Locale::EnUs, None) => "Its terminal ended with it.".to_owned(),
            (Locale::ZhCn, None) => "它的终端已随之结束。".to_owned(),
        }
    }

    pub(crate) fn cli_port_forwarded(
        self,
        port: NonZeroU16,
        machine: MachineName<'_>,
        target: &str,
    ) -> String {
        match self.locale {
            Locale::EnUs => {
                format!(
                    "Port {port} of {} is reachable at {target}.",
                    self.name(machine)
                )
            }
            Locale::ZhCn => format!(
                "{}的 {port} 端口已转发到{}{target}。",
                self.start(machine),
                gap(target)
            ),
        }
    }

    pub(crate) fn cli_port_unforwarded(
        self,
        port: NonZeroU16,
        machine: MachineName<'_>,
        address: &str,
    ) -> String {
        match self.locale {
            Locale::EnUs => format!(
                "Port {port} of {} is no longer forwarded to {address}.",
                self.name(machine)
            ),
            Locale::ZhCn => format!(
                "{}的 {port} 端口不再转发到{}{address}。",
                self.start(machine),
                gap(address)
            ),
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
        let start = self.start(machine);
        Some(match (self.locale, state) {
            (Locale::EnUs, ProcessesMachineState::Unreachable { reason }) => {
                let reason = self.cli_labels().machine_state(*reason);
                let before = if listed {
                    " The list shows what ran there before."
                } else {
                    ""
                };
                format!("{start} isn't connected ({reason}).{before}")
            }
            (Locale::ZhCn, ProcessesMachineState::Unreachable { reason }) => {
                let reason = self.cli_labels().machine_state(*reason);
                let before = if listed {
                    "，列表里是之前在那里运行的程序"
                } else {
                    ""
                };
                format!("{start}未连接（{reason}）{before}。")
            }
            (Locale::EnUs, ProcessesMachineState::Unsupported {}) => match machine {
                MachineName::Other(_) => {
                    format!("The Orchbee {on} is too old to show what runs there. Update it first.")
                }
                MachineName::Here | MachineName::Session => {
                    format!("The terminals {on} still run on an older version and are not listed.")
                }
            },
            (Locale::ZhCn, ProcessesMachineState::Unsupported {}) => match machine {
                MachineName::Other(_) => {
                    format!("{start}上的 Orchbee 版本太旧，无法显示那里运行的程序，请先更新。")
                }
                MachineName::Here | MachineName::Session => {
                    format!("{start}上的终端仍在旧版本里运行，没有列出。")
                }
            },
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
                format!("{start}上有些终端仍在旧版本里运行，没有列出。")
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

    /// `on mac`, or in Chinese ` mac 上` after other words.
    fn on(self, machine: MachineName<'_>) -> String {
        let name = self.name(machine);
        match self.locale {
            Locale::EnUs => format!("on {name}"),
            Locale::ZhCn => format!("{}{}上", gap(&name), self.start(machine)),
        }
    }

    /// `machine` at the start of a sentence, in Chinese with the space that a Latin name keeps from
    /// the word after it.
    fn start(self, machine: MachineName<'_>) -> String {
        match (self.locale, machine) {
            (Locale::EnUs, MachineName::Here) => "This computer".to_owned(),
            (Locale::EnUs, MachineName::Session) => "The Session's computer".to_owned(),
            (Locale::EnUs, MachineName::Other(_)) => self.name(machine),
            (Locale::ZhCn, _) => {
                let name = self.name(machine);
                let after = if name.ends_with(|last: char| last.is_ascii()) {
                    " "
                } else {
                    ""
                };
                format!("{name}{after}")
            }
        }
    }

    fn name(self, machine: MachineName<'_>) -> String {
        match (self.locale, machine) {
            (Locale::EnUs, MachineName::Here) => "this computer".to_owned(),
            (Locale::ZhCn, MachineName::Here) => "本机".to_owned(),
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
        let candidates = detail("candidates")
            .and_then(Value::as_array)
            .map_or(&[][..], Vec::as_slice);
        let total = detail("totalCount")
            .and_then(Value::as_u64)
            .unwrap_or_default();
        let here = machine == MachineName::Here;
        let on = self.on(machine);
        let line = match (self.locale, reason) {
            (Locale::EnUs, "port-free") if here => format!("Nothing uses port {port}."),
            (Locale::ZhCn, "port-free") if here => format!("没有程序占用 {port} 端口。"),
            (Locale::EnUs, "port-free") => format!("Nothing uses port {port} {on}."),
            (Locale::ZhCn, "port-free") => {
                format!("{}上没有程序占用 {port} 端口。", self.start(machine))
            }
            (Locale::EnUs, "no-service") => {
                let on = if here { String::new() } else { format!(" {on}") };
                let holder = port_get(port, machine, text("machine"));
                format!(
                    "No service in the Session's terminals was found on port {port}{on}. {holder} shows who holds it."
                )
            }
            (Locale::ZhCn, "no-service") => {
                let on = if here {
                    String::new()
                } else {
                    format!("{}上", self.start(machine))
                };
                let holder = port_get(port, machine, text("machine"));
                format!(
                    "{on}没有找到会话终端里使用 {port} 端口的服务。{holder} 可查看它被谁占用。"
                )
            }
            (Locale::EnUs, "other-workspace") if total > 1 => format!(
                "The services on port {port} run in other Workspaces. To stop one of them, run:"
            ),
            (Locale::ZhCn, "other-workspace") if total > 1 => {
                format!("{port} 端口的服务都运行在其他工作区。要停止其中一个，请运行：")
            }
            (Locale::EnUs, "other-workspace") => {
                format!("The service on port {port} runs in another Workspace. To stop it, run:")
            }
            (Locale::ZhCn, "other-workspace") => {
                format!("{port} 端口的服务运行在另一个工作区。要停止它，请运行：")
            }
            (Locale::EnUs, "workspace-unknown") => format!(
                "Orchbee cannot tell which Workspace this command runs in. To stop the service on port {port}, run:"
            ),
            (Locale::ZhCn, "workspace-unknown") => format!(
                "Orchbee 无法判断这条命令在哪个工作区里运行。要停止 {port} 端口的服务，请运行："
            ),
            (Locale::EnUs, "several-services") => {
                format!("Several services use port {port}. To stop one of them, run:")
            }
            (Locale::ZhCn, "several-services") => {
                format!("有多个服务使用 {port} 端口。要停止其中一个，请运行：")
            }
            (Locale::EnUs, "no-process") => {
                "No process with this ID runs in the Session's terminals. orchbee process list shows what does.".to_owned()
            }
            (Locale::ZhCn, "no-process") => {
                "会话的终端里没有这个 ID 的进程。使用 orchbee process list 查看正在运行的进程。".to_owned()
            }
            (Locale::EnUs, "several-processes") => {
                "Processes on several machines have this ID. Name one machine with --machine.".to_owned()
            }
            (Locale::ZhCn, "several-processes") => {
                "多台机器上都有这个 ID 的进程。请用 --machine 指定一台机器。".to_owned()
            }
            (locale, "ends-terminal") => {
                let command = unquoted(text("command").unwrap_or_default());
                let title = text("terminalTitle").and_then(|title| display_name(title, locale));
                match (locale, title.as_deref().map(unquoted)) {
                    (Locale::EnUs, Some(title)) => format!(
                        "“{command}” is what the terminal “{title}” runs, so the terminal ends with it. Add --end-terminal to go on."
                    ),
                    (Locale::ZhCn, Some(title)) => format!(
                        "终端“{title}”运行的就是“{command}”，停止后终端也会结束。要继续，请加上 --end-terminal。"
                    ),
                    (Locale::EnUs, None) => format!(
                        "“{command}” is what its terminal runs, so the terminal ends with it. Add --end-terminal to go on."
                    ),
                    (Locale::ZhCn, None) => format!(
                        "它的终端运行的就是“{command}”，停止后终端也会结束。要继续，请加上 --end-terminal。"
                    ),
                }
            }
            (Locale::EnUs, "not-stoppable") => {
                "Orchbee ends only what runs in the Session's terminals.".to_owned()
            }
            (Locale::ZhCn, "not-stoppable") => "Orchbee 只能结束会话的终端里运行的程序。".to_owned(),
            (Locale::EnUs, "refused") => "The system did not let Orchbee end it.".to_owned(),
            (Locale::ZhCn, "refused") => "系统不允许 Orchbee 结束它。".to_owned(),
            (Locale::EnUs, "still-running") => {
                "It is still running. orchbee process list shows what is left of it.".to_owned()
            }
            (Locale::ZhCn, "still-running") => {
                "它还在运行。使用 orchbee process list 查看仍在运行的进程。".to_owned()
            }
            (Locale::EnUs, "outcome-unknown") => {
                "The answer did not arrive, so this may or may not have taken effect. Look with orchbee port list or orchbee process list before you run it again.".to_owned()
            }
            (Locale::ZhCn, "outcome-unknown") => {
                "没有收到答复，不确定是否已经生效。再次运行前，请先用 orchbee port list 或 orchbee process list 查看。".to_owned()
            }
            (Locale::EnUs, "no-port-free") => "No more ports can be forwarded. End a forward you no longer need first.".to_owned(),
            (Locale::ZhCn, "no-port-free") => "不能再转发更多端口了，请先停止一个不再需要的转发。".to_owned(),
            (Locale::EnUs, "no-forward") => {
                format!("Port {port} of {} is not forwarded.", self.name(machine))
            }
            (Locale::ZhCn, "no-forward") => {
                format!("{}的 {port} 端口没有转发。", self.start(machine))
            }
            (Locale::EnUs, "no-window") => {
                "No window shows a Workspace of this Session. Run this in an Orchbee terminal, or open a window first.".to_owned()
            }
            (Locale::ZhCn, "no-window") => {
                "没有窗口显示这个会话的工作区。请在 Orchbee 终端里运行，或先打开一个窗口。".to_owned()
            }
            (Locale::EnUs, "several-windows") => {
                "Several windows show this Session. Run this in an Orchbee terminal of the Workspace you mean.".to_owned()
            }
            (Locale::ZhCn, "several-windows") => {
                "有多个窗口显示这个会话。请在要打开的工作区的 Orchbee 终端里运行。".to_owned()
            }
            (Locale::EnUs, "machine-required") => {
                "Name the machine whose port to forward with --machine. orchbee machine list shows the machines.".to_owned()
            }
            (Locale::ZhCn, "machine-required") => {
                "请用 --machine 指定要转发哪台机器的端口。使用 orchbee machine list 查看机器。".to_owned()
            }
            (Locale::EnUs, "machine-unreachable") => {
                format!("{} isn't connected.", self.start(machine))
            }
            (Locale::ZhCn, "machine-unreachable") => {
                format!("{}未连接。", self.start(machine))
            }
            (Locale::EnUs, _) => "The command was refused.".to_owned(),
            (Locale::ZhCn, _) => "命令被拒绝。".to_owned(),
        };
        let more = total.saturating_sub(candidates.len() as u64);
        let mut out = format!("{line}\n");
        for candidate in candidates {
            out.push_str(&self.cli_stop_candidate(port, candidate));
        }
        if more > 0 {
            out.push_str(&match self.locale {
                Locale::EnUs => format!("  and {more} more\n"),
                Locale::ZhCn => format!("  以及另外 {more} 个\n"),
            });
        }
        out
    }

    /// A service `port stop` could mean, with the command that stops it alone.
    fn cli_stop_candidate(self, port: u64, candidate: &Value) -> String {
        let text = |name: &str| candidate[name].as_str();
        let options: Option<Vec<&str>> = candidate["options"]
            .as_array()
            .map(|options| options.iter().filter_map(Value::as_str).collect());
        let command = match options {
            Some(options) => format!("orchbee port stop {port} {} --confirm", options.join(" ")),
            None => format!(
                "orchbee process end {} --confirm",
                text("processId").unwrap_or_default()
            ),
        };
        let place = text("workspaceLabel")
            .into_iter()
            .chain(text("machineLabel"))
            .chain(text("program"))
            .map(unquoted)
            .collect::<Vec<_>>()
            .join(" · ");
        format!("  {place}\n    {command}\n")
    }
}

/// The command that shows who holds `port` of `machine`, whose placement is `id`.
fn port_get(port: u64, machine: MachineName<'_>, id: Option<&str>) -> String {
    let named = match machine {
        MachineName::Here => None,
        MachineName::Other(label) if is_plain_name(label) => Some(label),
        MachineName::Session | MachineName::Other(_) => id,
    };
    let option = named.map_or_else(String::new, |name| format!(" --machine {name}"));
    format!("orchbee port get {port}{option}")
}

/// What stands between Chinese words and `text` after them: a space before a Latin letter or digit.
fn gap(text: &str) -> &'static str {
    if text.starts_with(|first: char| first.is_ascii()) {
        " "
    } else {
        ""
    }
}

/// The names of what `port get` says of a holder.
pub(crate) struct HolderFields {
    pub(crate) service: &'static str,
    pub(crate) program: &'static str,
    pub(crate) kind: &'static str,
    pub(crate) addresses: &'static str,
    pub(crate) starter: &'static str,
    pub(crate) command: &'static str,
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
