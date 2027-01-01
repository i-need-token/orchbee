//! Encodes and validates bounded attachment-scoped process samples as compact positional rows,
//! preserving opaque rows, console attachment, unavailable process facts, UTF-16 text limits, and
//! when asked the Host's own launch kind and its evidence for opening the programs again, and reads
//! each row's command line back into its arguments in the form of the Host that wrote it. It does
//! not query the operating system or turn sampled process identity into control authority.

use serde::{Deserialize, Serialize};

use crate::{
    AttachmentId, AttachmentTarget, MessageRole, ProtocolError, ProtocolErrorCode, TerminalId,
    control::{SafeInteger, decode_wire, preflight_json, serialize_wire},
    terminal_fact::canonical_u64,
};

mod posix_command_line;
mod windows_command_line;
pub use posix_command_line::split_posix_command_line;
use windows_command_line::split_windows_command_line;

pub const READ_PROCESS_INFO_KIND: u16 = 79;
pub const MAXIMUM_PROCESS_SAMPLE_ROWS: usize = 256;
pub const MAXIMUM_PROCESS_TEXT_UTF16_UNITS: usize = 4096;
/// A Host keeps the reports of at most this many processes of one Terminal.
pub const MAXIMUM_RESUME_REPORTS: usize = 8;
/// The most words the command of one report holds.
pub const MAXIMUM_RESUME_COMMAND_WORDS: usize = 256;
/// A Host keeps the times of at most this many presses of Enter in one Terminal.
pub const MAXIMUM_ENTER_TIMES: usize = 32;

/// Whether a member shares the Terminal root's console, as the Host observed it.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalProcessConsole {
    /// Attached to the Terminal's console.
    Attached,
    /// Not attached to it: another console, such as one opened by `start`, or a GUI-subsystem
    /// program, which never reports a console host.
    Detached,
    /// A console program without any console, such as one started with `DETACHED_PROCESS`.
    None,
    /// Not observable, including every opaque row and a sample whose root has exited.
    Unknown,
}

/// How the Host launched the Terminal root, from its own launch record rather than a command
/// line. A name this release does not know reads as [`Self::Other`], another program's terminal; a
/// release before 0.1.0-beta.36 refuses one, so a sender names [`Self::ManagedFish`] only to a peer
/// that negotiated `managed-fish`.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalLaunchKind {
    /// PowerShell given the managed startup, which marks its own prompt.
    ManagedPowershell,
    /// An interactive cmd given prompt marks.
    Cmd,
    /// zsh given the managed startup, which marks its own prompt and commands and runs an Agent
    /// start as its first command.
    ManagedZsh,
    /// bash given the managed startup, with the same marks and first command as managed zsh.
    ManagedBash,
    /// fish given the managed startup, with the same marks and first command as managed zsh.
    ManagedFish,
    #[serde(other)]
    Other,
}

/// One live Job member. A row without `image` is opaque: the member denied limited query
/// rights, so only its identity and parent are known. Consumers never treat it as absent.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalProcess {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub creation_time: u64,
    pub console: TerminalProcessConsole,
    pub image: Option<String>,
    pub command_line: Option<String>,
    pub current_directory: Option<String>,
}

/// The kind of system a Terminal Host samples, which decides how it writes a command line.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TerminalHostSystem {
    /// Reports each process's own command line.
    Windows,
    /// Reports the argument vector, quoted for a POSIX shell.
    Posix,
}

impl TerminalProcessInfo {
    /// The processes beside the shell at the root. A fork of it, such as the workers of
    /// Powerlevel10k, is the shell once more: what it runs is a process of its own here.
    pub fn beside_shell(&self) -> impl Iterator<Item = &TerminalProcess> {
        let root = (self.processes.iter()).find(|process| process.pid == self.root_pid);
        let same = move |process: &TerminalProcess| {
            process.command_line.is_some()
                && root.is_some_and(|root| {
                    (&process.image, &process.command_line) == (&root.image, &root.command_line)
                })
        };
        (self.processes.iter())
            .filter(move |process| process.pid != self.root_pid && !same(process))
    }
}

