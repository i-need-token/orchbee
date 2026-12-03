//! Saved-machine prefix and the shared remote command admission boundary.
use super::grammar::Availability;
use super::{
    FailureEnvelope, MutationCommand, OutputFormat, ParseFailure, QueryCommand, Request,
    RuntimeStatusScope, SelectedRequest, ServerStopCommand, TerminalSendInput, UsageContext,
    UsageReason, format_envelope, plugins, scan, selection_envelope, usage_with,
};
use orchbee_release_records::CrossBuildName;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Route {
    pub(crate) selector: String,
    pub(crate) arguments: Vec<String>,
    pub(crate) format: OutputFormat,
    pub(crate) input: Option<TerminalSendInput>,
}

/// `--machine <selector> server stop`: never routed as a command line. The near side confirms it
/// as a local `server stop` is confirmed, then asks the machine hub to stop the remote Session.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RemoteStop {
    pub(crate) selector: String,
    /// Whether `--confirm` was given; a release build refuses it at admission.
    pub(crate) confirm: bool,
    pub(crate) format: OutputFormat,
}

/// How a refused option of the remote stop names its command.
const REMOTE_STOP: UsageContext = UsageContext::Literal("orchbee --machine <selector> server stop");

/// The remote helper, which a machine hub of any release runs over `ssh`.
const MACHINE_LINK: CrossBuildName = CrossBuildName {
    current: "--machine-link",
    earlier: "--machine-link-v1",
};

pub(super) fn parse(tokens: Vec<String>) -> Result<SelectedRequest, ParseFailure> {
    // This helper grammar is permanent; a change adds a new helper name instead.
    if let [entry, machine] = tokens.as_slice()
        && entry == "--machine-session"
    {
        return Ok(SelectedRequest {
            availability: Availability::Portable,
            format: None,
            request: Request::DesktopSession(machine.clone()),
            session: None,
        });
    }
    // Saved machines are portable: each path admits `Capability::SavedMachines` itself, so only the
    // Desktop's helpers keep the Desktop's platforms.
    if let [only] = tokens.as_slice()
        && MACHINE_LINK.is(only.as_str())
    {
        return Ok(SelectedRequest {
            availability: Availability::Portable,
            format: None,
            request: Request::MachineLink,
            session: None,
        });
    }
    // Internal pairings between this program and its own start path, not helpers another release
    // runs; each still answers the earlier spelling that releases up to 0.1.0-beta.24 used.
    for (spellings, request, availability) in [
        (
            &["--machine-hub", "--machine-hub-v1"][..],
            Request::MachineHub,
            Availability::Portable,
        ),
        (
            &["--machine-hub-state", "--machine-hub-state-v1"],
            Request::MachineHubState,
            Availability::Portable,
        ),
        (
            &["--machine-hub-hold", "--machine-hub-hold-v1"],
            Request::MachineHubHold,
            Availability::Portable,
        ),
        (
            &["--desktop-machines"],
            Request::DesktopMachines,
            Availability::Portable,
        ),
        (
            &["--desktop-sessions"],
            Request::DesktopSessions,
            Availability::Portable,
        ),
    ] {
        if let [only] = tokens.as_slice()
            && spellings.contains(&only.as_str())
        {
            return Ok(SelectedRequest {
                availability,
                format: None,
                request,
                session: None,
            });
        }
    }
    let mut arguments = tokens;
    let Some(selector) = take_machine(&mut arguments)? else {
        return scan(arguments);
    };
    let here = crate::machines::names_this_computer(&selector);
    // `local` names this computer wherever a machine is named, so the command runs here; where
    // remote nodes run it also places what a command creates on this computer.
    if here && orchbee_machine_hub_client::joins_remote_sessions() {
        return scan(arguments);
    }
    if !here && !super::machines::valid_selector(&selector) {
        return Err(usage_with(
            UsageReason::MissingValue {
                option: "--machine",
            },
            FailureEnvelope::Text,
        ));
    }
    if arguments.len() > 1024 {
        return Err(usage_with(
            UsageReason::ArgumentEnvelope,
            FailureEnvelope::Silent,
        ));
    }
    let mut selected = scan(arguments.clone())?;
    if !orchbee_machine_hub_client::joins_remote_sessions() {
        return placed(selected, selector, &arguments);
    }
    // Here `--machine` names the machine that holds the Workspace; the change itself runs on this
    // computer and asks each machine in turn, so `--session` still names this computer's Session.
    if let Request::WorkspaceSetMachine(change) = &mut selected.request {
        change.from = Some(selector);
        return Ok(selected);
    }
    let envelope = selection_envelope(format_envelope(&arguments)?);
    if selected.session.is_some() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context: UsageContext::Root,
                first: "--machine",
                second: "--session",
            },
            envelope,
        ));
    }
    if matches!(
        selected.request,
        Request::Help(_) | Request::RootHelp | Request::Withheld(_)
    ) {
        return Ok(selected);
    }
    if let Request::ServerStop {
        command:
            ServerStopCommand::Stop {
                id,
                confirm,
                retry,
                detach,
                ..
            },
        format,
    } = &selected.request
    {
        // A local stop's request identity, retry, detachment and wait have no counterpart in the
        // hub's `stop-session`, so they are refused rather than ignored.
        let unexpected = if *retry {
            Some("--retry")
        } else if id.is_some() {
            Some("--request-id")
        } else if *detach {
            Some("--detach")
        } else if given(&arguments, "--timeout") {
            Some("--timeout")
        } else {
            None
        };
        if let Some(option) = unexpected {
            return Err(usage_with(
                UsageReason::UnexpectedOption {
                    context: REMOTE_STOP,
                    option,
                },
                envelope,
            ));
        }
        return Ok(SelectedRequest {
            availability: Availability::Portable,
            format: Some(*format),
            session: None,
            request: Request::MachineStop(RemoteStop {
                selector,
                confirm: *confirm,
                format: *format,
            }),
        });
    }
    let (format, input) = admit(&selected.request).ok_or_else(|| {
        usage_with(
            UsageReason::UnroutableCommand {
                context: scan::command_context(&arguments),
            },
            envelope,
        )
    })?;
    Ok(SelectedRequest {
        availability: Availability::Portable,
        format: Some(format),
        session: None,
        request: Request::MachineRoute(Route {
            selector,
            arguments,
            format,
            input,
        }),
    })
}

