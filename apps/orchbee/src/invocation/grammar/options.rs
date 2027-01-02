//! One record owns a spelling, its storage binding, multiplicity and command admission.

use super::{CommandPath, OptionRole, OptionSpec};

pub(crate) const OPTIONS: &[OptionSpec] = &[
    OptionSpec {
        spelling: "--dry-run",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorkspaceClose, CommandPath::TabClose],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.dry_run = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--event",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::EventsSubscribe, CommandPath::EventsWait],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.events.events.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--filter",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::EventsSubscribe, CommandPath::EventsWait],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.events.filters.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--after-cursor",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::EventsSubscribe, CommandPath::EventsWait],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.events.after = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--anchor",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::CommandInvoke],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.selection_anchor = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--content-revision",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::CommandInvoke],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.content_revision = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--spec",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelGraphicsSet,
            CommandPath::PanelGraphicsClear,
            CommandPath::PanelGraphicsStream,
        ],
        role: OptionRole::Business,
        value: Some("spec"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.spec = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--color",
        values: super::values::MACHINE_COLORS,
        // A custom color, `#rrggbb`, is no listed value.
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::MachineAdd, CommandPath::MachineSetColor],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.color = Some(value);
            Ok(())
        },
    },
    // `--no-install` is parsed in full and refused as not yet available until the slice that
    // implements it lands; discovery leaves it out meanwhile.
    OptionSpec {
        spelling: "--no-install",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::MachineAdd],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |_, _, _| Ok(()),
    },
    OptionSpec {
        spelling: "--remember",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::MachineConnect],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |_, _, _| Ok(()),
    },
    OptionSpec {
        spelling: "--install",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::MachineAdd, CommandPath::MachineConnect],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |_, _, _| Ok(()),
    },
    OptionSpec {
        spelling: "--yes",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginInstall, CommandPath::PluginUpdate],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.plugin_yes = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--no-path",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::Install],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.no_path = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--allow-downgrade",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::Install],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.allow_downgrade = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--delete-data",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::Uninstall],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.delete_data = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--entrypoint",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginPaneOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_entrypoint = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--placement",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginPaneOpen, CommandPath::BrowserOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.placement = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--width",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginPaneOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_width = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--height",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginPaneOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_height = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--ref",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginInstall],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_ref = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--plugin",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginList,
            CommandPath::PluginActionList,
            CommandPath::PluginActionInvoke,
            CommandPath::PluginPaneOpen,
            CommandPath::PluginLogList,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_id = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--context",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::CommandInvoke, CommandPath::PluginActionInvoke],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.plugin_context = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--enabled",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginLink],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.plugin_enabled = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--disabled",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginLink],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.plugin_disabled = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--body",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::NotificationShow],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.notification_body = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--position",
        values: super::values::NOTIFICATION_POSITIONS,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::NotificationShow],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.notification_position = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--sound",
        values: super::values::NOTIFICATION_SOUNDS,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::NotificationShow],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.notification_sound = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--child",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart, CommandPath::PanelCreateTerminal],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.child = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--presentation",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelGraphicsSet,
            CommandPath::PanelGraphicsClear,
            CommandPath::PanelGraphicsInfo,
            CommandPath::PanelGraphicsStream,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelReportAgent,
            CommandPath::PanelClearAgentAuthority,
            CommandPath::PanelReleaseAgent,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.report_presentation = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--agent",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelReportAgent,
            CommandPath::PanelReleaseAgent,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_metadata.agent = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--state",
        values: super::values::PANEL_AGENT_STATES,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::PanelReportAgent],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_agent.state = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--message",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportAgent],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_agent.message = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--applies-to-source",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_metadata.applies_to_source = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--title",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_metadata.title = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--display-agent",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_metadata.display_agent = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--state-label",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel_metadata.state_labels.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--clear-title",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.panel_metadata.clear_title = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--clear-display-agent",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.panel_metadata.clear_display_agent = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--clear-state-labels",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelReportMetadata],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.panel_metadata.clear_state_labels = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--token",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceReportMetadata,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.metadata.updates.push(("--token", value));
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--clear-token",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceReportMetadata,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.metadata.updates.push(("--clear-token", value));
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--seq",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceReportMetadata,
            CommandPath::PanelReportAgent,
            CommandPath::PanelClearAgentAuthority,
            CommandPath::PanelReleaseAgent,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.metadata.sequence = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--ttl-ms",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceReportMetadata,
            CommandPath::PanelReportMetadata,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.metadata.ttl = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--focus",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::LayoutApply,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::AgentStart,
            CommandPath::BrowserOpen,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.focus = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--no-focus",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::LayoutApply,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::AgentStart,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.no_focus = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--amount",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelResize],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.amount = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--ratio",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::LayoutSetSplitRatio,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.ratio = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--output",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::ApiSchema,
            CommandPath::DiagnosticsCreate,
            CommandPath::BrowserScreenshot,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.output = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--client",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelGraphicsInfo,
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::CommandInvoke,
            CommandPath::PluginPaneFocus,
            CommandPath::PopupClose,
            CommandPath::PluginActionInvoke,
            CommandPath::PluginPaneOpen,
            CommandPath::LayoutApply,
            CommandPath::LayoutExport,
            CommandPath::PanelResize,
            CommandPath::LayoutSetSplitRatio,
            CommandPath::PanelLayout,
            CommandPath::PanelNeighbor,
            CommandPath::PanelEdges,
            CommandPath::WorkspaceFocus,
            CommandPath::TabFocus,
            CommandPath::PanelFocus,
            CommandPath::PanelMaximize,
            CommandPath::TerminalFocus,
            CommandPath::AgentList,
            CommandPath::AgentGet,
            CommandPath::AgentFocus,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::AgentStart,
            CommandPath::WorkspaceList,
            CommandPath::WorkspaceGet,
            CommandPath::WorkspaceLayout,
            CommandPath::WorkspaceCreate,
            CommandPath::TabList,
            CommandPath::TabGet,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSwap,
            CommandPath::PanelCurrent,
            CommandPath::PanelProcessInfo,
            CommandPath::PanelList,
            CommandPath::PanelGet,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::RepositoryList,
            CommandPath::ContentFocus,
            CommandPath::BrowserOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.client = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--on",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMaximize],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.maximize_on = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--off",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMaximize],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.maximize_off = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--toggle",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMaximize],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.maximize_toggle = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--branch",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeCreate, CommandPath::WorktreeOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.branch = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--base",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.base = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--repository",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.repositories.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--into-workspace",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.into_workspace = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--force",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeRemove],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.force = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--delete-branch",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeRemove],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.delete_branch = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--takeover",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::TerminalAttach,
            CommandPath::AgentAttach,
            CommandPath::TerminalControl,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.takeover = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--trust-repository",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
            CommandPath::RepositoryList,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.trust_repository = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--request-id",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::SessionStop,
            CommandPath::ServerStop,
            CommandPath::ProjectCloseAll,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.request_id = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--retry",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::SessionStop, CommandPath::ServerStop],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.retry = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--detach",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::OperationResume,
            CommandPath::SessionStop,
            CommandPath::ServerStop,
            CommandPath::ProjectCloseAll,
            CommandPath::WorkspaceClose,
            CommandPath::TabClose,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.detach = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--project",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceSetProject,
            CommandPath::WorkspaceList,
            CommandPath::WorkspaceCreate,
            CommandPath::PanelMove,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.project = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--workspace",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::CommandInvoke,
            CommandPath::PluginPaneOpen,
            CommandPath::LayoutApply,
            CommandPath::LayoutExport,
            CommandPath::WorkspaceCreate,
            CommandPath::TabList,
            CommandPath::TabCreate,
            CommandPath::PanelList,
            CommandPath::TerminalList,
            CommandPath::PanelMove,
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
            CommandPath::RepositoryList,
            CommandPath::ContentMove,
            CommandPath::BrowserOpen,
            CommandPath::PortList,
            CommandPath::PortStop,
            CommandPath::ProcessList,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.workspace = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--tab",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::CommandInvoke,
            CommandPath::LayoutApply,
            CommandPath::LayoutExport,
            CommandPath::LayoutSetSplitRatio,
            CommandPath::PanelList,
            CommandPath::TerminalList,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.tab = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--label",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::MachineAdd,
            CommandPath::MachineRename,
            CommandPath::SessionCreate,
            CommandPath::SessionRename,
            CommandPath::LayoutApply,
            CommandPath::ProjectCreate,
            CommandPath::ProjectRename,
            CommandPath::WorkspaceCreate,
            CommandPath::WorkspaceRename,
            CommandPath::TabCreate,
            CommandPath::TabRename,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelRename,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.label = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--id",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::ProjectCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.id = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--to",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceSetMachine,
            CommandPath::TabSetMachine,
            CommandPath::PanelSetMachine,
            CommandPath::TerminalSetMachine,
            CommandPath::MachineSetUpdates,
            CommandPath::BrowserSetMachine,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.to = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--copy",
        values: &[],
        closed_values: false,
        string_rule: Some(&super::SESSION_NAME_RULE),
        commands: &[CommandPath::SessionCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.copy = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--direction",
        values: super::CARDINAL_DIRECTIONS,
        closed_values: true,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::PanelResize,
            CommandPath::PanelNeighbor,
            CommandPath::PanelFocus,
            CommandPath::PanelSwap,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::ContentMove,
        ],
        role: OptionRole::Business,
        value: Some("direction"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.direction = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--order",
        values: super::values::ORDER_VALUES,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::TabMove],
        role: OptionRole::Business,
        value: Some("order"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.order = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--terminal",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::AgentAttach,
            CommandPath::AgentGet,
            CommandPath::AgentFocus,
            CommandPath::AgentRead,
            CommandPath::AgentSend,
            CommandPath::AgentSendKeys,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::ProcessList,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.terminal = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--others",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PortList],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.others = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--sort",
        values: super::values::PROCESS_SORTS,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::ProcessList],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.sort = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--insert-index",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorkspaceMove, CommandPath::TabMove],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.insert_index = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--cols",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::TerminalObserve,
            CommandPath::TerminalControl,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.cols = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--rows",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::TerminalObserve,
            CommandPath::TerminalControl,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.rows = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--cell-width",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.cell_width = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--cell-height",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.cell_height = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--confirm",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::OperationResume,
            CommandPath::LayoutApply,
            CommandPath::SessionDelete,
            CommandPath::SessionStop,
            CommandPath::ServerStop,
            CommandPath::ProjectCloseAll,
            CommandPath::WorkspaceClose,
            CommandPath::TabClose,
            CommandPath::PanelClose,
            CommandPath::PanelSetMachine,
            CommandPath::TerminalClose,
            CommandPath::TerminalSetMachine,
            CommandPath::WorktreeRemove,
            CommandPath::Uninstall,
            CommandPath::MachineRemove,
            CommandPath::LentClose,
            CommandPath::ContentClose,
            CommandPath::PortStop,
            CommandPath::ProcessEnd,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.confirm = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--end-terminal",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PortStop, CommandPath::ProcessEnd],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.end_terminal = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--panel",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::CommandInvoke,
            CommandPath::LayoutExport,
            CommandPath::AgentAttach,
            CommandPath::LayoutSetSplitRatio,
            CommandPath::AgentStart,
            CommandPath::AgentGet,
            CommandPath::AgentFocus,
            CommandPath::AgentRead,
            CommandPath::AgentSend,
            CommandPath::AgentSendKeys,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::TerminalList,
            CommandPath::TerminalRead,
            CommandPath::TerminalSend,
            CommandPath::TerminalRun,
            CommandPath::TerminalWaitOutput,
            CommandPath::BrowserOpen,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.panel = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--current",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::LayoutExport,
            CommandPath::PanelResize,
            CommandPath::LayoutSetSplitRatio,
            CommandPath::PanelLayout,
            CommandPath::PanelNeighbor,
            CommandPath::PanelEdges,
            CommandPath::PanelFocus,
            CommandPath::PanelMaximize,
            CommandPath::AgentStart,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSwap,
            CommandPath::PanelCurrent,
            CommandPath::PanelProcessInfo,
            CommandPath::PanelSplit,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.current = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--with",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelSwap],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.swap_target = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--target-panel",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelMove,
            CommandPath::PluginPaneOpen,
            CommandPath::ContentMove,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.target_panel = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--into-tab",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMove, CommandPath::ContentMove],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.into_tab = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--new-tab",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PanelMove,
            CommandPath::AgentStart,
            CommandPath::ContentMove,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.new_tab = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--area",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::ContentMove, CommandPath::BrowserOpen],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.area = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--float",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::ContentMove],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.float = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--here",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.here = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--task",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.task = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--task-file",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.task_file = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--wait-ready",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.wait_ready = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--split",
        values: &["right", "down"],
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::AgentStart],
        role: OptionRole::Business,
        value: Some("direction"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.split = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--new-workspace",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMove],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.new_workspace = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--tab-label",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelMove],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.tab_label = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--path",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::LayoutSetSplitRatio,
            CommandPath::WorkspaceSetDirectory,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.path = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--match",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::TerminalWaitOutput,
            CommandPath::RepositoryList,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.match_text = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--regex",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::TerminalWaitOutput,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.regex = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--source",
        values: super::values::OUTPUT_SOURCES,
        closed_values: true,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::AgentRead,
            CommandPath::WorkspaceReportMetadata,
            CommandPath::PanelReportAgent,
            CommandPath::PanelClearAgentAuthority,
            CommandPath::PanelReleaseAgent,
            CommandPath::PanelReportMetadata,
            CommandPath::TerminalRead,
            CommandPath::TerminalWaitOutput,
            CommandPath::BrowserRead,
        ],
        role: OptionRole::Business,
        value: Some("output_source"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.output_source = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--plain",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::AgentRead,
            CommandPath::TerminalRead,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.plain = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--ansi",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::AgentRead,
            CommandPath::TerminalRead,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.ansi = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--lines",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::AgentRead,
            CommandPath::TerminalRead,
            CommandPath::TerminalWaitOutput,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.lines = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--timeout",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::OperationResume,
            CommandPath::PanelGraphicsSet,
            CommandPath::PanelGraphicsClear,
            CommandPath::PanelGraphicsInfo,
            CommandPath::PanelGraphicsStream,
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::CommandInvoke,
            CommandPath::PluginPaneFocus,
            CommandPath::PluginPaneClose,
            CommandPath::PopupClose,
            CommandPath::PluginInstall,
            CommandPath::PluginUpdate,
            CommandPath::PluginPaneOpen,
            CommandPath::LayoutApply,
            CommandPath::LayoutExport,
            CommandPath::SessionStop,
            CommandPath::TerminalAttach,
            CommandPath::AgentAttach,
            CommandPath::TerminalObserve,
            CommandPath::TerminalControl,
            CommandPath::PanelResize,
            CommandPath::LayoutSetSplitRatio,
            CommandPath::PanelLayout,
            CommandPath::PanelNeighbor,
            CommandPath::PanelEdges,
            CommandPath::WorkspaceFocus,
            CommandPath::TabFocus,
            CommandPath::PanelFocus,
            CommandPath::PanelMaximize,
            CommandPath::TerminalFocus,
            CommandPath::ServerStop,
            CommandPath::AgentStart,
            CommandPath::AgentFocus,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::ProjectCloseAll,
            CommandPath::WorkspaceCreate,
            CommandPath::WorkspaceClose,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSwap,
            CommandPath::TabClose,
            CommandPath::PanelSplit,
            CommandPath::PanelMove,
            CommandPath::TerminalRun,
            CommandPath::TerminalWaitOutput,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::WorktreeRemove,
            CommandPath::ContentFocus,
            CommandPath::BrowserRead,
            CommandPath::BrowserScreenshot,
            CommandPath::BrowserSend,
            CommandPath::BrowserNavigate,
            CommandPath::BrowserWait,
            CommandPath::BrowserCdpStart,
            CommandPath::BrowserCdpClose,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.timeout = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--text",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalSend, CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.text = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--enter",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalSend],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.enter = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--key",
        values: super::values::KEY_VALUES,
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalSend, CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("key"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.keys.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--file",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::LayoutApply,
            CommandPath::AgentSend,
            CommandPath::TerminalSend,
            CommandPath::TerminalRun,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.file = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--stdin",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::LayoutApply,
            CommandPath::AgentSend,
            CommandPath::TerminalSend,
            CommandPath::TerminalRun,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.stdin = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--paste",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalSend],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.paste = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--directory",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorktreeList],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.directory = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--exec",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::LaunchProfileCreate,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.exec = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--close-on-exit",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.close_on_exit = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--cwd",
        values: super::values::CWD_VALUES,
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::WorktreeList,
            CommandPath::WorktreeCreate,
            CommandPath::WorktreeOpen,
            CommandPath::RepositoryList,
            CommandPath::AgentStart,
        ],
        role: OptionRole::Business,
        value: Some("cwd"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.cwd = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--env",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::PluginPaneOpen,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.environment.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--arg",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::AgentStart,
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::LaunchProfileCreate,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.args.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--worktrees",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::WorkspaceList],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.worktrees = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--include-ended",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentList],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.include_ended = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--limit",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PluginLogList, CommandPath::AgentList],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.limit = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--cursor",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::CommandInvoke, CommandPath::AgentList],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.cursor = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--until",
        values: super::values::UNTIL_VALUES,
        closed_values: true,
        string_rule: None,
        commands: &[
            CommandPath::EventsSubscribe,
            CommandPath::EventsWait,
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::BrowserWait,
        ],
        role: OptionRole::Business,
        value: Some("until"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.until.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--after-revision",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentWait],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.after_revision = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--after",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalWaitOutput],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.output_after = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--profile",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::WorkspaceCreate,
            CommandPath::TabCreate,
            CommandPath::PanelCreateTerminal,
            CommandPath::PanelSplit,
            CommandPath::BrowserOpen,
            CommandPath::BrowserSetProfile,
        ],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.profile = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--temporary",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserOpen, CommandPath::BrowserSetProfile],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.temporary = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--click",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.click = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--fill",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.fill = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--type",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.type_text = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--hover",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.hover = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--select",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.select = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--scroll",
        values: super::values::BROWSER_SCROLL_DIRECTIONS,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.scroll = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--element",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.element = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--value",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserSend],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: true,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.values.push(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--url",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserNavigate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.page.url = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--back",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserNavigate],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.page.back = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--forward",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserNavigate],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.page.forward = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--reload",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::BrowserNavigate],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.page.reload = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--name",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentStart, CommandPath::LaunchProfileCreate],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.name = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--clear",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::PanelRename],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.clear = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--capture",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::TerminalRun],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.capture = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--shell",
        values: super::values::CAPTURE_SHELLS,
        closed_values: true,
        string_rule: None,
        commands: &[CommandPath::TerminalRun],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.capture_shell = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--wait",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::AgentPrompt, CommandPath::TerminalRun],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.prompt_wait = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--forever",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[
            CommandPath::AgentPrompt,
            CommandPath::AgentWait,
            CommandPath::TerminalWaitOutput,
        ],
        role: OptionRole::Business,
        value: None,
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, _, _| {
            options.forever = true;
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--generation",
        values: &[],
        closed_values: false,
        string_rule: None,
        commands: &[CommandPath::OperationResume],
        role: OptionRole::Business,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.generation = Some(value);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--mouse",
        // Default first, matching every usage line that names the choices.
        values: &["on", "off"],
        closed_values: true,
        string_rule: None,
        commands: &[
            CommandPath::SessionAttach,
            CommandPath::TerminalAttach,
            CommandPath::AgentAttach,
            CommandPath::Tui,
        ],
        role: OptionRole::Business,
        value: Some("mouse"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, envelope| {
            options.mouse = Some(mouse_option(&value).ok_or_else(|| {
                super::super::usage_with(
                    super::super::UsageReason::InvalidValue {
                        context: super::super::UsageContext::Root,
                        option: "--mouse",
                        value: value.clone(),
                        expected: super::super::ExpectedValue::MouseMode,
                    },
                    envelope,
                )
            })?);
            Ok(())
        },
    },
    OptionSpec {
        spelling: "--session",
        values: &[],
        closed_values: false,
        string_rule: Some(&super::SESSION_NAME_RULE),
        commands: &[],
        role: OptionRole::Global,
        value: Some("filter"),
        repeatable: false,
        joined: true,
        help: None,
        apply: |options, value, _| {
            options.session = Some(value);
            Ok(())
        },
    },
];

/// `--mouse` accepts exactly `off`/`on` as a separate token; anything else —
/// including the `--mouse=<value>` equals form — is a usage failure, never a
/// guessed default.
fn mouse_option(value: &str) -> Option<bool> {
    match value {
        "on" => Some(true),
        "off" => Some(false),
        _ => None,
    }
}