impl TerminalProcess {
    /// The system this process runs on, which its image path tells: a POSIX path starts with `/`,
    /// a Windows one with a drive or `\\`. An opaque row has none. The reader's own system never
    /// decides, since a terminal can run on another machine.
    #[must_use]
    pub fn host_system(&self) -> Option<TerminalHostSystem> {
        self.image.as_deref().map(image_system)
    }

    /// The arguments its Host reported, or `None` for an opaque row, a blank line, one beyond the
    /// Host's bound, or one its Host could not have written.
    #[must_use]
    pub fn arguments(&self) -> Option<Vec<String>> {
        process_arguments(self.image.as_deref(), self.command_line.as_deref())
    }
}

fn image_system(image: &str) -> TerminalHostSystem {
    if image.starts_with('/') {
        TerminalHostSystem::Posix
    } else {
        TerminalHostSystem::Windows
    }
}

/// The arguments of a process whose Host reported `image` and `command_line`, under the rules of
/// [`TerminalProcess::arguments`].
#[must_use]
pub fn process_arguments(image: Option<&str>, command_line: Option<&str>) -> Option<Vec<String>> {
    let line = command_line.filter(|line| {
        !line.contains('\0') && line.encode_utf16().count() <= MAXIMUM_PROCESS_TEXT_UTF16_UNITS
    })?;
    match image_system(image?) {
        TerminalHostSystem::Windows => split_windows_command_line(line),
        TerminalHostSystem::Posix => split_posix_command_line(line),
    }
}

/// What a live process of the Terminal said with the Program Resume Protocol (OSC 7577), proven
/// with the Terminal's own token: how to come back to where it is now. It is the program's word, not
/// a command to run.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalResumeReport {
    pub pid: u32,
    /// None when the process shows nothing to come back to.
    pub command: Option<TerminalResumeCommand>,
}

/// The command a program names for coming back.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalResumeCommand {
    /// The program, by name or by an absolute path of its own system, and its arguments.
    pub arguments: Vec<String>,
    /// The directory the command has to start in, when it names one.
    pub directory: Option<String>,
}

/// What tells how the programs of a Terminal come back to what they show.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct TerminalResumeEvidence {
    /// What its live processes said about coming back.
    pub reports: Vec<TerminalResumeReport>,
    /// When Enter was pressed in it last, in Unix milliseconds and in that order.
    pub enter_times: Vec<u64>,
}

/// A sequential observation of a retained Windows Job, not foreground authority.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalProcessInfo {
    pub attachment_id: AttachmentId,
    pub terminal_id: TerminalId,
    /// Present only when the request asked for it with `include_launch_kind`.
    pub launch_kind: Option<TerminalLaunchKind>,
    pub root_pid: u32,
    pub processes: Vec<TerminalProcess>,
    /// Empty unless the request asked for it with `include_resume_evidence`.
    pub resume_evidence: TerminalResumeEvidence,
}

