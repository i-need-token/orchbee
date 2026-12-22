//! Optional creation inputs, before any canonical target or Client is resolved.
use super::{
    FailureEnvelope, LaunchOptions, LaunchProfileSelector, LaunchSelection, Options, OutputFormat,
    ParseFailure, Request, Resource, TabContext, Target, UsageContext, UsageReason, WorkbenchLabel,
    WorkbenchPanelSplitDirection, WorkbenchTerminalGeometry, check_scope, client_control,
    geometry_option, label_option, launch_options_with_directory, panel_direction, profile_option,
    reject_launch_profile_conflict, target, unexpected_argument, usage_with, wait_timeout_option,
};
use orchbee_local_runtime::UserPathOperand;
use orchbee_workbench_protocol::{ClientSplitRatio, WorkbenchClientId, WorkbenchDirectoryPath};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum CreationKind {
    Tab {
        context: Option<TabContext>,
    },
    Split {
        target: Option<Target>,
        direction: WorkbenchPanelSplitDirection,
        ratio: Option<ClientSplitRatio>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct CreationCommand<L = LaunchSelection> {
    pub(crate) directory: CreationDirectory,
    /// The `--cwd` path from a home folder or the command's own, as written, with `directory`
    /// `Home` or `Current`.
    pub(crate) folder: Option<String>,
    /// Whether the Session's `terminal.new_cwd` supplied `directory` for an omitted `--cwd`, as
    /// execution applies it; parsing leaves it false.
    pub(crate) directory_configured: bool,
    pub(crate) kind: CreationKind,
    pub(crate) label: Option<WorkbenchLabel>,
    pub(crate) geometry: WorkbenchTerminalGeometry,
    pub(crate) launch: Option<L>,
    pub(crate) profile: Option<LaunchProfileSelector>,
    pub(crate) options: LaunchOptions,
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) focus: bool,
    pub(crate) zoom: bool,
    pub(crate) overlay: bool,
    pub(crate) timeout_ms: u32,
    /// The saved machine `--machine` names, or `local` for this computer, which the new terminal
    /// runs on where remote nodes run; absent to take its parent's.
    pub(crate) machine: Option<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CreationDirectory {
    Default,
    Follow,
    Home,
    Current,
    Workspace,
    Explicit,
}

/// Where `--cwd` starts a new terminal, beside its launch options, which hold an absolute path as
/// written. A path from a home folder or from the command's own folder comes back as written, with
/// `Home` or `Current`: only the machine the terminal runs on, which parsing does not know, says
/// which folder that is.
pub(super) fn start_directory(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<(CreationDirectory, Option<String>, LaunchOptions), ParseFailure> {
    let named = match options.cwd.as_deref() {
        None => Some(CreationDirectory::Default),
        Some("follow") => Some(CreationDirectory::Follow),
        Some("home") => Some(CreationDirectory::Home),
        Some("current") => Some(CreationDirectory::Current),
        Some("workspace") => Some(CreationDirectory::Workspace),
        Some(_) => None,
    };
    let path = options.cwd.as_deref().filter(|_| named.is_none());
    let operand = path
        .filter(|path| WorkbenchDirectoryPath::parse(path).is_err())
        .and_then(|path| UserPathOperand::parse(path).ok());
    let directory = named.unwrap_or(match &operand {
        Some(operand) if operand.starts_at_home() => CreationDirectory::Home,
        Some(_) => CreationDirectory::Current,
        None => CreationDirectory::Explicit,
    });
    let absolute = path.filter(|_| operand.is_none());
    let launch_options = launch_options_with_directory(options, absolute, context, envelope)?;
    let folder = operand.map(|operand| operand.as_str().to_owned());
    Ok((directory, folder, launch_options))
}

pub(super) fn parse(
    split_operands: Option<&[&str]>,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path(if split_operands.is_some() {
        "panel split"
    } else {
        "tab create"
    });
    check_scope(options, context, envelope)?;
    if options.focus && options.no_focus {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: "--focus",
                second: "--no-focus",
            },
            envelope,
        ));
    }
    reject_launch_profile_conflict(options, context, envelope)?;
    let kind = if let Some(operands) = split_operands {
        if let [_, extra, ..] = operands {
            return Err(unexpected_argument(context, extra, envelope));
        }
        let selectors: Vec<_> = [
            ("panel-id", !operands.is_empty()),
            ("--current", options.current),
        ]
        .into_iter()
        .filter(|(_, present)| *present)
        .map(|(name, _)| name)
        .collect();
        if selectors.len() > 1 {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: selectors[0],
                    second: selectors[1],
                },
                envelope,
            ));
        }
        let target = operands
            .first()
            .map(|value| (*value).to_owned())
            .map(|value| target(value, Resource::Panel, envelope))
            .transpose()?;
        let ratio = options
            .ratio
            .as_deref()
            .map(|value| {
                let number = client_control::finite_number(value, "--ratio", context, envelope)?;
                Ok(ClientSplitRatio::new(number.clamp(0.1, 0.9)).expect("normalized finite ratio"))
            })
            .transpose()?;
        CreationKind::Split {
            target,
            direction: panel_direction(options, context, envelope)?,
            ratio,
        }
    } else {
        let context = options
            .workspace
            .clone()
            .map(|value| target(value, Resource::Workspace, envelope).map(TabContext::Workspace))
            .transpose()?;
        CreationKind::Tab { context }
    };
    let (directory, folder, launch_options) = start_directory(options, context, envelope)?;
    Ok(Request::Creation {
        command: CreationCommand {
            directory,
            folder,
            directory_configured: false,
            kind,
            label: options
                .label
                .as_ref()
                .map(|_| label_option(options, context, envelope))
                .transpose()?,
            geometry: geometry_option(options, context, envelope)?,
            launch: super::program::parse(options, context, envelope)?,
            profile: profile_option(options, context, envelope)?,
            options: launch_options,
            client: client_control::client_id(options, context, envelope)?,
            focus: options.focus,
            zoom: false,
            overlay: false,
            timeout_ms: if options.timeout.is_some() {
                wait_timeout_option(options, context, envelope)?
            } else {
                30_000
            },
            machine: None,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

impl CreationCommand<super::program::ParsedLaunch> {
    pub(crate) fn into_resolved(
        self,
        format: OutputFormat,
    ) -> Result<CreationCommand, ParseFailure> {
        let context = UsageContext::Path(match self.kind {
            CreationKind::Tab { .. } => "tab create",
            CreationKind::Split { .. } => "panel split",
        });
        Ok(CreationCommand {
            directory: self.directory,
            folder: self.folder,
            directory_configured: self.directory_configured,
            kind: self.kind,
            label: self.label,
            geometry: self.geometry,
            launch: super::program::resolve(
                self.launch,
                context,
                super::selection_envelope(Some(format)),
            )?,
            profile: self.profile,
            options: self.options,
            client: self.client,
            focus: self.focus,
            zoom: self.zoom,
            overlay: self.overlay,
            timeout_ms: self.timeout_ms,
            machine: self.machine,
        })
    }
}
