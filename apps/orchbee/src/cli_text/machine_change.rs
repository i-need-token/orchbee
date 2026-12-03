//! What `set-machine` says: where a Workspace, a Tab or a terminal now runs, what a dry run of a
//! Workspace move would do, and why a change stopped. Every line names the Workspace and machines
//! as the person knows them.
use super::{Locale, Stops, escape::unquoted};
use crate::invocation::CommandPath;

/// A machine as `workspace set-machine` names it: this computer, or a saved machine's name.
#[derive(Clone, Copy)]
pub(crate) enum Place<'a> {
    Here,
    Saved(&'a str),
}

/// One line of `workspace set-machine`; `workspace` is the Workspace's name or the operand typed.
pub(crate) enum ChangeLine<'a> {
    /// The change finished: the Workspace runs on `to`, in `folder`, under the new identity `id`.
    Done {
        workspace: &'a str,
        to: Place<'a>,
        folder: &'a str,
        id: &'a str,
    },
    /// The first line of a dry run, above the terminals closing the Workspace would end.
    Preview {
        workspace: &'a str,
        from: Place<'a>,
        to: Place<'a>,
    },
    /// The Workspace already runs on the machine named.
    Same {
        workspace: &'a str,
        place: Place<'a>,
    },
    /// A saved machine the change needs is not connected.
    NotConnected { machine: &'a str },
    /// A Workspace in a linked worktree stays with its repository.
    Worktree,
    /// The Workspace's Project has an identity only its own Session knows.
    ProjectNotShareable { workspace: &'a str },
    /// The machine the Workspace goes to cannot take its Project's identity.
    TooOld {
        workspace: &'a str,
        place: Place<'a>,
    },
    /// Reading the Workspace where it runs failed; nothing changed.
    SourceFailed { workspace: &'a str },
    /// Sharing the Workspace's Project failed; nothing changed.
    ProjectFailed { workspace: &'a str },
    /// Creating the Workspace on the other machine failed; it still runs where it was.
    CreateFailed { workspace: &'a str },
    /// The new Workspace runs, and the old one could not be closed.
    CloseFailed { workspace: &'a str, id: &'a str },
    /// Without `--confirm` nothing moves; says what the move would stop.
    Unconfirmed {
        workspace: &'a str,
        to: Place<'a>,
        stops: Stops<'a>,
    },
}

impl super::CliText {
    /// The help of `path`, one of the four `set-machine` commands. Where remote nodes run, a
    /// Workspace changes machine within this Session; elsewhere it moves to another computer's.
    pub(crate) fn cli_set_machine_help(self, path: CommandPath) -> super::HelpDetails {
        match path {
            CommandPath::TabSetMachine => return self.tab_machine_help(),
            CommandPath::PanelSetMachine => return self.panel_machine_help(),
            CommandPath::TerminalSetMachine => return self.terminal_machine_help(),
            _ if orchbee_machine_hub_client::nodes() => return self.workspace_machine_help(),
            _ => {}
        }
        super::HelpDetails::new(
            "orchbee workspace set-machine <target> --to <machine> [--confirm | --dry-run] [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Move a workspace to another machine: it is created there with the same name and Project, then closed where it ran, which ends its terminals and the processes and Agents running in them. Files are not moved: the new workspace starts in the same folder relative to home when that folder exists there, otherwise in home, with one tab and one shell. --to names where it goes; the global --machine option, which never routes this command, names the machine that holds the workspace, this computer when omitted, and --session still names the Session on this computer. Both must be connected or waiting for a login; for a login the move waits until someone logs in where Orchbee asks, and it connects no machine itself. A workspace in a linked worktree stays with its repository. --dry-run lists the terminals the move would end and which of them may be running a program, and changes nothing. Without --confirm or --dry-run the command says what the move would stop and refuses. The old workspace closes only once the new one runs, and a step that fails says what changed. '--format json' emits orchbee.workspace.set-machine."
                }
                Locale::ZhCn => {
                    "把工作区移到另一台机器：先在那台机器上以相同的名称和项目新建，再在原来的机器上关闭，这会结束其中的终端及其中运行的进程和智能体。文件不会被移动：那台机器上存在相对主目录的同一文件夹时，新工作区从该文件夹开始，否则从主目录开始，带一个标签页和一个 shell。--to 指定要移到的机器；全局选项 --machine 不会转发这条命令，而是指定工作区当前所在的机器，省略时为这台电脑；--session 仍指定这台电脑上的 Session。两台机器都须已连接或正在等待登录；需要登录时，移动会等到有人在 Orchbee 提示的地方登录后再继续，它本身不连接任何机器。链接工作树中的工作区跟着它的仓库，不能换机器。--dry-run 列出这次移动将结束的终端及其中哪些可能正在运行程序，不做任何更改。既没有 --confirm 也没有 --dry-run 时，命令会说明这次移动将停止什么，然后拒绝执行。只有新工作区运行后才会关闭原来的工作区；某一步失败时会说明已改变了什么。'--format json' 输出 orchbee.workspace.set-machine。"
                }
            },
        )
    }

    fn workspace_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee workspace set-machine <target> --to <machine> [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Choose the machine a workspace opens new terminals on. --to names a saved machine by its ID or exact name, or local for this computer. Terminals already running keep running where they are, and tabs and terminals that chose a machine of their own keep it. The workspace's folder becomes the same folder relative to home on that machine when it exists there, otherwise home; files are not moved. A disconnected machine may be chosen; new terminals there are refused until it is connected. A workspace in a linked worktree stays with its repository. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "选择工作区的新终端开在哪台机器上。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。已经在运行的终端留在原处继续运行，自己选了机器的标签页和终端保持不变。工作区的文件夹换成那台机器上相对主目录的同一文件夹（存在时），否则为主目录；文件不会被移动。可以选择已断开的机器；在它重新连接之前，在那里新建终端会被拒绝。链接工作树中的工作区跟着它的仓库，不能换机器。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn tab_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee tab set-machine <target> --to <machine> [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Choose the machine a tab opens new terminals on. --to names a saved machine by its ID or exact name, or local for this computer; naming its workspace's machine makes the tab follow its workspace again. Terminals already running keep running where they are. A disconnected machine may be chosen; new terminals there are refused until it is connected. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "选择标签页的新终端开在哪台机器上。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑；指定工作区所在的机器时，标签页重新跟随工作区。已经在运行的终端留在原处继续运行。可以选择已断开的机器；在它重新连接之前，在那里新建终端会被拒绝。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn panel_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee panel set-machine <panel> --to <machine> --confirm [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Start a panel's main terminal again on another machine. --to names a saved machine by its ID or exact name, or local for this computer. The new terminal starts in the same folder relative to home when it exists there, otherwise in home, and runs that machine's default shell; the old terminal and the processes and Agents running in it end, and files are not moved. The panel's other terminals keep running, and terminals created in the panel later follow its main terminal. A disconnected machine must be connected first. --confirm is required because the restart ends what the terminal runs. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "在另一台机器上重开面板的主终端。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。新终端从那台机器上相对主目录的同一文件夹开始（存在时），否则从主目录开始，运行那台机器的默认 shell；原来的终端及其中运行的进程和智能体会结束，文件不会被移动。面板里的其他终端继续运行，之后在面板里新建的终端跟随主终端。已断开的机器要先连接。重开会结束终端里运行的内容，所以必须加 --confirm。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn terminal_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee terminal set-machine <terminal> --to <machine> --confirm [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Start a terminal again on another machine. --to names a saved machine by its ID or exact name, or local for this computer. The new terminal takes the old one's place in its panel, starts in the same folder relative to home when it exists there, otherwise in home, and runs that machine's default shell; the old terminal and the processes and Agents running in it end, and files are not moved. A disconnected machine must be connected first. --confirm is required because the restart ends what the terminal runs. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "在另一台机器上重开一个终端。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。新终端在面板里接替原来的终端，从那台机器上相对主目录的同一文件夹开始（存在时），否则从主目录开始，运行那台机器的默认 shell；原来的终端及其中运行的进程和智能体会结束，文件不会被移动。已断开的机器要先连接。重开会结束终端里运行的内容，所以必须加 --confirm。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    /// The first line of a change of machine that changed it: where the terminals of `resource`,
    /// a `workspace`, `tab`, `panel` or `terminal`, run now.
    pub(crate) fn cli_set_machine_summary(self, resource: &str, to: Place<'_>) -> String {
        let text = match (self.locale, resource) {
            (Locale::EnUs, resource @ ("workspace" | "tab")) => {
                format!("New terminals in the {resource} now open on {}.\n", en(to))
            }
            (Locale::ZhCn, "workspace") => format!("工作区的新终端现在开在{}。\n", zh(to)),
            (Locale::ZhCn, "tab") => format!("标签页的新终端现在开在{}。\n", zh(to)),
            (Locale::EnUs, "panel") => {
                format!("Restarted the panel's main terminal on {}.\n", en(to))
            }
            (Locale::ZhCn, "panel") => format!("已在{}上重开面板的主终端。\n", zh(to)),
            (Locale::EnUs, _) => format!("Restarted the terminal on {}.\n", en(to)),
            (Locale::ZhCn, _) => format!("已在{}上重开这个终端。\n", zh(to)),
        };
        match self.locale {
            Locale::EnUs => text,
            Locale::ZhCn => tidy(&text),
        }
    }

    pub(crate) fn cli_set_machine(self, line: &ChangeLine<'_>) -> String {
        let text = match (self.locale, line) {
            (
                Locale::EnUs,
                ChangeLine::Done {
                    workspace,
                    to,
                    folder,
                    id,
                },
            ) => format!(
                "{} now runs on {}, in {folder}.\nNew workspace: {id}\n",
                unquoted(workspace),
                en(*to)
            ),
            (
                Locale::ZhCn,
                ChangeLine::Done {
                    workspace,
                    to,
                    folder,
                    id,
                },
            ) => format!(
                "{} 现在运行在{}，位于 {folder}。\n新工作区：{id}\n",
                unquoted(workspace),
                zh(*to)
            ),
            (
                Locale::EnUs,
                ChangeLine::Preview {
                    workspace,
                    from,
                    to,
                },
            ) => format!(
                "Dry run: with --confirm, {} moves from {} to {}, ending these terminals and the processes and Agents running in them. Files are not moved.\n",
                unquoted(workspace),
                en(*from),
                en(*to)
            ),
            (
                Locale::ZhCn,
                ChangeLine::Preview {
                    workspace,
                    from,
                    to,
                },
            ) => format!(
                "试运行：加上 --confirm 后，{} 会从{}移到{}，并结束以下终端及其中运行的进程和智能体。文件不会被移动。\n",
                unquoted(workspace),
                zh(*from),
                zh(*to)
            ),
            (Locale::EnUs, ChangeLine::Same { workspace, place }) => {
                format!("{} already runs on {}.\n", unquoted(workspace), en(*place))
            }
            (Locale::ZhCn, ChangeLine::Same { workspace, place }) => {
                format!("{} 已经运行在{}。\n", unquoted(workspace), zh(*place))
            }
            (Locale::EnUs, ChangeLine::NotConnected { machine }) => {
                format!("{} is not connected.\n", unquoted(machine))
            }
            (Locale::ZhCn, ChangeLine::NotConnected { machine }) => {
                format!("{} 没有连接。\n", unquoted(machine))
            }
            (Locale::EnUs, ChangeLine::Worktree) => {
                "A worktree stays with its repository.\n".to_owned()
            }
            (Locale::ZhCn, ChangeLine::Worktree) => "工作树跟着它的仓库，不能换机器。\n".to_owned(),
            (Locale::EnUs, ChangeLine::ProjectNotShareable { workspace }) => format!(
                "The Project of {} was made by an older Orchbee and can't be shared with another computer yet.\n",
                unquoted(workspace)
            ),
            (Locale::ZhCn, ChangeLine::ProjectNotShareable { workspace }) => format!(
                "{} 所在的项目是旧版 Orchbee 建的，暂时不能与另一台电脑共用。\n",
                unquoted(workspace)
            ),
            (Locale::EnUs, ChangeLine::TooOld { workspace, place }) => match place {
                Place::Here => format!(
                    "The Orchbee Session on this computer is too old to share the Project of {}. Restart it, then try again.\n",
                    unquoted(workspace)
                ),
                Place::Saved(label) => format!(
                    "Orchbee on {} is too old to share the Project of {}. Update it there, then try again.\n",
                    unquoted(label),
                    unquoted(workspace)
                ),
            },
            (Locale::ZhCn, ChangeLine::TooOld { workspace, place }) => match place {
                Place::Here => format!(
                    "这台电脑上的 Orchbee 会话版本太旧，无法共用 {} 所在的项目。请重启后再试。\n",
                    unquoted(workspace)
                ),
                Place::Saved(label) => format!(
                    "{} 上的 Orchbee 版本太旧，无法共用 {} 所在的项目。请在那边更新后再试。\n",
                    unquoted(label),
                    unquoted(workspace)
                ),
            },
            (Locale::EnUs, ChangeLine::SourceFailed { workspace }) => {
                format!("Could not read the workspace {}.\n", unquoted(workspace))
            }
            (Locale::ZhCn, ChangeLine::SourceFailed { workspace }) => {
                format!("无法读取工作区 {}。\n", unquoted(workspace))
            }
            (Locale::EnUs, ChangeLine::ProjectFailed { workspace }) => format!(
                "Could not share the Project of {}; nothing changed.\n",
                unquoted(workspace)
            ),
            (Locale::ZhCn, ChangeLine::ProjectFailed { workspace }) => format!(
                "无法共用 {} 所在的项目，没有做任何更改。\n",
                unquoted(workspace)
            ),
            (Locale::EnUs, ChangeLine::CreateFailed { workspace }) => format!(
                "{} still runs where it was; it was not moved.\n",
                unquoted(workspace)
            ),
            (Locale::ZhCn, ChangeLine::CreateFailed { workspace }) => {
                format!("{} 仍在原来的机器上运行，没有移动。\n", unquoted(workspace))
            }
            (Locale::EnUs, ChangeLine::CloseFailed { workspace, id }) => format!(
                "{} now also runs as workspace {id}, but the old one could not be closed.\n",
                unquoted(workspace)
            ),
            (Locale::ZhCn, ChangeLine::CloseFailed { workspace, id }) => format!(
                "{} 已新建为工作区 {id}，但原来的工作区没能关闭。\n",
                unquoted(workspace)
            ),
            (
                Locale::EnUs,
                ChangeLine::Unconfirmed {
                    workspace,
                    to,
                    stops,
                },
            ) => {
                let moving = format!("Moving {} to {}", unquoted(workspace), en(*to));
                let facts = match stops {
                    Stops::Busy(names) => format!(
                        "{moving} closes {} {}: {}.",
                        names.len(),
                        if names.len() == 1 {
                            "terminal"
                        } else {
                            "terminals"
                        },
                        self.stop_names(names)
                    ),
                    Stops::Idle => {
                        format!("{moving} closes its terminals; none of them is running a program.")
                    }
                    Stops::Unread => format!(
                        "{moving} closes its terminals; Orchbee couldn't check whether programs are running in them."
                    ),
                };
                format!("{facts}\nFiles are not moved. Add --confirm to move it.\n")
            }
            (
                Locale::ZhCn,
                ChangeLine::Unconfirmed {
                    workspace,
                    to,
                    stops,
                },
            ) => {
                let moving = format!("将 {} 移到{}", unquoted(workspace), zh(*to));
                let facts = match stops {
                    Stops::Busy(names) => format!(
                        "{moving}会关闭 {} 个终端：{}。",
                        names.len(),
                        self.stop_names(names)
                    ),
                    Stops::Idle => format!("{moving}会关闭其中的终端；它们都没有在运行程序。"),
                    Stops::Unread => {
                        format!("{moving}会关闭其中的终端；Orchbee 无法确认其中是否有程序在运行。")
                    }
                };
                format!("{facts}\n文件不会被移动。加上 --confirm 才会移动。\n")
            }
        };
        match self.locale {
            Locale::EnUs => text,
            Locale::ZhCn => tidy(&text),
        }
    }
}

fn en(place: Place<'_>) -> String {
    match place {
        Place::Here => "this computer".to_owned(),
        Place::Saved(label) => unquoted(label),
    }
}

/// A saved machine's name keeps a space on each side, which `tidy` drops before punctuation.
fn zh(place: Place<'_>) -> String {
    match place {
        Place::Here => "这台电脑".to_owned(),
        Place::Saved(label) => format!(" {} ", unquoted(label)),
    }
}

/// Drops the space a saved machine's name brings before Chinese punctuation.
fn tidy(text: &str) -> String {
    text.replace(" 。", "。").replace(" ，", "，")
}