/// A process sample request. Without `include_launch_kind` and `include_resume_evidence` the
/// response keeps the shape that predates each.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ReadProcessInfo {
    pub target: AttachmentTarget,
    pub include_launch_kind: bool,
    /// Only for a Host that negotiated `resume-evidence`.
    pub include_resume_evidence: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ProcessInfoControl {
    ReadProcessInfo(ReadProcessInfo),
    ProcessInfo(TerminalProcessInfo),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EncodedProcessInfoControl {
    pub kind: u16,
    pub role: MessageRole,
    pub payload: Vec<u8>,
}

pub fn decode_process_info_control(
    kind: u16,
    role: MessageRole,
    payload: &[u8],
) -> Result<ProcessInfoControl, ProtocolError> {
    preflight_json(payload)?;
    if kind != READ_PROCESS_INFO_KIND {
        return Err(invalid("message kind does not select process information"));
    }
    match role {
        MessageRole::Request => {
            let wire: ReadWire = decode_wire(payload)?;
            Ok(ProcessInfoControl::ReadProcessInfo(ReadProcessInfo {
                target: AttachmentTarget {
                    attachment_id: AttachmentId::parse(&wire.attachment_id)
                        .map_err(|_| invalid("process attachment identity is invalid"))?,
                },
                include_launch_kind: wire.include_launch_kind.unwrap_or(false),
                include_resume_evidence: wire.include_resume_evidence.unwrap_or(false),
            }))
        }
        MessageRole::Response => {
            let wire: InfoWire = decode_wire(payload)?;
            if wire.kind != "windows-job" || wire.processes.len() > MAXIMUM_PROCESS_SAMPLE_ROWS {
                return Err(invalid("process sample kind or row bound is invalid"));
            }
            let value = TerminalProcessInfo {
                attachment_id: AttachmentId::parse(&wire.attachment_id)
                    .map_err(|_| invalid("process attachment identity is invalid"))?,
                terminal_id: TerminalId::parse(&wire.terminal_id)
                    .map_err(|_| invalid("process terminal identity is invalid"))?,
                launch_kind: wire.launch_kind,
                root_pid: pid(wire.root_pid)?,
                processes: wire
                    .processes
                    .into_iter()
                    .map(from_wire)
                    .collect::<Result<_, _>>()?,
                resume_evidence: TerminalResumeEvidence {
                    reports: filled(wire.resume_reports)?
                        .into_iter()
                        .map(report_from_wire)
                        .collect::<Result<_, _>>()?,
                    enter_times: filled(wire.enter_times)?
                        .into_iter()
                        .map(SafeInteger::get)
                        .collect(),
                },
            };
            validate(&value)?;
            Ok(ProcessInfoControl::ProcessInfo(value))
        }
        MessageRole::Event => Err(invalid("process information is never an event")),
    }
}

pub fn encode_process_info_control(
    value: &ProcessInfoControl,
) -> Result<EncodedProcessInfoControl, ProtocolError> {
    let (role, payload) = match value {
        ProcessInfoControl::ReadProcessInfo(read) => (
            MessageRole::Request,
            serialize_wire(&ReadWire {
                attachment_id: read.target.attachment_id.to_text(),
                include_launch_kind: read.include_launch_kind.then_some(true),
                include_resume_evidence: read.include_resume_evidence.then_some(true),
            })?,
        ),
        ProcessInfoControl::ProcessInfo(info) => {
            validate(info)?;
            let wire = InfoWire {
                attachment_id: info.attachment_id.to_text(),
                terminal_id: info.terminal_id.to_text(),
                kind: "windows-job".into(),
                launch_kind: info.launch_kind,
                root_pid: SafeInteger::new(u64::from(info.root_pid)),
                processes: info.processes.iter().map(to_wire).collect(),
                resume_reports: (!info.resume_evidence.reports.is_empty()).then(|| {
                    (info.resume_evidence.reports.iter())
                        .map(report_to_wire)
                        .collect()
                }),
                enter_times: (!info.resume_evidence.enter_times.is_empty()).then(|| {
                    (info.resume_evidence.enter_times.iter())
                        .map(|time| SafeInteger::new(*time))
                        .collect()
                }),
            };
            (MessageRole::Response, serialize_wire(&wire)?)
        }
    };
    Ok(EncodedProcessInfoControl {
        kind: READ_PROCESS_INFO_KIND,
        role,
        payload,
    })
}

/// `includeLaunchKind` and `includeResumeEvidence` are written only when true, so a request that does
/// not ask keeps its earlier bytes; a reader accepts an explicit `false`.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReadWire {
    attachment_id: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    include_launch_kind: Option<bool>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    include_resume_evidence: Option<bool>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct InfoWire {
    attachment_id: String,
    terminal_id: String,
    kind: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    launch_kind: Option<TerminalLaunchKind>,
    root_pid: SafeInteger,
    processes: Vec<ProcessWire>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    resume_reports: Option<Vec<ResumeWire>>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    enter_times: Option<Vec<SafeInteger>>,
}

/// The members of a list that is left out when it has none.
fn filled<T>(list: Option<Vec<T>>) -> Result<Vec<T>, ProtocolError> {
    match list {
        Some(list) if list.is_empty() => Err(invalid("an empty list is left out")),
        list => Ok(list.unwrap_or_default()),
    }
}

/// Without `arguments` the process shows nothing to come back to.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ResumeWire {
    pid: SafeInteger,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    arguments: Option<Vec<String>>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    directory: Option<String>,
}

/// `[pid, parentPid, creationTime, console, image, commandLine, currentDirectory]`; a JSON
/// array of any other length is rejected.
#[derive(Deserialize, Serialize)]
struct ProcessWire(
    SafeInteger,
    Option<SafeInteger>,
    String,
    TerminalProcessConsole,
    Option<String>,
    Option<String>,
    Option<String>,
);

