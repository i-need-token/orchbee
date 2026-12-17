//! Portable-layout grammar; no runtime discovery while parsing.
use super::{
    ClientLayoutTarget, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource,
    TabContext, Target, UsageContext, UsageReason, WorkbenchLabel, check_scope, client_control,
    label_option, missing_required, target, usage_with, wait_timeout_option,
};
use orchbee_workbench_protocol::WorkbenchClientId;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct LayoutExportCommand {
    pub(crate) scope: LayoutExportScope,
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) timeout_ms: u32,
}

/// What one export writes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum LayoutExportScope {
    /// One Tab: the named one, the one holding the named Panel, or the caller's or the selected
    /// Client's.
    Tab(ClientLayoutTarget),
    /// A whole Workspace, read from shared structure without a Client: its Areas of Tabs with
    /// every Tab, its floating window and its File Bar.
    Workspace(Target),
}

/// What one application changes; never an exported identifier.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum LayoutDestination {
    /// One Tab, which takes a Tab layout.
    Tab(LayoutTabDestination),
    /// The confirmed Workspace whose whole layout a Workspace layout replaces.
    Workspace(Target),
}

/// The explicit creation context or confirmed replacement target of one Tab.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum LayoutTabDestination {
    New(Option<TabContext>),
    Replace(Target),
}

#[derive(Clone, Debug, Eq, PartialEq)]
/// Validated command options; portable JSON admission belongs to the layout input owner.
pub(crate) struct LayoutApplyCommand {
    /// None is the explicitly declared inherited stdin, never an implicit prompt.
    pub(crate) file: Option<String>,
    pub(crate) destination: LayoutDestination,
    pub(crate) label: Option<WorkbenchLabel>,
    pub(crate) focus: bool,
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) timeout_ms: u32,
}

pub(super) fn apply(options: &Options, envelope: FailureEnvelope) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path("layout apply");
    check_scope(options, context, envelope)?;
    for choices in [
        vec![
            ("--file", options.file.is_some()),
            ("--stdin", options.stdin),
        ],
        vec![
            ("--tab", options.tab.is_some()),
            ("--workspace", options.workspace.is_some()),
        ],
        vec![("--focus", options.focus), ("--no-focus", options.no_focus)],
    ] {
        let present = choices
            .iter()
            .filter(|(_, present)| *present)
            .map(|(name, _)| *name)
            .collect::<Vec<_>>();
        if present.len() > 1 {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: present[0],
                    second: present[1],
                },
                envelope,
            ));
        }
    }
    if options.file.is_none() && !options.stdin {
        return Err(missing_required(context, "'--file' or '--stdin'", envelope));
    }
    if options.tab.is_some() && !options.confirm {
        return Err(missing_required(context, "'--confirm'", envelope));
    }
    let destination = if let Some(tab) = &options.tab {
        LayoutDestination::Tab(LayoutTabDestination::Replace(target(
            tab.clone(),
            Resource::Tab,
            envelope,
        )?))
    } else if options.confirm {
        let Some(workspace) = &options.workspace else {
            return Err(missing_required(
                context,
                "'--tab' or '--workspace' with '--confirm'",
                envelope,
            ));
        };
        // A replaced Workspace keeps its own label, and no Client takes part.
        if let Some((second, _)) = [
            ("--label", options.label.is_some()),
            ("--client", options.client.is_some()),
            ("--focus", options.focus),
        ]
        .into_iter()
        .find(|(_, present)| *present)
        {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: "--workspace' with '--confirm",
                    second,
                },
                envelope,
            ));
        }
        LayoutDestination::Workspace(target(workspace.clone(), Resource::Workspace, envelope)?)
    } else {
        LayoutDestination::Tab(LayoutTabDestination::New(
            options
                .workspace
                .as_ref()
                .map(|value| {
                    target(value.clone(), Resource::Workspace, envelope).map(TabContext::Workspace)
                })
                .transpose()?,
        ))
    };
    Ok(Request::LayoutApply {
        command: LayoutApplyCommand {
            file: options.file.clone(),
            destination,
            label: options
                .label
                .as_ref()
                .map(|_| label_option(options, context, envelope))
                .transpose()?,
            focus: options.focus,
            client: client_control::client_id(options, context, envelope)?,
            timeout_ms: wait_timeout_option(options, context, envelope)?,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

pub(super) fn export(
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path("layout export");
    check_scope(options, context, envelope)?;
    let selected: Vec<_> = [
        ("--tab", options.tab.is_some()),
        ("--panel", options.panel.is_some()),
        ("--current", options.current),
        ("--workspace", options.workspace.is_some()),
    ]
    .into_iter()
    .filter_map(|(flag, present)| present.then_some(flag))
    .collect();
    if selected.len() > 1 {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: selected[0],
                second: selected[1],
            },
            envelope,
        ));
    }
    let client = client_control::client_id(options, context, envelope)?;
    let scope = if let Some(workspace) = &options.workspace {
        // A Workspace layout holds no Client's view.
        if client.is_some() {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: "--workspace",
                    second: "--client",
                },
                envelope,
            ));
        }
        LayoutExportScope::Workspace(target(workspace.clone(), Resource::Workspace, envelope)?)
    } else if let Some(tab) = &options.tab {
        LayoutExportScope::Tab(ClientLayoutTarget::Tab(target(
            tab.clone(),
            Resource::Tab,
            envelope,
        )?))
    } else {
        LayoutExportScope::Tab(ClientLayoutTarget::Panel(
            options
                .panel
                .as_ref()
                .map(|panel| target(panel.clone(), Resource::Panel, envelope))
                .transpose()?,
        ))
    };
    Ok(Request::LayoutExport {
        command: LayoutExportCommand {
            scope,
            client,
            timeout_ms: wait_timeout_option(options, context, envelope)?,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}
