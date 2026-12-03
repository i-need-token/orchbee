//! Saved-machine CLI help and result messages; native picker text stays with its surface. Raw
//! OpenSSH diagnostics never reach this copy; they only classify a failure, except the prompt of a
//! question `machine connect` shows verbatim, escaped and bounded, because only `ssh` knows what
//! it asks and who asks it.
use super::Locale;

/// What a login question `machine connect` puts on the console asks; every interface words it
/// from the same sentences.
pub(crate) use crate::localization::MachineQuestion;
use orchbee_workbench_client::application::machine_question::shown_lines;
#[cfg(test)]
use orchbee_workbench_client::application::machine_question::{
    PROMPT_LINE_CHARACTERS, PROMPT_LINES,
};

#[cfg(test)]
mod tests;

/// What `machine connect` says about a remembered answer.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RememberedLine {
    /// `ssh` refused the remembered answer, which is deleted.
    Rejected,
    /// `--remember` cannot be honored: no store can be used in this login.
    Unavailable,
    /// `--remember` cannot be honored: the local `ssh` is older than OpenSSH 8.5.
    NeedsNewerSsh,
}

impl super::CliText {
    /// What `machine connect` writes on standard error before it reads an answer for the machine
    /// whose `ssh` target is `target`: each line of `ssh`'s own `prompt`, escaped and bounded, then
    /// one line of Orchbee's wording for the kind; `repeated` says `ssh` refused the previous
    /// answer of this kind.
    pub(crate) fn cli_machine_question(
        self,
        target: &str,
        question: &MachineQuestion<'_>,
        prompt: &str,
        repeated: bool,
    ) -> String {
        let said = self.locale.machine_question_said();
        let mut shown = String::new();
        for line in shown_lines(prompt) {
            shown.push_str(said);
            shown.push_str(&line);
            shown.push('\n');
        }
        let asked = self
            .locale
            .machine_question_asked(target, question, repeated);
        format!("{shown}{asked}")
    }