/// An absent optional member is `None`; a present one, including `null`, must hold a value.
fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn from_wire(wire: ProcessWire) -> Result<TerminalProcess, ProtocolError> {
    let ProcessWire(pid_value, parent_pid, creation_time, console, image, command, directory) =
        wire;
    Ok(TerminalProcess {
        pid: pid(pid_value)?,
        parent_pid: parent_pid.map(pid).transpose()?,
        creation_time: canonical_u64(&creation_time)?,
        console,
        image,
        command_line: command,
        current_directory: directory,
    })
}

fn to_wire(value: &TerminalProcess) -> ProcessWire {
    ProcessWire(
        SafeInteger::new(u64::from(value.pid)),
        value.parent_pid.map(|pid| SafeInteger::new(u64::from(pid))),
        value.creation_time.to_string(),
        value.console,
        value.image.clone(),
        value.command_line.clone(),
        value.current_directory.clone(),
    )
}

fn report_from_wire(wire: ResumeWire) -> Result<TerminalResumeReport, ProtocolError> {
    let command = match (wire.arguments, wire.directory) {
        (Some(arguments), directory) => Some(TerminalResumeCommand {
            arguments,
            directory,
        }),
        (None, None) => None,
        (None, Some(_)) => return Err(invalid("a resume directory belongs to a command")),
    };
    Ok(TerminalResumeReport {
        pid: pid(wire.pid)?,
        command,
    })
}

fn report_to_wire(value: &TerminalResumeReport) -> ResumeWire {
    let command = value.command.as_ref();
    ResumeWire {
        pid: SafeInteger::new(u64::from(value.pid)),
        arguments: command.map(|command| command.arguments.clone()),
        directory: command.and_then(|command| command.directory.clone()),
    }
}

fn validate(value: &TerminalProcessInfo) -> Result<(), ProtocolError> {
    if value.root_pid == 0 || value.processes.len() > MAXIMUM_PROCESS_SAMPLE_ROWS {
        return Err(invalid("invalid root PID or process count"));
    }
    let mut previous = 0;
    for row in &value.processes {
        if row.pid <= previous || row.parent_pid == Some(0) || row.creation_time == 0 {
            return Err(invalid(
                "process rows must have positive identities and strictly increasing PIDs",
            ));
        }
        previous = row.pid;
        for text in [&row.image, &row.command_line, &row.current_directory]
            .into_iter()
            .flatten()
        {
            if text.contains('\0') || text.encode_utf16().count() > MAXIMUM_PROCESS_TEXT_UTF16_UNITS
            {
                return Err(invalid(
                    "process text contains NUL or exceeds its UTF-16 bound",
                ));
            }
        }
    }
    let evidence = &value.resume_evidence;
    if evidence.enter_times.len() > MAXIMUM_ENTER_TIMES || evidence.enter_times.contains(&0) {
        return Err(invalid("the times of Enter are positive and bounded"));
    }
    validate_reports(&evidence.reports)
}

fn validate_reports(reports: &[TerminalResumeReport]) -> Result<(), ProtocolError> {
    if reports.len() > MAXIMUM_RESUME_REPORTS {
        return Err(invalid("too many resume reports"));
    }
    for (index, report) in reports.iter().enumerate() {
        if report.pid == 0 || reports[..index].iter().any(|other| other.pid == report.pid) {
            return Err(invalid("a resume report names one process of its own"));
        }
        let Some(command) = &report.command else {
            continue;
        };
        let words = command.arguments.iter().chain(&command.directory);
        if command.arguments.first().is_none_or(String::is_empty)
            || command.arguments.len() > MAXIMUM_RESUME_COMMAND_WORDS
            || words.into_iter().any(|word| word.contains('\0'))
        {
            return Err(invalid("a resume command names its program and is bounded"));
        }
    }
    Ok(())
}

fn pid(value: SafeInteger) -> Result<u32, ProtocolError> {
    u32::try_from(value.get())
        .ok()
        .filter(|value| *value > 0)
        .ok_or_else(|| invalid("process PID must be a positive uint32"))
}

const fn invalid(message: &'static str) -> ProtocolError {
    ProtocolError::new(ProtocolErrorCode::InvalidField, message)
}