/// `--machine` where remote nodes run: what the command creates runs on that machine's node, or on
/// this computer for `local`, in this computer's Session, so `--session` still names this
/// computer's Session. A Workspace, a Tab, a split and a new child terminal take it. No command is
/// forwarded to another computer; any other command runs here with `local` and refuses another
/// machine.
fn placed(
    mut selected: SelectedRequest,
    selector: String,
    arguments: &[String],
) -> Result<SelectedRequest, ParseFailure> {
    // A list keeps the nodes on that machine.
    let (command, client, format) = match &selected.request {
        Request::Query { command, format } => (command, None, *format),
        Request::ClientQuery {
            command,
            client,
            format,
        } => (command, Some(client.clone()), *format),
        _ => return placed_on(selected, selector, arguments),
    };
    if !matches!(
        command,
        QueryCommand::WorkspaceList { .. }
            | QueryCommand::TabList { .. }
            | QueryCommand::PanelList { .. }
            | QueryCommand::TerminalList { .. }
    ) {
        return placed_on(selected, selector, arguments);
    }
    selected.request = Request::NarrowedList {
        command: command.clone(),
        client,
        format,
        machine: selector,
    };
    Ok(selected)
}

/// [`placed`] for every request but a list.
fn placed_on(
    mut selected: SelectedRequest,
    selector: String,
    arguments: &[String],
) -> Result<SelectedRequest, ParseFailure> {
    match &mut selected.request {
        Request::WorkspaceCreation { command, .. } => {
            command.machine = Some(selector);
            Ok(selected)
        }
        Request::Creation { command, .. } => {
            command.machine = Some(selector);
            Ok(selected)
        }
        Request::PanelTerminalCreation { command, .. }
            if command.member == super::panel_terminal_creation::Member::Child =>
        {
            command.machine = Some(selector);
            Ok(selected)
        }
        Request::Help(_) | Request::RootHelp | Request::Withheld(_) => Ok(selected),
        _ if crate::machines::names_this_computer(&selector) => Ok(selected),
        _ => Err(usage_with(
            UsageReason::UnexpectedOption {
                context: scan::command_context(arguments),
                option: "--machine",
            },
            selection_envelope(format_envelope(arguments)?),
        )),
    }
}