    /// The line `machine connect` writes about a remembered answer: `ssh` refused the one the
    /// store held, which is deleted, or `--remember` cannot be honored here and why.
    pub(crate) fn cli_machine_remembered(self, line: RememberedLine) -> &'static str {
        match (self.locale, line) {
            (Locale::EnUs, RememberedLine::Rejected) => "The saved password no longer works.\n",
            (Locale::ZhCn, RememberedLine::Rejected) => "保存的密码已失效。\n",
            (Locale::EnUs, RememberedLine::Unavailable) => {
                "Passwords can't be remembered in this kind of login.\n"
            }
            (Locale::ZhCn, RememberedLine::Unavailable) => "在这种登录方式下不能记住密码。\n",
            (Locale::EnUs, RememberedLine::NeedsNewerSsh) => {
                "Passwords can be remembered with OpenSSH 8.5 or later.\n"
            }
            (Locale::ZhCn, RememberedLine::NeedsNewerSsh) => {
                "需要 OpenSSH 8.5 或更高版本才能记住密码。\n"
            }
        }
    }

    /// The line `machine connect` writes when an answer was not delivered: `again` when the answer
    /// held a character `ssh` cannot take and the question is asked again; otherwise its endpoint
    /// was gone or refused it and the login stops.
    pub(crate) fn cli_machine_answer_undelivered(self, again: bool) -> String {
        format!("{}\n", self.locale.machine_answer_undelivered(again))
    }

    /// The line a command writes when the login to the Machine `label` waits for a person who
    /// answers elsewhere: at an Orchbee interface, or at another terminal's `machine connect`.
    pub(crate) fn cli_machine_waiting(self, label: &str) -> String {
        let label = super::escape::unquoted(label);
        match self.locale {
            Locale::EnUs => format!("Waiting for login to {label}…\n"),
            Locale::ZhCn => format!("正在等待登录 {label}…\n"),
        }
    }

    /// The line a list on this computer writes for a connected machine that did not answer.
    pub(crate) fn cli_machine_unlisted(self, label: &str, agents: bool) -> String {
        let label = super::escape::unquoted(label);
        match (self.locale, agents) {
            (Locale::EnUs, false) => {
                format!(
                    "{label} did not answer; its Workspaces are not listed.
"
                )
            }
            (Locale::EnUs, true) => format!(
                "{label} did not answer; its Agents are not listed.
"
            ),
            (Locale::ZhCn, false) => format!(
                "{label} 没有应答，未列出它的工作区。
"
            ),
            (Locale::ZhCn, true) => format!(
                "{label} 没有应答，未列出它的智能体。
"
            ),
        }
    }

    pub(crate) fn cli_machine_route_failure(self, unknown: bool) -> &'static str {
        match (self.locale, unknown) {
            (Locale::EnUs, false) => "Remote command was not submitted.",
            (Locale::ZhCn, false) => "远端命令未提交。",
            (Locale::EnUs, true) => {
                "Remote command outcome is unknown. Check remote state before retrying."
            }
            (Locale::ZhCn, true) => "远端命令结果未知，请检查远端状态后再决定是否重试。",
        }
    }

    /// The one line of `--machine <selector> server stop` for the hub's `outcome` on the Machine
    /// `label`; `interrupted` says that an interrupt ended the wait, not the stop.
    pub(crate) fn cli_machine_stop_result(
        self,
        label: &str,
        outcome: &str,
        interrupted: bool,
    ) -> String {
        let label = super::escape::quoted(label);
        let state = match (self.locale, outcome) {
            (Locale::EnUs, "stopped") => "stopped",
            (Locale::ZhCn, "stopped") => "已停止",
            (Locale::EnUs, "not-running") => "no Session was running",
            (Locale::ZhCn, "not-running") => "会话未在运行",
            (Locale::EnUs, "not-online") => "the machine is not online",
            (Locale::ZhCn, "not-online") => "机器未上线",
            (Locale::EnUs, "not-found") => "no such saved machine",
            (Locale::ZhCn, "not-found") => "没有这台已保存的机器",
            (Locale::EnUs, "failed") => "failed",
            (Locale::ZhCn, "failed") => "失败",
            (Locale::EnUs, "stopping") => "the background machine hub is closing; try again",
            (Locale::ZhCn, "stopping") => "后台连接进程正在关闭，请重试",
            (Locale::EnUs, _) => "outcome unknown",
            (Locale::ZhCn, _) => "结果未知",
        };
        let waiting = match (self.locale, interrupted) {
            (_, false) => "",
            (Locale::EnUs, true) => " (wait cancelled; the stop may go on)",
            (Locale::ZhCn, true) => "（已取消等待，停止可能仍在进行）",
        };
        match self.locale {
            Locale::EnUs => format!("Session stop on machine {label}: {state}{waiting}\n"),
            Locale::ZhCn => format!("机器 {label} 的会话停止：{state}{waiting}\n"),
        }
    }

    pub(crate) fn cli_machine_help(
        self,
        path: crate::invocation::CommandPath,
    ) -> crate::cli_text::HelpDetails {
        use crate::invocation::CommandPath as C;
        let (usage, english, chinese) = match path {
            C::MachineList => (
                "orchbee machine list [--format text|json]",
                "List this computer first, as local, then each saved machine with its color, its state and its free processor share, memory and disk; disk is the volume of the home folder. States and other machines' capacity come from the background machine hub running now, which reads this computer once a second and asks a connected machine at most once every 3 seconds; the command starts no hub, connects no machine and creates no directories. Without a hub nothing carries a saved machine, which reads offline, disabled or unsupported as its record says, and only this computer's memory and disk are read. A value that cannot be read shows as — in text and \"unknown\" in JSON. A machine a later version saved with a connection kind this version does not know is listed as unsupported.",
                "先列出这台电脑（local），再列出每台已保存的机器及其颜色、状态和空闲的处理器份额、内存和磁盘；磁盘指主目录所在的卷。状态和其他机器的空闲资源来自正在运行的后台连接进程：它每秒读取一次这台电脑，对已连接的机器最多每 3 秒询问一次。本命令不启动连接进程，不连接机器，也不创建目录。没有连接进程时，已保存的机器无人连接，按记录显示为离线、已停用或不支持，这台电脑只读取内存和磁盘。读取不到的值在文本中显示为 —，在 JSON 中为 \"unknown\"。更新版本保存的、使用此版本不认识的连接方式的机器显示为不支持。",
            ),
            C::MachineAdd if orchbee_local_runtime::is_release() => (
                "orchbee machine add <ssh-target> [--label <label>] [--color <color|#rrggbb>] [--remote-session <name>] [--format text|json]",
                "The label defaults to the target's host name; names may repeat, and the ID then tells machines apart. The name local, in any letter case, always means this computer and is refused. The machine's name is shown in its color; without --color it takes the color the fewest saved machines use, the earliest of cyan, teal, sky, blue, indigo, violet, purple, magenta, pink, brown, slate and grey among equals; #rrggbb gives a color of your own. The remote must run Windows, macOS or Linux on x64 or ARM64 with an available Orchbee installation of the same environment kind: release with release, a development or test build with a development or test build. Product versions may differ; the remote Session checks each connection. Session defaults to default. Sign-in questions are asked as machine connect asks them, and preparation has a 90-second deadline that time spent answering them does not count against. Failed preparation does not save the machine; an already started remote session is retained. Automatic remote installation is not available yet.",
                "名称默认使用目标的主机名；名称可以重复，此时用 ID 区分。名称 local（不区分大小写）始终指这台电脑，不能使用。机器名称以其颜色显示；不加 --color 时取已保存机器用得最少的颜色，数量相同时按 cyan、teal、sky、blue、indigo、violet、purple、magenta、pink、brown、slate、grey 的顺序取第一个；#rrggbb 可指定自定义颜色。远端须为 x64 或 ARM64 上的 Windows、macOS 或 Linux，且有可用的同类 Orchbee 安装：正式版对正式版，开发版或测试版对开发版或测试版。产品版本可以不同，远端会话会检查每个连接。会话默认 default。登录问题的询问方式与 machine connect 相同；准备过程期限为 90 秒，回答登录问题的时间不计入。准备失败不保存机器；已启动的远端会话会保留。自动安装远端程序暂不可用。",
            ),
            C::MachineAdd => (
                "orchbee machine add <ssh-target> [--label <label>] [--color <color|#rrggbb>] [--install] [--format text|json]",
                "The label defaults to the target's host name; names may repeat, and the ID then tells machines apart. The name local, in any letter case, always means this computer and is refused. The machine's name is shown in its color; without --color it takes the color the fewest saved machines use, the earliest of cyan, teal, sky, blue, indigo, violet, purple, magenta, pink, brown, slate and grey among equals; #rrggbb gives a color of your own. The remote must run Windows, macOS or Linux on x64 or ARM64 with this build's environment and version of Orchbee: a build from the same checkout path. With --install, a machine without it, or with an older version, first gets this computer's, in that environment's own folder there, leaving any other Orchbee there alone; the command then waits up to 30 minutes, and a copy that stops moving for a minute fails. A machine with a newer version makes this computer the one to update. Sign-in questions are asked as machine connect asks them, and preparation has a 90-second deadline that time spent answering them does not count against. Failed preparation does not save the machine.",
                "名称默认使用目标的主机名；名称可以重复，此时用 ID 区分。名称 local（不区分大小写）始终指这台电脑，不能使用。机器名称以其颜色显示；不加 --color 时取已保存机器用得最少的颜色，数量相同时按 cyan、teal、sky、blue、indigo、violet、purple、magenta、pink、brown、slate、grey 的顺序取第一个；#rrggbb 可指定自定义颜色。远端须为 x64 或 ARM64 上的 Windows、macOS 或 Linux，且装有与本构建同一环境、同一版本的 Orchbee，即用同一检出路径构建的版本。使用 --install 时，没有装或版本较旧的机器会先装上这台电脑上的版本，装在该环境自己的文件夹里，不动那里的其他 Orchbee；命令此时最多等待 30 分钟，复制停滞一分钟即失败。机器上的版本较新时，需要先更新这台电脑。登录问题的询问方式与 machine connect 相同；准备过程期限为 90 秒，回答登录问题的时间不计入。准备失败不保存机器。",
            ),
            C::MachineRename => (
                "orchbee machine rename <id|label> --label <label> [--format text|json]",
                "Rename the machine with this ID, or the only machine with this exact name. Labels cannot be blank or contain control characters and are limited to 128 UTF-8 bytes. The name local, in any letter case, always means this computer and is refused.",
                "重命名具有此 ID 的机器，或唯一使用此完整名称的机器。名称不能为空白或含控制字符，最多 128 UTF-8 字节。名称 local（不区分大小写）始终指这台电脑，不能使用。",
            ),
            C::MachineSetColor => (
                "orchbee machine set-color <id|label> --color <color|#rrggbb> [--format text|json]",
                "Change the color of the machine with this ID, or the only machine with this exact name. The machine's name is shown in that color wherever it is written; other machines keep theirs, and several machines may share a color.",
                "修改具有此 ID 的机器、或唯一使用此完整名称的机器的颜色。机器名称在各处都以该颜色显示；其他机器的颜色不变，多台机器可以使用同一种颜色。",
            ),
            C::MachineRemove if orchbee_machine_hub_client::joins_remote_sessions() => (
                "orchbee machine remove <id|label> [--stop-session [--confirm]] [--format text|json]",
                "Remove only the saved machine. Remote sessions and OpenSSH data remain owned by their existing users. With --stop-session, the machine's remote Session is stopped first, and a stop that fails keeps the saved machine.",
                "仅删除已保存的机器。远端会话和 OpenSSH 数据仍由原有用户管理。使用 --stop-session 时先停止该机器的远端会话，停止失败则保留已保存的机器。",
            ),
            // Where remote nodes run, a saved machine joins no Session of its own there to stop, and
            // this Session's terminals there end with it.
            C::MachineRemove => (
                "orchbee machine remove <id|label> --confirm [--format text|json]",
                "Remove the saved machine from this Session. The Session's terminals on it end first; where the machine can't be reached, they keep running there until they are reclaimed on it or it restarts. Workspaces stay. OpenSSH data remains owned by its existing users.",
                "从这个会话移除已保存的机器。会话在那台机器上的终端会先结束；机器连不上时，这些终端会继续在那里运行，直到在那台机器上被收回，或那台机器重启。工作区会保留。OpenSSH 数据仍由原有用户管理。",
            ),
            C::MachineEnable if orchbee_machine_hub_client::joins_remote_sessions() => (
                "orchbee machine enable <id|label> [--format text|json]",
                "Enable the saved machine. The command itself connects nothing; a running background machine hub that keeps machines connected then connects it, which may start its remote session.",
                "启用已保存的机器。本命令本身不连接机器；正在运行且保持机器连接的后台连接进程随后会连接它，这可能启动其远端会话。",
            ),
            // Where remote nodes run, a saved machine no longer joins that computer's own Session.
            C::MachineEnable => (
                "orchbee machine enable <id|label> [--format text|json]",
                "Enable the saved machine. The command itself connects nothing; a running background machine hub that keeps machines connected then connects it.",
                "启用已保存的机器。本命令本身不连接机器；正在运行且保持机器连接的后台连接进程随后会连接它。",
            ),
            C::MachineDisable if orchbee_machine_hub_client::joins_remote_sessions() => (
                "orchbee machine disable <id|label> [--format text|json]",
                "Disable the saved machine without stopping its remote session.",
                "停用已保存的机器，不停止远端会话。",
            ),
            C::MachineDisable => (
                "orchbee machine disable <id|label> [--format text|json]",
                "Disable the saved machine without stopping its terminals.",
                "停用已保存的机器，不停止它上面的终端。",
            ),
            C::MachineConnect if orchbee_local_runtime::is_release() => (
                "orchbee machine connect <id|label> [--remember] [--format text|json]",
                "Connect an enabled saved machine through the background machine hub, starting the hub when none runs. Returns once the machine is online or with the reason it is not. A remembered password is tried first, without asking. When sign-in needs an answer and an Orchbee TUI is running, it says so on standard error and waits up to 120 seconds for a person to log in there. Otherwise, when standard input and standard error are both consoles, an Orchbee Panel included, it shows each sign-in question OpenSSH asks, such as a password or whether to trust a new host, with OpenSSH's own words, and waits for an answer; an empty answer or Ctrl+C ends the attempt. Otherwise, as with standard input redirected from the null device, which an Agent that cannot answer uses, a sign-in that needs an answer ends the command. The connection stays after the command ends. With '--remember', a password or key passphrase typed there is remembered in the system credential store once the sign-in succeeds, and later connections use it without asking; a remembered answer OpenSSH refuses is deleted. Removing the machine forgets it.",
                "通过后台连接进程连接一台已启用的已保存机器，没有连接进程时会启动它。机器上线后返回，或返回未能上线的原因。记住的密码会先直接使用，不询问。登录需要回答而有 Orchbee TUI 在运行时，它会在标准错误写一行提示，并最多等待 120 秒，由用户在 TUI 中登录。否则，标准输入和标准错误都是控制台时（包括 Orchbee 面板），它会连同 OpenSSH 的原文显示 OpenSSH 提出的每个登录问题，例如密码或是否信任新主机，并等待回答；空回答或 Ctrl+C 结束本次尝试。再否则（例如标准输入重定向自空设备，无法回答的 Agent 应这样做），需要回答的登录会结束命令。命令结束后连接仍保持。使用 ‘--remember’ 时，登录成功后在那里输入的密码或密钥口令会记在系统的凭据存储里，之后的连接直接使用，不再询问；OpenSSH 拒绝的已记住回答会被删除。删除机器时会一并忘记。",
            ),
            // Every build but release runs remote nodes, so there connect also saves a disabled
            // machine enabled.
            C::MachineConnect => (
                "orchbee machine connect <id|label> [--remember] [--install] [--format text|json]",
                "Connect a saved machine through the background machine hub, starting the hub when none runs, and save it enabled first when it is disabled, as Disconnect in Settings and 'orchbee machine disconnect' leave it. Returns once the machine is online or with the reason it is not. A remembered password is tried first, without asking. When sign-in needs an answer and an Orchbee TUI is running, it says so on standard error and waits up to 120 seconds for a person to log in there. Otherwise, when standard input and standard error are both consoles, an Orchbee Panel included, it shows each sign-in question OpenSSH asks, such as a password or whether to trust a new host, with OpenSSH's own words, and waits for an answer; an empty answer or Ctrl+C ends the attempt. Otherwise, as with standard input redirected from the null device, which an Agent that cannot answer uses, a sign-in that needs an answer ends the command. The connection stays after the command ends. With '--remember', a password or key passphrase typed there is remembered in the system credential store once the sign-in succeeds, and later connections use it without asking; a remembered answer OpenSSH refuses is deleted. Removing the machine forgets it. Both computers must run this build's version of Orchbee. With --install, a machine without it, or with an older version, first gets this computer's, in this environment's own folder there, leaving any other Orchbee there alone; the command then waits up to 30 minutes, and a copy that stops moving for a minute fails. A machine with a newer version makes this computer the one to update.",
                "通过后台连接进程连接一台已保存的机器，没有连接进程时会启动它；机器已停用时（在设置中断开或运行 ‘orchbee machine disconnect’ 后即如此），先把它保存为已启用。机器上线后返回，或返回未能上线的原因。记住的密码会先直接使用，不询问。登录需要回答而有 Orchbee TUI 在运行时，它会在标准错误写一行提示，并最多等待 120 秒，由用户在 TUI 中登录。否则，标准输入和标准错误都是控制台时（包括 Orchbee 面板），它会连同 OpenSSH 的原文显示 OpenSSH 提出的每个登录问题，例如密码或是否信任新主机，并等待回答；空回答或 Ctrl+C 结束本次尝试。再否则（例如标准输入重定向自空设备，无法回答的 Agent 应这样做），需要回答的登录会结束命令。命令结束后连接仍保持。使用 ‘--remember’ 时，登录成功后在那里输入的密码或密钥口令会记在系统的凭据存储里，之后的连接直接使用，不再询问；OpenSSH 拒绝的已记住回答会被删除。删除机器时会一并忘记。两台电脑须运行本构建的同一版本 Orchbee。使用 --install 时，没有装或版本较旧的机器会先装上这台电脑上的版本，装在这个环境自己的文件夹里，不动那里的其他 Orchbee；命令此时最多等待 30 分钟，复制停滞一分钟即失败。机器上的版本较新时，需要先更新这台电脑。",
            ),
            C::MachineDisconnect if orchbee_machine_hub_client::nodes() => (
                "orchbee machine disconnect <id|label> [--format text|json]",
                "End the connection to a saved machine and save it disabled, as Disconnect in Settings does, so nothing connects it again until 'orchbee machine connect' or Connect in Settings › Machines. Its terminals keep running. Starts no machine hub.",
                "断开与一台已保存机器的连接，并像在设置中点“断开”一样把它保存为已停用；在运行 ‘orchbee machine connect’ 或在 设置 › 机器 中点“连接”之前，什么都不会再连接它。它上面的终端继续运行。不会启动连接进程。",
            ),
            C::MachineDisconnect => (
                "orchbee machine disconnect <id|label> [--format text|json]",
                "End the connection to a saved machine and stop retrying it. The remote Session keeps running. Starts no machine hub.",
                "断开与一台已保存机器的连接并停止重试。远端会话继续运行。不会启动连接进程。",
            ),
            _ => unreachable!("command help ownership"),
        };
        crate::cli_text::HelpDetails::new(
            usage,
            match self.locale {
                Locale::EnUs => english,
                Locale::ZhCn => chinese,
            },
        )
    }

    /// The heading row of `machine list`.
    /// The column of `machine list` that counts the Session's terminals on each machine, where
    /// remote nodes run.
    pub(crate) const fn cli_machine_list_terminals_header(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "TERMINALS",
            Locale::ZhCn => "终端",
        }
    }

    pub(crate) const fn cli_machine_list_headers(self) -> [&'static str; 7] {
        match self.locale {
            Locale::EnUs => [
                "ID",
                "NAME",
                "COLOR",
                "ADDRESS",
                "SESSION",
                "STATE",
                "FREE CPU · MEMORY · DISK",
            ],
            Locale::ZhCn => [
                "ID",
                "名称",
                "颜色",
                "地址",
                "会话",
                "状态",
                "空闲 CPU · 内存 · 磁盘",
            ],
        }
    }

    /// The name `machine list` gives the computer it runs on.
    pub(crate) const fn cli_machine_this_computer(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "This computer",
            Locale::ZhCn => "这台电脑",
        }
    }

    pub(crate) fn cli_machine_message(self, code: &str) -> &'static str {
        match (self.locale, code) {
            (Locale::EnUs, "empty") => "No saved remote machines.",
            (Locale::ZhCn, "empty") => "尚无已保存的远程机器。",
            (Locale::EnUs, "enabled") => "enabled",
            (Locale::ZhCn, "enabled") => "已启用",
            (Locale::EnUs, "disabled") => "disabled",
            (Locale::ZhCn, "disabled") => "已停用",
            (Locale::EnUs, "unsupported") => "unsupported",
            (Locale::ZhCn, "unsupported") => "不支持",
            (Locale::EnUs, "unsupported-machine") => {
                "This version does not support how this machine is connected."
            }
            (Locale::ZhCn, "unsupported-machine") => "此版本不支持这台机器的连接方式。",
            (Locale::EnUs, "saved") => "Saved machine catalog change:",
            (Locale::ZhCn, "saved") => "已保存机器目录变更：",
            (Locale::EnUs, "unchanged") => "Machine unchanged:",
            (Locale::ZhCn, "unchanged") => "机器未变化：",
            (Locale::EnUs, "already-committed") => {
                "The catalog change was committed before this interruption or failure."
            }
            (Locale::ZhCn, "already-committed") => "目录变更已在本次中断或失败前提交。",
            (Locale::EnUs, "remote-retained") => {
                "The remote session may be running; this command does not roll it back."
            }
            (Locale::ZhCn, "remote-retained") => "远端会话可能仍在运行；本命令不会回滚它。",
            (Locale::EnUs, "password-kept") => {
                "Couldn't delete the machine's saved password, if any."
            }
            (Locale::ZhCn, "password-kept") => "未能删除这台机器保存的密码（如果有）。",
            (Locale::EnUs, "configuration") => {
                "The Orchbee data folder is unavailable; check USERPROFILE or ORCHBEE_HOME."
            }
            (Locale::ZhCn, "configuration") => {
                "Orchbee 数据文件夹不可用；请检查 USERPROFILE 或 ORCHBEE_HOME。"
            }
            (Locale::EnUs, "invalid-catalog") => {
                "The machine catalog is invalid; existing data was preserved."
            }
            (Locale::ZhCn, "invalid-catalog") => "机器目录无效；已有数据保持不变。",
            (Locale::EnUs, "storage") => "The private machine catalog could not be read or saved.",
            (Locale::ZhCn, "storage") => "无法读取或保存私有机器目录。",
            (Locale::EnUs, "busy") => {
                "Another machine catalog writer is active. Retry after it finishes."
            }
            (Locale::ZhCn, "busy") => "另一个机器目录写入者正在运行，请在其结束后重试。",
            (Locale::EnUs, "not-found") => {
                "No saved machine has this ID or exact name. Run 'orchbee machine list'."
            }
            (Locale::ZhCn, "not-found") => {
                "没有已保存的机器使用此 ID 或完整名称，请运行 ‘orchbee machine list’。"
            }
            (Locale::EnUs, "ambiguous-machine") => {
                "Several saved machines share this name. Use the ID from 'orchbee machine list'."
            }
            (Locale::ZhCn, "ambiguous-machine") => {
                "多台已保存的机器使用此名称，请改用 ‘orchbee machine list’ 中的 ID。"
            }
            (Locale::EnUs, "reserved-name") => {
                "local always means this computer: no saved machine takes that name, and one that already has it is named by its ID."
            }
            (Locale::ZhCn, "reserved-name") => {
                "local 始终指这台电脑：已保存的机器不能用这个名称，已经叫这个名称的机器请用它的 ID 指明。"
            }
            (Locale::EnUs, "not-yet-available") => {
                "This machine command is not available yet. Nothing was read or changed."
            }
            (Locale::ZhCn, "not-yet-available") => "此机器命令暂不可用，未读取或更改任何内容。",
            (Locale::EnUs, "capacity") => {
                "The machine catalog has reached its capacity of 64 machines."
            }
            (Locale::ZhCn, "capacity") => "机器目录已达到 64 台机器的容量上限。",
            (Locale::EnUs, "revision-exhausted") => "The machine catalog revision cannot advance.",
            (Locale::ZhCn, "revision-exhausted") => "机器目录修订号无法继续增加。",
            (Locale::EnUs, "ssh-unavailable") if cfg!(windows) => {
                "Windows OpenSSH Client is unavailable in the system directory."
            }
            (Locale::ZhCn, "ssh-unavailable") if cfg!(windows) => {
                "系统目录中的 Windows OpenSSH 客户端不可用。"
            }
            (Locale::EnUs, "ssh-unavailable") => "OpenSSH Client is unavailable at /usr/bin/ssh.",
            (Locale::ZhCn, "ssh-unavailable") => "/usr/bin/ssh 处的 OpenSSH 客户端不可用。",
            (Locale::EnUs, "ssh-failed") => {
                "SSH could not connect to the machine, or the connection was lost. Check that ssh can sign in to it, then try again."
            }
            (Locale::ZhCn, "ssh-failed") => {
                "SSH 无法连接该机器，或连接已断开。请确认 ssh 能登录该机器，然后重试。"
            }
            (Locale::EnUs, "remote-protocol") => {
                "The remote Client returned an invalid or unsupported status document."
            }
            (Locale::ZhCn, "remote-protocol") => "远端客户端返回了无效或不支持的状态文档。",
            (Locale::EnUs, "remote-unsupported") => {
                "This version supports remote machines running Windows, macOS or Linux on x64 or ARM64 only."
            }
            (Locale::ZhCn, "remote-unsupported") => {
                "此版本只支持运行 Windows、macOS 或 Linux（x64 或 ARM64）的远程机器。"
            }
            (Locale::EnUs, "remote-not-installed") if orchbee_local_runtime::is_release() => {
                "The remote machine has no usable Orchbee installation."
            }
            (Locale::ZhCn, "remote-not-installed") if orchbee_local_runtime::is_release() => {
                "远程机器上没有可用的 Orchbee。"
            }
            // A development or test build runs only its own environment's Orchbee there.
            (Locale::EnUs, "remote-not-installed") => {
                "The remote machine has no Orchbee installation of this environment. Run the command again with --install to install this computer's there."
            }
            (Locale::ZhCn, "remote-not-installed") => {
                "远程机器上没有这个环境的 Orchbee。加上 --install 再运行一次，即可把这台电脑上的装过去。"
            }
            (Locale::EnUs, "remote-other-environment") => {
                "The remote Orchbee belongs to another environment. Use release on both machines, or builds from the same checkout path on both."
            }
            (Locale::ZhCn, "remote-other-environment") => {
                "远端 Orchbee 属于另一个环境。请两台机器都用正式版，或都用同一检出路径的构建。"
            }
            (Locale::EnUs, "remote-version") => "Remote Orchbee version:",
            (Locale::ZhCn, "remote-version") => "远端 Orchbee 版本：",
            (Locale::EnUs, "remote-not-ready")
                if orchbee_machine_hub_client::joins_remote_sessions() =>
            {
                "The remote session could not be confirmed ready through a new SSH connection."
            }
            (Locale::ZhCn, "remote-not-ready")
                if orchbee_machine_hub_client::joins_remote_sessions() =>
            {
                "无法通过新的 SSH 连接确认远端会话已就绪。"
            }
            // Where remote nodes run, the hub starts no Session there: the helper answered but
            // never sent what it is.
            (Locale::EnUs, "remote-not-ready") => {
                "Orchbee on the machine answered but did not get ready in time."
            }
            (Locale::ZhCn, "remote-not-ready") => "机器上的 Orchbee 有应答，但没有及时就绪。",
            (Locale::EnUs, "cancelled") => "Machine operation interrupted.",
            (Locale::ZhCn, "cancelled") => "机器操作已中断。",
            (Locale::EnUs, "attempt-ended") => {
                "The connection attempt was ended by a disconnect of this machine or by a change to its saved target or Session."
            }
            (Locale::ZhCn, "attempt-ended") => {
                "本次连接尝试已结束：这台机器被断开，或其已保存的目标或会话被更改。"
            }
            // Where remote nodes run, `machine connect` saves a disabled machine enabled, as
            // Connect in Settings does: both read it as disconnected.
            (Locale::EnUs, "disabled-machine") if orchbee_machine_hub_client::nodes() => {
                "This machine is disconnected. To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'."
            }
            (Locale::ZhCn, "disabled-machine") if orchbee_machine_hub_client::nodes() => {
                "这台机器已断开。要连接它，请在 设置 › 机器 中打开它并点“连接”，或运行 ‘orchbee machine connect’。"
            }
            (Locale::EnUs, "disabled-machine") => {
                "This machine is disabled. Run 'orchbee machine enable' first."
            }
            (Locale::ZhCn, "disabled-machine") => {
                "这台机器已停用，请先运行 ‘orchbee machine enable’。"
            }
            (Locale::EnUs, "hub-unavailable") => {
                "The background machine hub could not be reached or started. Try again."
            }
            (Locale::ZhCn, "hub-unavailable") => "无法连接或启动后台连接进程，请重试。",
            (Locale::EnUs, "hub-elevated") => {
                "The background machine hub runs as administrator and refused this command. Close the Orchbee running as administrator, or run this command in an administrator terminal."
            }
            (Locale::ZhCn, "hub-elevated") => {
                "后台连接进程以管理员身份运行，拒绝了此命令。请关闭以管理员身份运行的 Orchbee，或在管理员终端中运行此命令。"
            }
            (Locale::EnUs, "host-unreachable") => {
                "The machine could not be reached: its name did not resolve, it refused, or it did not answer in time."
            }
            (Locale::ZhCn, "host-unreachable") => {
                "无法连接这台机器：名称无法解析、连接被拒绝或未及时响应。"
            }
            (Locale::EnUs, "auth-required") => {
                "Signing in to this machine needs an answer, such as a password, and none was given. Log in to it in Orchbee, or run 'orchbee machine connect' in a terminal to answer."
            }
            (Locale::ZhCn, "auth-required") => {
                "登录这台机器需要回答问题，例如密码，但没有得到回答。请在 Orchbee 中登录这台机器，或在终端中运行 ‘orchbee machine connect’ 来回答。"
            }
            (Locale::EnUs, "auth-failed") => {
                "The machine refused the sign-in: the SSH key, or the answers given."
            }
            (Locale::ZhCn, "auth-failed") => "这台机器拒绝了登录：SSH 密钥或所给的回答有误。",
            (Locale::EnUs, "host-untrusted") => {
                "The machine's host key is not trusted yet. Run 'orchbee machine connect' in a terminal to check and trust it."
            }
            (Locale::ZhCn, "host-untrusted") => {
                "这台机器的主机密钥尚未被信任。请在终端中运行 ‘orchbee machine connect’ 核对并信任。"
            }
            (Locale::EnUs, "host-key-changed") => {
                "The machine's host key differs from the trusted one. Check the machine before you trust the new key."
            }
            (Locale::ZhCn, "host-key-changed") => {
                "这台机器的主机密钥与已信任的不同。请先核实这台机器，再信任新密钥。"
            }
            (Locale::EnUs, "version-incompatible") => {
                "This Orchbee and the other side cannot work together; update the older one."
            }
            (Locale::ZhCn, "version-incompatible") => {
                "本机 Orchbee 与另一端无法协同工作，请更新较旧的一方。"
            }
            (Locale::EnUs, "remote-install-failed") => "Installing Orchbee on the machine failed.",
            (Locale::ZhCn, "remote-install-failed") => "在这台机器上安装 Orchbee 失败。",
            (Locale::EnUs, "session-stop-failed") => {
                "The remote Session did not stop, so the machine was kept."
            }
            (Locale::ZhCn, "session-stop-failed") => "远端会话没有停止，所以保留了这台机器。",
            (Locale::EnUs, "release-failed") => {
                "Couldn't end this Session's terminals on the machine, so the machine was kept."
            }
            (Locale::ZhCn, "release-failed") => {
                "没能结束这个会话在那台机器上的终端，所以保留了这台机器。"
            }
            (Locale::EnUs, "connected") => "Machine online:",
            (Locale::ZhCn, "connected") => "机器已上线：",
            (Locale::EnUs, "disconnected") => "Machine disconnected:",
            (Locale::ZhCn, "disconnected") => "机器已断开：",
            (Locale::EnUs, "timeout") => "The machine operation deadline expired.",
            (Locale::ZhCn, "timeout") => "机器操作已超时。",
            (Locale::EnUs, "physical-unknown") => {
                "SSH process cleanup could not be confirmed. Remote state may have changed."
            }
            (Locale::ZhCn, "physical-unknown") => {
                "无法确认 SSH 进程清理完成，远端状态可能已经变化。"
            }
            (Locale::EnUs, _) => "Machine operation failed before completion.",
            (Locale::ZhCn, _) => "机器操作未能完成。",
        }
    }

    /// The warning after a removal that could not end the Session's terminals on the machine named
    /// `label`, already escaped: they keep running there.
    pub(crate) fn cli_machine_unreleased(self, label: &str) -> String {
        match self.locale {
            Locale::EnUs => format!(
                "{label} can't be reached now. This Session's terminals there keep running until they're reclaimed on {label} or {label} restarts."
            ),
            Locale::ZhCn => format!(
                "{label} 现在连不上，这个会话在那里的终端会继续运行，直到在 {label} 上被收回，或 {label} 重启。"
            ),
        }
    }

    /// The line after a failure's own: which side runs the older Orchbee, by the Machine's state
    /// `code`, or why installing it failed, by the install failure `code`. None where the failure
    /// says enough, and for the older side in a release build, which compares no versions.
    pub(crate) fn cli_machine_detail(self, code: &str) -> Option<&'static str> {
        let release = orchbee_local_runtime::is_release();
        Some(match (self.locale, code) {
            (Locale::EnUs, "needs-update") if !release => {
                "The machine runs an older Orchbee. Run the command again with --install to update it."
            }
            (Locale::ZhCn, "needs-update") if !release => {
                "那台机器上的 Orchbee 较旧。加上 --install 再运行一次即可更新它。"
            }
            (Locale::EnUs, "local-needs-update") if !release => {
                "This computer runs an older Orchbee than the machine. Update this computer, then connect again."
            }
            (Locale::ZhCn, "local-needs-update") if !release => {
                "这台电脑上的 Orchbee 比那台机器上的旧。请先更新这台电脑，再重新连接。"
            }
            (Locale::EnUs, "local-needs-update") => {
                "This computer runs an older Orchbee than the machine. Run `orchbee update` here first, then try again."
            }
            (Locale::ZhCn, "local-needs-update") => {
                "这台电脑上的 Orchbee 比那台机器上的旧。请先在这台电脑上运行 `orchbee update`，再重试。"
            }
            (Locale::EnUs, "verification-failed") => {
                "The files that arrived did not match the release's signed list."
            }
            (Locale::ZhCn, "verification-failed") => "收到的文件与发布版的签名清单不符。",
            (Locale::EnUs, "platform-mismatch") => {
                "This computer has no release for the machine's system."
            }
            (Locale::ZhCn, "platform-mismatch") => "这台电脑没有适合那台机器系统的发布版。",
            (Locale::EnUs, "foreign-architecture") => {
                "The machine already holds Orchbee for another processor type."
            }
            (Locale::ZhCn, "foreign-architecture") => {
                "那台机器上已有适用于另一种处理器的 Orchbee。"
            }
            (Locale::EnUs, "store-unwritable") => {
                "Orchbee's folder on the machine cannot be written."
            }
            (Locale::ZhCn, "store-unwritable") => "无法写入那台机器上 Orchbee 的文件夹。",
            (Locale::EnUs, "disk-full") => "The machine's disk is full.",
            (Locale::ZhCn, "disk-full") => "那台机器的磁盘已满。",
            (Locale::EnUs, "in-use") => {
                "Another build of this version is running on the machine. Quit it there, then try again."
            }
            (Locale::ZhCn, "in-use") => {
                "那台机器上正在运行这个版本的另一个构建。请先在那里退出它，再重试。"
            }
            (Locale::EnUs, "unknown") => {
                "The release may or may not be in place on the machine. Connect again to find out."
            }
            (Locale::ZhCn, "unknown") => "不确定那台机器上是否已装好。请再连接一次查看。",
            (Locale::EnUs, "no-release") => {
                "This computer has no release of this version for the machine's system."
            }
            (Locale::ZhCn, "no-release") => "这台电脑没有适合那台机器系统的这个版本的发布版。",
            (Locale::EnUs, "offline") => "The download failed.",
            (Locale::ZhCn, "offline") => "下载失败。",
            _ => return None,
        })
    }

    /// Why each way of a failed install did not install, as `(method, failure)` names in the
    /// order tried, and then how to install Orchbee there by hand.
    pub(crate) fn cli_machine_install_details(self, tried: &[(&str, &str)]) -> Vec<String> {
        let mut lines: Vec<String> = tried
            .iter()
            .filter_map(|(method, failure)| self.cli_machine_install_way(method, failure))
            .collect();
        if tried.is_empty() {
            return lines;
        }
        let version = env!("CARGO_PKG_VERSION");
        if orchbee_local_runtime::is_release() {
            lines.extend(match self.locale {
                Locale::EnUs => [
                    format!("Install Orchbee {version} on the machine yourself:"),
                    format!("  macOS or Linux: curl -fsSL https://orchbee.com/install.sh | sh -s -- --version {version}"),
                    format!("  Windows, in PowerShell: & ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) -Version {version}"),
                ],
                Locale::ZhCn => [
                    format!("请自己在那台机器上安装 Orchbee {version}："),
                    format!("  macOS 或 Linux：curl -fsSL https://orchbee.com/install.sh | sh -s -- --version {version}"),
                    format!("  Windows（在 PowerShell 里）：& ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) -Version {version}"),
                ],
            });
        } else {
            lines.push(match self.locale {
                Locale::EnUs => {
                    "Install this build of Orchbee on the machine yourself, then connect again."
                        .to_owned()
                }
                Locale::ZhCn => {
                    "请自己把这个构建的 Orchbee 装到那台机器上，再重新连接。".to_owned()
                }
            });
        }
        lines
    }

    /// Why the way `method` of an install did not install, for `failure`.
    fn cli_machine_install_way(self, method: &str, failure: &str) -> Option<String> {
        let text = match (self.locale, method, failure) {
            (Locale::EnUs, "remote", "offline") => {
                "The machine could not download Orchbee: no connection, or the download failed."
            }
            (Locale::ZhCn, "remote", "offline") => {
                "那台机器下载不了 Orchbee：上不了网，或者下载失败。"
            }
            (Locale::EnUs, "download", "offline") => {
                "This computer could not download Orchbee for the machine either."
            }
            (Locale::ZhCn, "download", "offline") => "这台电脑也没能下载那台机器要用的 Orchbee。",
            (Locale::EnUs, "remote" | "download", "no-release") => {
                "This version of Orchbee is not published for the machine's system."
            }
            (Locale::ZhCn, "remote" | "download", "no-release") => {
                "这个版本的 Orchbee 没有发布适用于那台机器系统的版本。"
            }
            (Locale::EnUs, "download", "verification-failed") => {
                "The Orchbee this computer downloaded did not match its signature."
            }
            (Locale::ZhCn, "download", "verification-failed") => {
                "这台电脑下载的 Orchbee 与签名不符。"
            }
            (Locale::EnUs, "remote", "unknown") => {
                "Orchbee may not have finished installing on the machine. Connect again to find out."
            }
            (Locale::ZhCn, "remote", "unknown") => {
                "那台机器上的 Orchbee 可能没有装完。请再连接一次查看。"
            }
            (Locale::EnUs, "remote", _) => "The machine could not install Orchbee itself.",
            (Locale::ZhCn, "remote", _) => "那台机器自己没能装上 Orchbee。",
            _ => return self.cli_machine_detail(failure).map(str::to_owned),
        };
        Some(text.to_owned())
    }

    /// The machine hub state printer's failure line.
    pub(crate) fn cli_machine_hub_failure(
        self,
        failure: &orchbee_machine_hub_client::AttachFailure,
    ) -> String {
        use orchbee_machine_hub_client::AttachFailure as F;
        use orchbee_machine_hub_client::Incompatible as I;
        match (self.locale, failure) {
            (Locale::EnUs, F::Incompatible(I::Environment { environment })) => format!(
                "The machine hub of this data folder belongs to another Orchbee build ({environment})."
            ),
            (Locale::ZhCn, F::Incompatible(I::Environment { environment })) => {
                format!("此数据文件夹的连接进程属于另一个 Orchbee 构建（{environment}）。")
            }
            (Locale::EnUs, F::Incompatible(I::Held { version })) => format!(
                "The machine hub of version {version} may still be in use by an Orchbee window or a Session, so it was not replaced. Close them and try again."
            ),
            (Locale::ZhCn, F::Incompatible(I::Held { version })) => format!(
                "版本 {version} 的连接进程可能仍被 Orchbee 窗口或会话使用，因此未被替换。请关闭它们后重试。"
            ),
            (locale, failure) => self
                .cli_machine_hub_fixed_failure(locale, failure)
                .to_owned(),
        }
    }

    fn cli_machine_hub_fixed_failure(
        self,
        locale: Locale,
        failure: &orchbee_machine_hub_client::AttachFailure,
    ) -> &'static str {
        use orchbee_machine_hub_client::AttachFailure as F;
        match (locale, failure) {
            (Locale::EnUs, F::DataRoot) if cfg!(windows) => {
                "The Orchbee data folder is unavailable; check USERPROFILE or ORCHBEE_HOME."
            }
            (Locale::ZhCn, F::DataRoot) if cfg!(windows) => {
                "Orchbee 数据文件夹不可用；请检查 USERPROFILE 或 ORCHBEE_HOME。"
            }
            (Locale::EnUs, F::DataRoot) => {
                "The Orchbee data folder is unavailable; check HOME or ORCHBEE_HOME."
            }
            (Locale::ZhCn, F::DataRoot) => {
                "Orchbee 数据文件夹不可用；请检查 HOME 或 ORCHBEE_HOME。"
            }
            (Locale::EnUs, F::Unavailable) => "The machine hub could not be reached or started.",
            (Locale::ZhCn, F::Unavailable) => "无法连接或启动连接进程。",
            (Locale::EnUs, F::Denied) => {
                "Access to the machine hub was denied; it may belong to another user or an elevated process."
            }
            (Locale::ZhCn, F::Denied) => {
                "访问连接进程被拒绝；它可能属于其他用户或以管理员身份运行的进程。"
            }
            (Locale::EnUs, F::Elevated) => {
                "The machine hub runs as administrator and refused this process. Close the Orchbee running as administrator, or run this command in an administrator terminal."
            }
            (Locale::ZhCn, F::Elevated) => {
                "连接进程以管理员身份运行，拒绝了此进程。请关闭以管理员身份运行的 Orchbee，或在管理员终端中运行此命令。"
            }
            (Locale::EnUs, F::Closing) => "The machine hub is closing. Try again.",
            (Locale::ZhCn, F::Closing) => "连接进程正在关闭，请重试。",
            (Locale::EnUs, F::Lost) => "The connection to the machine hub was lost.",
            (Locale::ZhCn, F::Lost) => "与连接进程的连接已断开。",
            (Locale::EnUs, F::Incompatible(_)) => {
                "The running machine hub does not understand this version of Orchbee."
            }
            (Locale::ZhCn, F::Incompatible(_)) => "正在运行的连接进程无法识别此版本的 Orchbee。",
            (Locale::EnUs, F::Timeout) => "The machine hub did not answer in time.",
            (Locale::ZhCn, F::Timeout) => "连接进程未及时响应。",
        }
    }

    pub(crate) fn cli_machine_hub_held(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "held",
            Locale::ZhCn => "保持中",
        }
    }

    pub(crate) fn cli_machine_hub_expiring(self, seconds: u64) -> String {
        match self.locale {
            Locale::EnUs => format!("expiring, closes in {seconds} s"),
            Locale::ZhCn => format!("将在 {seconds} 秒后关闭"),
        }
    }

    /// An `expiring` hub past its `expiresAt`, which closes once no routed command runs.
    pub(crate) fn cli_machine_hub_overdue(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "expired, closes once no remote command runs",
            Locale::ZhCn => "已到期，远端命令全部结束后关闭",
        }
    }

    pub(crate) fn cli_machine_hub_closing(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "closing",
            Locale::ZhCn => "正在关闭",
        }
    }

    /// The printer's heading lines: the hub's state, its process id, and the catalog revision.
    pub(crate) fn cli_machine_hub_summary(self, state: &str, pid: u32, revision: u64) -> String {
        match self.locale {
            Locale::EnUs => format!(
                "Machine hub: {state}
Process ID: {pid}
Catalog revision: {revision}
"
            ),
            Locale::ZhCn => format!(
                "连接进程：{state}
进程 ID：{pid}
机器目录修订号：{revision}
"
            ),
        }
    }

    /// A Machine's state as the hub reports it; `None` when none arrived.
    pub(crate) fn cli_machine_hub_machine_state(
        self,
        state: Option<&orchbee_machine_protocol::hub::MachineState>,
    ) -> &'static str {
        use orchbee_machine_protocol::hub::{MachineState as S, MachineStateName as N};
        let name = match state {
            Some(S::Disabled) => return self.cli_machine_message("disabled"),
            Some(S::Unsupported { .. }) => return self.cli_machine_message("unsupported"),
            Some(state) => state.name(),
            None => N::Unknown,
        };
        match (self.locale, name) {
            (Locale::EnUs, N::Connecting) => "connecting",
            (Locale::ZhCn, N::Connecting) => "连接中",
            (Locale::EnUs, N::Online) => "online",
            (Locale::ZhCn, N::Online) => "在线",
            (Locale::EnUs, N::Reconnecting) => "reconnecting",
            (Locale::ZhCn, N::Reconnecting) => "重连中",
            (Locale::EnUs, N::Offline) => "offline",
            (Locale::ZhCn, N::Offline) => "离线",
            (Locale::EnUs, N::Unresponsive) => "unresponsive",
            (Locale::ZhCn, N::Unresponsive) => "无响应",
            (Locale::EnUs, N::NeedsLogin) => "needs login",
            (Locale::ZhCn, N::NeedsLogin) => "需要登录",
            (Locale::EnUs, N::LoginFailed) => "login failed",
            (Locale::ZhCn, N::LoginFailed) => "登录失败",
            (Locale::EnUs, N::Untrusted) => "untrusted",
            (Locale::ZhCn, N::Untrusted) => "未信任",
            (Locale::EnUs, N::KeyChanged) => "key changed",
            (Locale::ZhCn, N::KeyChanged) => "密钥已变",
            (Locale::EnUs, N::NotInstalled) => "not installed",
            (Locale::ZhCn, N::NotInstalled) => "未安装",
            (Locale::EnUs, N::NeedsUpdate) => "needs update",
            (Locale::ZhCn, N::NeedsUpdate) => "需更新",
            (Locale::EnUs, N::LocalNeedsUpdate) => "this computer needs update",
            (Locale::ZhCn, N::LocalNeedsUpdate) => "本机需更新",
            (Locale::EnUs, N::Incompatible) => "incompatible",
            (Locale::ZhCn, N::Incompatible) => "不兼容",
            (Locale::EnUs, _) => "unknown",
            (Locale::ZhCn, _) => "未知",
        }
    }
}
