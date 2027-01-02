//! The `--machine` prefix, the program's hidden entries, and the requests a routed packet may run.
use super::grammar::Availability;
use super::{
    AgentStartPlace, ExpectedValue, FailureEnvelope, MutationCommand, OutputFormat, ParseFailure,
    PortCommand, QueryCommand, Request, RuntimeStatusScope, SelectedRequest, TerminalSendInput,
    UsageContext, UsageReason, format_envelope, plugins, scan, selection_envelope, usage_with,
};
use orchbee_release_records::CrossBuildName;

/// The remote helper, which a machine hub of any release runs over `ssh`.
const MACHINE_LINK: CrossBuildName = CrossBuildName {
    current: "--machine-link",
    earlier: "--machine-link-v1",
};

pub(super) fn parse(tokens: Vec<String>) -> Result<SelectedRequest, ParseFailure> {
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
        (
            &["--desktop-pages"],
            Request::DesktopPages,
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
    // A development build's hidden check of the Agent interface actions; no release accepts it.
    if let [flag, target, intent] = tokens.as_slice()
        && flag == "--agent-interface"
        && !orchbee_local_runtime::is_release()
    {
        return Ok(SelectedRequest {
            availability: Availability::Portable,
            format: None,
            request: Request::AgentInterface {
                target: target.clone(),
                intent: intent.clone(),
            },
            session: None,
        });
    }
    let mut arguments = tokens;
    let Some(selector) = take_machine(&mut arguments)? else {
        return scan(arguments);
    };
    // `local` names this computer wherever a machine is named, and places what a command creates
    // on this computer.
    if !crate::machines::names_this_computer(&selector)
        && !super::machines::valid_selector(&selector)
    {
        return Err(usage_with(
            UsageReason::MissingValue {
                context: scan::command_context(&arguments),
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
    let selected =
        scan(arguments.clone()).map_err(|failure| folder_elsewhere(failure, &selector))?;
    placed(selected, selector, &arguments)
}

/// A creation's `--cwd` names a folder on the machine `selector` names, so on another machine
/// than this computer a refused one says what names a folder there: an absolute path on that
/// machine, or `home`.
fn folder_elsewhere(mut failure: ParseFailure, selector: &str) -> ParseFailure {
    if !crate::machines::names_this_computer(selector)
        && let Some(UsageReason::InvalidValue {
            context:
                UsageContext::Path(
                    "agent start" | "tab create" | "panel split" | "panel create-terminal",
                ),
            option: "--cwd",
            expected,
            ..
        }) = &mut failure.usage
        && *expected == ExpectedValue::StartDirectory
    {
        *expected = ExpectedValue::MachineDirectoryPath;
    }
    failure
}

/// `--machine`: what the command creates runs on that machine's node, or on this computer for
/// `local`, in this computer's Session, so `--session` still names this computer's Session. A
/// Workspace, a Tab, a split, a new child terminal and an Agent started in one of these take it,
/// and a list keeps what runs on that machine. No command is forwarded to another computer; any
/// other command runs here with `local` and refuses another machine.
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
        // `--here` types at a prompt that already runs somewhere.
        Request::AgentStart { command, format } => {
            if command.place == AgentStartPlace::Here {
                return Err(usage_with(
                    UsageReason::ConflictingOptions {
                        context: UsageContext::Path("agent start"),
                        first: "--machine",
                        second: "--here",
                    },
                    selection_envelope(Some(*format)),
                ));
            }
            command.machine = Some(selector);
            Ok(selected)
        }
        // A page opens on that machine: its `localhost` is that machine's.
        Request::Browser {
            command: super::BrowserCommand::Open(open),
            ..
        } => {
            open.machine = Some(selector);
            Ok(selected)
        }
        // A port of the Session's computer needs no forward to it.
        Request::Port {
            command: command @ (PortCommand::Forward(_) | PortCommand::Unforward(_)),
            format,
        } if crate::machines::names_this_computer(&selector) => Err(usage_with(
            UsageReason::InvalidValue {
                context: UsageContext::Path(match command {
                    PortCommand::Forward(_) => "port forward",
                    _ => "port unforward",
                }),
                option: "--machine",
                value: selector,
                expected: ExpectedValue::OtherMachine,
            },
            selection_envelope(Some(*format)),
        )),
        // What holds a port or runs in a terminal is read, ended and forwarded on that machine.
        Request::Port {
            command:
                PortCommand::List(super::PortList { machine, .. })
                | PortCommand::Get(super::MachinePort { machine, .. })
                | PortCommand::Stop(super::PortStop { machine, .. })
                | PortCommand::Forward(super::MachinePort { machine, .. })
                | PortCommand::Unforward(super::MachinePort { machine, .. }),
            ..
        }
        | Request::Process {
            command:
                super::ProcessCommand::List(super::ProcessList { machine, .. })
                | super::ProcessCommand::End(super::ProcessEnd { machine, .. }),
            ..
        } => {
            *machine = Some(selector);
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
                    context: scan::command_context(tokens),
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

/// The requests a routed packet may run, with the format and input each takes: a machine hub of an
/// earlier release still forwards a `--machine` command over the link's `route` channel. Local
/// administrative commands and streams never acquire remote execution authority because a route
/// carried them.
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
        | Request::RepositoryList { format, .. }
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