/// Takes `--machine <selector>` or `--machine=<selector>` from anywhere before `--`, as `--session`
/// is accepted anywhere, with the option scan's value ownership so an option's value is never read
/// as the prefix. Removes it and returns the selector, or leaves every token in place when no
/// `--machine` is given; a second one is a usage failure.
fn take_machine(tokens: &mut Vec<String>) -> Result<Option<String>, ParseFailure> {
    let mut found: Option<(usize, usize)> = None;
    let mut index = 0;
    while let Some(token) = tokens.get(index) {
        let token = token.as_str();
        if token == "--" {
            break;
        }
        let width = if token == "--machine" {
            2
        } else if token.starts_with("--machine=") {
            1
        } else {
            index += if scan::owns_value(token) { 2 } else { 1 };
            continue;
        };
        if found.is_some() {
            return Err(usage_with(
                UsageReason::DuplicateOption {
                    option: "--machine",
                },
                selection_envelope(format_envelope(tokens)?),
            ));
        }
        found = Some((index, width));
        index += width;
    }
    let Some((start, width)) = found else {
        return Ok(None);
    };
    let end = (start + width).min(tokens.len());
    let mut taken = tokens.drain(start..end);
    let flag = taken.next().unwrap_or_default();
    let selector = match flag.strip_prefix("--machine=") {
        Some(value) => value.to_owned(),
        None => taken.next().unwrap_or_default(),
    };
    Ok(Some(selector))
}

/// Whether the parsed arguments spelled `option`, alone or with `=`, before any `--` terminator.
/// The grammar already admitted them, so a value can spell an option name only where that value
/// was itself refused.
fn given(arguments: &[String], option: &str) -> bool {
    arguments
        .iter()
        .take_while(|argument| *argument != "--")
        .any(|argument| {
            argument == option
                || argument
                    .strip_prefix(option)
                    .is_some_and(|rest| rest.starts_with('='))
        })
}

/// This is used on both sides. Local administrative commands and streams never
/// acquire remote execution authority merely because a prefix was accepted.
pub(crate) fn admit(request: &Request) -> Option<(OutputFormat, Option<TerminalSendInput>)> {
    let format = match request {
        Request::Query {
            command: QueryCommand::ApiSchema { .. } | QueryCommand::ConfigCheck,
            ..
        } => return None,
        Request::Query { format, .. }
        | Request::TerminalClear { format, .. }
        | Request::ClientQuery { format, .. }
        | Request::Client { format, .. }
        | Request::PanelAgent { format, .. }
        | Request::PanelMetadata { format, .. }
        | Request::WorkspaceMetadata { format, .. }
        | Request::PanelRelocation { format, .. }
        | Request::WorkspaceCreation { format, .. }
        | Request::PanelTerminalCreation { format, .. }
        | Request::Creation { format, .. }
        | Request::Operation { format, .. }
        | Request::WorkspaceGroupClose { format, .. }
        | Request::WorktreeQuery { format, .. }
        | Request::Worktree { format, .. }
        | Request::WindowTitle { format, .. }
        | Request::Notification { format, .. }
        | Request::RuntimeConfiguration { format, .. }
        | Request::AgentManifests { format, .. }
        | Request::AgentStart { format, .. }
        | Request::RuntimeStatus {
            scope: RuntimeStatusScope::Server,
            format,
        } => *format,
        Request::Mutation { command, format } => {
            let input = match command {
                MutationCommand::TerminalSend { input, .. }
                    if matches!(
                        input,
                        TerminalSendInput::File { .. } | TerminalSendInput::Stdin { .. }
                    ) =>
                {
                    Some(input.clone())
                }
                _ => None,
            };
            return Some((*format, input));
        }
        Request::Plugin { command, format } => {
            if matches!(
                command,
                plugins::PluginCommand::Install { .. }
                    | plugins::PluginCommand::Uninstall(_)
                    | plugins::PluginCommand::ConfigDir(_)
            ) {
                return None;
            }
            *format
        }
        _ => return None,
    };
    Some((format, None))
}

#[cfg(test)]
mod tests;
