//! Declared option conflicts shared by admission and every completion adapter.
use super::{CommandPath, CommandSpec};

struct Conflict {
    commands: &'static [CommandPath],
    flags: &'static [&'static str],
    incompatible: &'static [&'static str],
}

const CONFLICTS: &[Conflict] = &[
    Conflict {
        commands: &[CommandPath::BrowserOpen, CommandPath::BrowserSetProfile],
        flags: &["--profile"],
        incompatible: &["--temporary"],
    },
    Conflict {
        commands: &[CommandPath::BrowserOpen, CommandPath::BrowserSetProfile],
        flags: &["--temporary"],
        incompatible: &["--profile"],
    },
    Conflict {
        commands: &[CommandPath::BrowserOpen],
        flags: &["--panel"],
        incompatible: &["--area", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::BrowserOpen],
        flags: &["--area"],
        incompatible: &["--panel", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::BrowserOpen],
        flags: &["--workspace"],
        incompatible: &["--panel", "--area"],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--click"],
        incompatible: &[
            "--fill",
            "--type",
            "--key",
            "--hover",
            "--select",
            "--scroll",
            "--element",
            "--text",
            "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--fill"],
        incompatible: &[
            "--click",
            "--type",
            "--key",
            "--hover",
            "--select",
            "--scroll",
            "--element",
            "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--type"],
        incompatible: &[
            "--click", "--fill", "--key", "--hover", "--select", "--scroll", "--text", "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--key"],
        incompatible: &[
            "--click", "--fill", "--type", "--hover", "--select", "--scroll", "--text", "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--hover"],
        incompatible: &[
            "--click",
            "--fill",
            "--type",
            "--key",
            "--select",
            "--scroll",
            "--element",
            "--text",
            "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--select"],
        incompatible: &[
            "--click",
            "--fill",
            "--type",
            "--key",
            "--hover",
            "--scroll",
            "--element",
            "--text",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--scroll"],
        incompatible: &[
            "--click", "--fill", "--type", "--key", "--hover", "--select", "--text", "--value",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--element"],
        incompatible: &["--click", "--fill", "--hover", "--select"],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--text"],
        incompatible: &[
            "--click", "--type", "--key", "--hover", "--select", "--scroll",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserSend],
        flags: &["--value"],
        incompatible: &[
            "--click", "--fill", "--type", "--key", "--hover", "--scroll",
        ],
    },
    Conflict {
        commands: &[CommandPath::BrowserNavigate],
        flags: &["--url"],
        incompatible: &["--back", "--forward", "--reload"],
    },
    Conflict {
        commands: &[CommandPath::BrowserNavigate],
        flags: &["--back"],
        incompatible: &["--url", "--forward", "--reload"],
    },
    Conflict {
        commands: &[CommandPath::BrowserNavigate],
        flags: &["--forward"],
        incompatible: &["--url", "--back", "--reload"],
    },
    Conflict {
        commands: &[CommandPath::BrowserNavigate],
        flags: &["--reload"],
        incompatible: &["--url", "--back", "--forward"],
    },
    Conflict {
        commands: &[CommandPath::MachineAdd],
        flags: &["--install"],
        incompatible: &["--no-install"],
    },
    Conflict {
        commands: &[CommandPath::MachineAdd],
        flags: &["--no-install"],
        incompatible: &["--install"],
    },
    Conflict {
        commands: &[CommandPath::PluginLink],
        flags: &["--enabled"],
        incompatible: &["--disabled"],
    },
    Conflict {
        commands: &[CommandPath::PluginLink],
        flags: &["--disabled"],
        incompatible: &["--enabled"],
    },
    Conflict {
        commands: &[CommandPath::PanelCreateTerminal],
        flags: &["--child"],
        incompatible: &["--presentation"],
    },
    Conflict {
        commands: &[CommandPath::PanelCreateTerminal],
        flags: &["--presentation"],
        incompatible: &["--child", "--label"],
    },
    Conflict {
        commands: &[CommandPath::PanelCreateTerminal],
        flags: &["--label"],
        incompatible: &["--presentation"],
    },
    Conflict {
        commands: &[CommandPath::PanelCreateTerminal],
        flags: &["--profile"],
        incompatible: &["--exec", "--arg"],
    },
    Conflict {
        commands: &[CommandPath::PanelCreateTerminal],
        flags: &["--exec", "--arg"],
        incompatible: &["--profile"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--title"],
        incompatible: &["--clear-title"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--clear-title"],
        incompatible: &["--title"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--display-agent"],
        incompatible: &["--clear-display-agent"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--clear-display-agent"],
        incompatible: &["--display-agent"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--state-label"],
        incompatible: &["--clear-state-labels"],
    },
    Conflict {
        commands: &[CommandPath::PanelReportMetadata],
        flags: &["--clear-state-labels"],
        incompatible: &["--state-label"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--file"],
        incompatible: &["--stdin"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--stdin"],
        incompatible: &["--file"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--tab"],
        incompatible: &["--workspace"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--workspace"],
        incompatible: &["--tab"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--focus"],
        incompatible: &["--no-focus"],
    },
    Conflict {
        commands: &[CommandPath::LayoutApply],
        flags: &["--no-focus"],
        incompatible: &["--focus"],
    },
    Conflict {
        commands: &[CommandPath::LayoutExport],
        flags: &["--tab"],
        incompatible: &["--panel", "--current", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::LayoutExport],
        flags: &["--panel"],
        incompatible: &["--tab", "--current", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::LayoutExport],
        flags: &["--current"],
        incompatible: &["--tab", "--panel", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::LayoutExport],
        flags: &["--workspace"],
        incompatible: &["--tab", "--panel", "--current", "--client"],
    },
    Conflict {
        commands: &[CommandPath::LayoutExport],
        flags: &["--client"],
        incompatible: &["--workspace"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--into-tab"],
        incompatible: &[
            "--new-tab",
            "--new-workspace",
            "--workspace",
            "--project",
            "--label",
            "--tab-label",
        ],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--new-tab"],
        incompatible: &[
            "--into-tab",
            "--new-workspace",
            "--target-panel",
            "--direction",
            "--ratio",
            "--project",
            "--tab-label",
        ],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--new-workspace"],
        incompatible: &[
            "--into-tab",
            "--new-tab",
            "--target-panel",
            "--direction",
            "--ratio",
            "--workspace",
        ],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--target-panel", "--direction", "--ratio"],
        incompatible: &["--new-tab", "--new-workspace"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--label"],
        incompatible: &["--into-tab"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--workspace"],
        incompatible: &["--into-tab", "--new-workspace", "--project", "--tab-label"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--project", "--tab-label"],
        incompatible: &["--into-tab", "--new-tab", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--focus"],
        incompatible: &["--no-focus"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--no-focus"],
        incompatible: &["--focus"],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--into-tab"],
        incompatible: &["--new-tab", "--float", "--area", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--new-tab"],
        incompatible: &["--into-tab", "--float", "--target-panel", "--direction"],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--float"],
        incompatible: &[
            "--into-tab",
            "--new-tab",
            "--target-panel",
            "--direction",
            "--area",
            "--workspace",
        ],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--target-panel", "--direction"],
        incompatible: &["--new-tab", "--float", "--area", "--workspace"],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--area"],
        incompatible: &[
            "--workspace",
            "--into-tab",
            "--float",
            "--target-panel",
            "--direction",
        ],
    },
    Conflict {
        commands: &[CommandPath::ContentMove],
        flags: &["--workspace"],
        incompatible: &[
            "--area",
            "--into-tab",
            "--float",
            "--target-panel",
            "--direction",
        ],
    },
    Conflict {
        commands: &[CommandPath::WorktreeCreate, CommandPath::WorktreeOpen],
        flags: &["--focus"],
        incompatible: &["--no-focus", "--detach"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeCreate, CommandPath::WorktreeOpen],
        flags: &["--no-focus", "--detach"],
        incompatible: &["--focus"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeCreate, CommandPath::WorktreeOpen],
        flags: &["--project"],
        incompatible: &["--workspace"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeCreate, CommandPath::WorktreeOpen],
        flags: &["--workspace"],
        incompatible: &["--project", "--cwd"],
    },
    // The Workspace that takes the worktrees is their source, and its branch and folder are theirs.
    Conflict {
        commands: &[CommandPath::WorktreeCreate],
        flags: &["--into-workspace"],
        incompatible: &["--workspace", "--cwd", "--project", "--branch", "--path"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeCreate],
        flags: &["--workspace", "--cwd", "--project", "--branch", "--path"],
        incompatible: &["--into-workspace"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeList],
        flags: &["--client"],
        incompatible: &["--directory"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeList],
        flags: &["--project", "--directory"],
        incompatible: &["--client"],
    },
    Conflict {
        commands: &[CommandPath::PanelCurrent, CommandPath::PanelProcessInfo],
        flags: &["--panel"],
        incompatible: &["--current", "--client"],
    },
    Conflict {
        commands: &[CommandPath::PanelCurrent, CommandPath::PanelProcessInfo],
        flags: &["--client", "--current"],
        incompatible: &["--panel"],
    },
    Conflict {
        commands: &[CommandPath::TerminalWaitOutput],
        flags: &["--forever"],
        incompatible: &["--timeout"],
    },
    Conflict {
        commands: &[CommandPath::TerminalWaitOutput],
        flags: &["--timeout"],
        incompatible: &["--forever"],
    },
    Conflict {
        commands: &[CommandPath::TerminalRead, CommandPath::AgentRead],
        flags: &["--plain"],
        incompatible: &["--ansi"],
    },
    Conflict {
        commands: &[CommandPath::TerminalRead, CommandPath::AgentRead],
        flags: &["--ansi"],
        incompatible: &["--plain"],
    },
    Conflict {
        commands: &[
            CommandPath::TabCreate,
            CommandPath::PanelSplit,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--focus"],
        incompatible: &["--no-focus"],
    },
    Conflict {
        commands: &[
            CommandPath::TabCreate,
            CommandPath::PanelSplit,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--no-focus"],
        incompatible: &["--focus"],
    },
    Conflict {
        commands: &[CommandPath::TabCreate, CommandPath::PanelSplit],
        flags: &["--profile"],
        incompatible: &["--exec", "--arg"],
    },
    Conflict {
        commands: &[CommandPath::TabCreate, CommandPath::PanelSplit],
        flags: &["--exec", "--arg"],
        incompatible: &["--profile"],
    },
    Conflict {
        commands: &[CommandPath::PanelSplit],
        flags: &["--panel"],
        incompatible: &["--current"],
    },
    Conflict {
        commands: &[CommandPath::PanelSplit],
        flags: &["--current"],
        incompatible: &["--panel"],
    },
    Conflict {
        commands: &[CommandPath::TabMove],
        flags: &["--order"],
        incompatible: &["--insert-index"],
    },
    Conflict {
        commands: &[CommandPath::TabMove],
        flags: &["--insert-index"],
        incompatible: &["--order"],
    },
    Conflict {
        commands: &[CommandPath::PanelSwap],
        flags: &["--with"],
        incompatible: &["--direction"],
    },
    Conflict {
        commands: &[CommandPath::PanelSwap],
        flags: &["--direction"],
        incompatible: &["--with"],
    },
    Conflict {
        commands: &[CommandPath::PanelRename],
        flags: &["--label"],
        incompatible: &["--clear"],
    },
    Conflict {
        commands: &[CommandPath::PanelRename],
        flags: &["--clear"],
        incompatible: &["--label"],
    },
    Conflict {
        commands: &[CommandPath::LayoutSetSplitRatio],
        flags: &["--tab"],
        incompatible: &["--panel", "--current"],
    },
    Conflict {
        commands: &[CommandPath::LayoutSetSplitRatio],
        flags: &["--panel"],
        incompatible: &["--tab", "--current"],
    },
    Conflict {
        commands: &[CommandPath::LayoutSetSplitRatio],
        flags: &["--current"],
        incompatible: &["--tab", "--panel"],
    },
    Conflict {
        commands: &[CommandPath::PanelMaximize],
        flags: &["--on"],
        incompatible: &["--off", "--toggle"],
    },
    Conflict {
        commands: &[CommandPath::PanelMaximize],
        flags: &["--off"],
        incompatible: &["--on", "--toggle"],
    },
    Conflict {
        commands: &[CommandPath::PanelMaximize],
        flags: &["--toggle"],
        incompatible: &["--on", "--off"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::TerminalWaitOutput,
        ],
        flags: &["--timeout"],
        incompatible: &["--forever"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::TerminalWaitOutput,
        ],
        flags: &["--forever"],
        incompatible: &["--timeout"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentAttach,
            CommandPath::AgentFocus,
            CommandPath::AgentGet,
            CommandPath::AgentPrompt,
            CommandPath::AgentRead,
            CommandPath::AgentSend,
            CommandPath::AgentSendKeys,
            CommandPath::AgentWait,
        ],
        flags: &["--panel"],
        incompatible: &["--terminal"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentAttach,
            CommandPath::AgentFocus,
            CommandPath::AgentGet,
            CommandPath::AgentPrompt,
            CommandPath::AgentRead,
            CommandPath::AgentSend,
            CommandPath::AgentSendKeys,
            CommandPath::AgentWait,
        ],
        flags: &["--terminal"],
        incompatible: &["--panel"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentStart,
            CommandPath::LayoutExport,
            CommandPath::LayoutSetSplitRatio,
        ],
        flags: &["--panel"],
        incompatible: &["--current"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentStart,
            CommandPath::LayoutExport,
            CommandPath::LayoutSetSplitRatio,
        ],
        flags: &["--current"],
        incompatible: &["--panel"],
    },
    // One place per start: a new Tab, the reference Panel itself, a split of it, or a new child
    // terminal of it.
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--new-tab"],
        incompatible: &["--here", "--split", "--child"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--here"],
        incompatible: &[
            "--new-tab",
            "--split",
            "--child",
            "--cwd",
            "--focus",
            "--no-focus",
        ],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--split"],
        incompatible: &["--new-tab", "--here", "--child"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--child"],
        incompatible: &["--new-tab", "--here", "--split"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--cwd"],
        incompatible: &["--here"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--task"],
        incompatible: &["--task-file"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--task-file"],
        incompatible: &["--task"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--focus"],
        incompatible: &["--here", "--no-focus"],
    },
    Conflict {
        commands: &[CommandPath::AgentStart],
        flags: &["--no-focus"],
        incompatible: &["--here", "--focus"],
    },
    Conflict {
        commands: &[
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::TabCreate,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--exec"],
        incompatible: &["--profile"],
    },
    Conflict {
        commands: &[
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::TabCreate,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--profile"],
        incompatible: &["--exec"],
    },
    Conflict {
        commands: &[
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::TabCreate,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--arg"],
        incompatible: &["--profile"],
    },
    Conflict {
        commands: &[
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::TabCreate,
            CommandPath::WorkspaceCreate,
        ],
        flags: &["--profile"],
        incompatible: &["--arg"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--into-tab"],
        incompatible: &["--new-tab"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--new-tab"],
        incompatible: &["--into-tab"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--target-panel"],
        incompatible: &["--new-tab"],
    },
    Conflict {
        commands: &[CommandPath::PanelMove],
        flags: &["--new-tab"],
        incompatible: &["--target-panel"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--text"],
        incompatible: &["--file"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--text"],
        incompatible: &["--stdin"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--text"],
        incompatible: &["--key"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--file"],
        incompatible: &["--text"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentSend,
            CommandPath::LayoutApply,
            CommandPath::TerminalSend,
        ],
        flags: &["--file"],
        incompatible: &["--stdin"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--file"],
        incompatible: &["--key"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--stdin"],
        incompatible: &["--text"],
    },
    Conflict {
        commands: &[
            CommandPath::AgentSend,
            CommandPath::LayoutApply,
            CommandPath::TerminalSend,
        ],
        flags: &["--stdin"],
        incompatible: &["--file"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--stdin"],
        incompatible: &["--key"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--key"],
        incompatible: &["--text"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--key"],
        incompatible: &["--file"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--key"],
        incompatible: &["--stdin"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--key"],
        incompatible: &["--enter"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--enter"],
        incompatible: &["--key"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--key"],
        incompatible: &["--paste"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--paste"],
        incompatible: &["--key"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--text"],
        incompatible: &["--paste"],
    },
    Conflict {
        commands: &[CommandPath::TerminalSend],
        flags: &["--paste"],
        incompatible: &["--text"],
    },
    Conflict {
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::TerminalWaitOutput,
        ],
        flags: &["--match"],
        incompatible: &["--regex"],
    },
    Conflict {
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::TerminalWaitOutput,
        ],
        flags: &["--regex"],
        incompatible: &["--match"],
    },
    Conflict {
        commands: &[
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::RepositoryList,
        ],
        flags: &["--workspace"],
        incompatible: &["--cwd"],
    },
    Conflict {
        commands: &[
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::RepositoryList,
        ],
        flags: &["--cwd"],
        incompatible: &["--workspace"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeOpen],
        flags: &["--path"],
        incompatible: &["--branch"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeOpen],
        flags: &["--branch"],
        incompatible: &["--path"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeRemove],
        flags: &["--workspace"],
        incompatible: &["--path"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeRemove],
        flags: &["--path"],
        incompatible: &["--workspace"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeList],
        flags: &["--project", "--directory"],
        incompatible: &["--workspace", "--cwd", "--trust-repository"],
    },
    Conflict {
        commands: &[CommandPath::WorktreeList],
        flags: &["--workspace", "--cwd", "--trust-repository"],
        incompatible: &["--project", "--directory"],
    },
];

static PROJECTED_CONFLICTS: std::sync::LazyLock<
    Vec<(CommandPath, &'static str, Vec<&'static str>)>,
> = std::sync::LazyLock::new(|| {
    super::COMMANDS
        .iter()
        .flat_map(|command| {
            command
                .flags()
                .iter()
                .copied()
                .chain(command.format.then_some("--format"))
                .map(move |flag| {
                    let mut conflicts = CONFLICTS
                        .iter()
                        .filter(|rule| {
                            rule.commands.contains(&command.id) && rule.flags.contains(&flag)
                        })
                        .flat_map(|rule| rule.incompatible.iter().copied())
                        .collect::<Vec<_>>();
                    conflicts.sort_unstable();
                    conflicts.dedup();
                    (command.id, flag, conflicts)
                })
        })
        .collect()
});

pub(super) fn conflicts(command: &CommandSpec, flag: &str) -> &'static [&'static str] {
    PROJECTED_CONFLICTS
        .iter()
        .find(|(id, spelling, _)| *id == command.id && *spelling == flag)
        .map_or(&[], |(_, _, values)| values.as_slice())
}

pub(crate) struct OperandRule {
    commands: &'static [CommandPath],
    pub(crate) reductions: &'static [&'static [&'static str]],
    pub(crate) selectors: &'static [&'static str],
    pub(crate) values: &'static [&'static str],
    pub(crate) value_offset: usize,
}
const OPERANDS: &[OperandRule] = &[
    OperandRule {
        commands: &[
            CommandPath::PanelCurrent,
            CommandPath::PanelFocus,
            CommandPath::PanelMaximize,
            CommandPath::PanelLayout,
            CommandPath::PanelNeighbor,
            CommandPath::PanelEdges,
            CommandPath::PanelResize,
            CommandPath::PanelSwap,
            CommandPath::PanelSplit,
        ],
        reductions: &[&["--panel", "--current"]],
        selectors: &["--panel", "--current"],
        values: &[],
        value_offset: 0,
    },
    OperandRule {
        commands: &[
            CommandPath::PanelProcessInfo,
            CommandPath::PanelCreateTerminal,
        ],
        reductions: &[&["--panel", "--current", "--client"]],
        selectors: &["--panel", "--current", "--client"],
        values: &[],
        value_offset: 0,
    },
    OperandRule {
        commands: &[
            CommandPath::TerminalRead,
            CommandPath::TerminalSend,
            CommandPath::TerminalWaitOutput,
            CommandPath::TerminalRun,
        ],
        reductions: &[&["--panel"]],
        selectors: &["--panel"],
        values: &[],
        value_offset: 0,
    },
    OperandRule {
        commands: &[
            CommandPath::AgentAttach,
            CommandPath::AgentGet,
            CommandPath::AgentFocus,
            CommandPath::AgentRead,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
        ],
        reductions: &[&["--panel", "--terminal"]],
        selectors: &["--panel", "--terminal"],
        values: &[],
        value_offset: 0,
    },
    OperandRule {
        commands: &[CommandPath::AgentSend],
        reductions: &[&["--panel", "--terminal"], &["--file", "--stdin"]],
        selectors: &["--panel", "--terminal"],
        values: &[],
        value_offset: 0,
    },
    OperandRule {
        commands: &[CommandPath::AgentSendKeys],
        reductions: &[&["--panel", "--terminal"]],
        selectors: &["--panel", "--terminal"],
        values: super::values::KEY_VALUES,
        value_offset: 1,
    },
    // The one operand before `--` is the provider; Agent arguments follow `--`.
    OperandRule {
        commands: &[CommandPath::AgentStart],
        reductions: &[],
        selectors: &[],
        values: crate::agent_provider::CANONICAL_IDS,
        value_offset: 0,
    },
];
const ORDINARY_OPERANDS: OperandRule = OperandRule {
    commands: &[],
    reductions: &[],
    selectors: &[],
    values: &[],
    value_offset: 0,
};

pub(super) fn operands(command: &CommandSpec) -> &'static OperandRule {
    OPERANDS
        .iter()
        .find(|rule| rule.commands.contains(&command.id))
        .unwrap_or(&ORDINARY_OPERANDS)
}

pub(crate) struct Requirement {
    commands: &'static [CommandPath],
    pub(crate) flag: &'static str,
    pub(crate) any: &'static [&'static str],
}
const REQUIREMENTS: &[Requirement] = &[
    Requirement {
        commands: &[
            CommandPath::LaunchProfileCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::TabCreate,
            CommandPath::WorkspaceCreate,
        ],
        flag: "--arg",
        any: &["--exec"],
    },
    Requirement {
        commands: &[CommandPath::TerminalSend],
        flag: "--enter",
        any: &["--text", "--file", "--stdin"],
    },
    Requirement {
        commands: &[CommandPath::AgentStart],
        flag: "--client",
        any: &["--focus"],
    },
    Requirement {
        commands: &[CommandPath::WorktreeCreate],
        flag: "--into-workspace",
        any: &["--repository"],
    },
    Requirement {
        commands: &[CommandPath::BrowserOpen],
        flag: "--focus",
        any: &["--client"],
    },
    Requirement {
        commands: &[CommandPath::BrowserSend],
        flag: "--text",
        any: &["--fill"],
    },
    Requirement {
        commands: &[CommandPath::BrowserSend],
        flag: "--fill",
        any: &["--text"],
    },
    Requirement {
        commands: &[CommandPath::BrowserSend],
        flag: "--select",
        any: &["--value"],
    },
    Requirement {
        commands: &[CommandPath::BrowserSend],
        flag: "--value",
        any: &["--select"],
    },
    Requirement {
        commands: &[CommandPath::BrowserSend],
        flag: "--element",
        any: &["--type", "--key", "--scroll"],
    },
    Requirement {
        commands: &[CommandPath::ContentMove],
        flag: "--target-panel",
        any: &["--into-tab"],
    },
    Requirement {
        commands: &[CommandPath::ContentMove],
        flag: "--direction",
        any: &["--into-tab"],
    },
    Requirement {
        commands: &[CommandPath::ContentMove],
        flag: "--area",
        any: &["--new-tab"],
    },
    Requirement {
        commands: &[CommandPath::ContentMove],
        flag: "--workspace",
        any: &["--new-tab"],
    },
];
pub(super) fn requirements(command: &CommandSpec) -> impl Iterator<Item = &'static Requirement> {
    REQUIREMENTS
        .iter()
        .filter(move |rule| rule.commands.contains(&command.id))
}
