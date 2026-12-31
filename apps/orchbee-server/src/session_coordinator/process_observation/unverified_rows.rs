//! What the file system says of the rows a POSIX sample leaves unverified, since a shared or generic
//! name alone proves no provider.
//!
//! - A runtime's script: a package manager installs a JavaScript Agent on POSIX as a bin link, and
//!   the shebang hands the runtime that link, where npm's Windows shim hands it the package entry.
//!   The runtime reads the file the link resolves to, so that path, read against the process's own
//!   working folder, is the evidence a Windows command line carries.
//! - A native image: an Agent's release archive, as Pi's, holds its program compiled into one file
//!   beside the `package.json` of its package, in whatever folder the person or a version manager
//!   unpacks it. The row then names the image as that package's own install would.
//!
//! A row adopts either only when it proves a provider; every other row, and every Windows row, stays
//! as the Host reported it.
//!
//! The paths come from another process, and one on an unresponsive network mount can hold a file
//! system call indefinitely. Only one retained thread reads the file system: a sample waits a short
//! fixed time for its answer and otherwise keeps the Host's row, so one stuck lookup holds that
//! thread alone and never a terminal's routing.
#[cfg(not(windows))]
use orchbee_agent_observation_protocol::{
    AgentProcessRecognition as Recognition, AgentUnresolvedProcess, classify_agent_process,
    unverified_native_image, unverified_script_operand,
};
#[cfg(not(windows))]
use orchbee_terminal_protocol::TerminalProcess;
use orchbee_terminal_protocol::TerminalProcessInfo;
#[cfg(not(windows))]
use std::{
    collections::VecDeque,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock, mpsc},
    thread,
    time::{Duration, Instant},
};

/// How long a sample waits for one answer. A later one still serves later samples.
#[cfg(not(windows))]
pub(super) const ANSWER_WAIT: Duration = Duration::from_millis(25);
/// How long a remembered answer serves its path, so a terminal sampled every few seconds reads a
/// link once.
#[cfg(not(windows))]
const ANSWER_LIFETIME: Duration = Duration::from_secs(10);
#[cfg(not(windows))]
const REMEMBERED_ANSWERS: usize = 64;
/// The most of a `package.json` that is read for its name.
#[cfg(not(windows))]
const MAXIMUM_PACKAGE_BYTES: u64 = 256 * 1024;

/// What a row needs from the file system.
#[cfg(not(windows))]
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Question {
    /// The file this path resolves to.
    RealPath(PathBuf),
    /// The name the `package.json` in this folder gives its package.
    PackageName(PathBuf),
}

/// The sample with each row that the file system proves changed to say so, or `None` when no row
/// changes.
#[cfg(not(windows))]
pub(crate) fn resolve_unverified_rows(sample: &TerminalProcessInfo) -> Option<TerminalProcessInfo> {
    static RESOLVER: OnceLock<Option<FileResolver>> = OnceLock::new();
    let resolver = RESOLVER.get_or_init(|| FileResolver::spawn(file_answer));
    resolve_with(resolver.as_ref()?, sample)
}

/// A Windows Host's command line already names the file a runtime runs, and images are not looked up
/// there, so no row changes.
#[cfg(windows)]
pub(crate) fn resolve_unverified_rows(
    _sample: &TerminalProcessInfo,
) -> Option<TerminalProcessInfo> {
    None
}

#[cfg(not(windows))]
pub(super) fn resolve_with(
    resolver: &FileResolver,
    sample: &TerminalProcessInfo,
) -> Option<TerminalProcessInfo> {
    let mut resolved: Option<TerminalProcessInfo> = None;
    for (index, row) in sample.processes.iter().enumerate() {
        if let Some(line) = resolved_line(row, resolver) {
            resolved.get_or_insert_with(|| sample.clone()).processes[index].command_line =
                Some(line);
        } else if let Some(image) = resolved_image(row, resolver) {
            resolved.get_or_insert_with(|| sample.clone()).processes[index].image = Some(image);
        }
    }
    resolved
}

/// The file system's answer to `question`.
#[cfg(not(windows))]
pub(super) fn file_answer(question: &Question) -> Option<String> {
    match question {
        Question::RealPath(path) => file_real_path(path),
        Question::PackageName(folder) => package_name(&folder.join("package.json")),
    }
}

/// The `name` in the regular file `path`, when an npm package can have it.
#[cfg(not(windows))]
fn package_name(path: &Path) -> Option<String> {
    use std::io::Read as _;
    std::fs::metadata(path)
        .ok()
        .filter(std::fs::Metadata::is_file)?;
    let mut text = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAXIMUM_PACKAGE_BYTES)
        .read_to_end(&mut text)
        .ok()?;
    let package: serde_json::Value = serde_json::from_slice(&text).ok()?;
    let name = package.get("name")?.as_str()?;
    let part = |part: &str| {
        !part.is_empty()
            && !part.starts_with('.')
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.~".contains(c))
    };
    let plain = match name.strip_prefix('@') {
        Some(scoped) => scoped
            .split_once('/')
            .is_some_and(|(scope, name)| part(scope) && part(name)),
        None => part(name),
    };
    plain.then(|| name.to_owned())
}

/// The file `path` resolves to, when it is a regular file with a UTF-8 path.
#[cfg(not(windows))]
fn file_real_path(path: &Path) -> Option<String> {
    std::fs::canonicalize(path)
        .ok()
        .filter(|real| real.is_file())?
        .into_os_string()
        .into_string()
        .ok()
}

/// Owns the one thread that reads the file system for samples. A caller skips at once while an
/// earlier lookup is unanswered or another caller is waiting, so at most one call is ever stuck.
#[cfg(not(windows))]
pub(super) struct FileResolver {
    exchange: Mutex<Exchange>,
}

#[cfg(not(windows))]
struct Exchange {
    requests: mpsc::SyncSender<Question>,
    answers: mpsc::Receiver<(Question, Option<String>)>,
    /// A request was sent whose answer has not been received.
    pending: bool,
    remembered: VecDeque<(Question, Option<String>, Instant)>,
}

#[cfg(not(windows))]
impl FileResolver {
    /// `None` when the thread cannot start; samples then keep the Host's rows.
    pub(super) fn spawn(
        mut lookup: impl FnMut(&Question) -> Option<String> + Send + 'static,
    ) -> Option<Self> {
        let (requests, received) = mpsc::sync_channel::<Question>(1);
        let (answer, answers) = mpsc::sync_channel(1);
        thread::Builder::new()
            .name("orchbee-unverified-rows".into())
            .spawn(move || {
                // Ends once its owner drops the request sender.
                while let Ok(question) = received.recv() {
                    let verdict = lookup(&question);
                    if answer.send((question, verdict)).is_err() {
                        return;
                    }
                }
            })
            .ok()?;
        Some(Self {
            exchange: Mutex::new(Exchange {
                requests,
                answers,
                pending: false,
                remembered: VecDeque::new(),
            }),
        })
    }

    /// The lookup's answer to `question`, or `None` when none arrives within [`ANSWER_WAIT`].
    fn answer(&self, question: &Question) -> Option<String> {
        let Ok(mut exchange) = self.exchange.try_lock() else {
            return None;
        };
        let now = Instant::now();
        exchange
            .remembered
            .retain(|(_, _, at)| now.saturating_duration_since(*at) < ANSWER_LIFETIME);
        if let Some((_, verdict, _)) = exchange.remembered.iter().find(|(q, ..)| q == question) {
            return verdict.clone();
        }
        if exchange.pending {
            let Ok((answered, verdict)) = exchange.answers.try_recv() else {
                return None;
            };
            exchange.pending = false;
            exchange.remember(answered.clone(), verdict.clone(), now);
            if answered == *question {
                return verdict;
            }
        }
        exchange.requests.try_send(question.clone()).ok()?;
        exchange.pending = true;
        let (answered, verdict) = exchange.answers.recv_timeout(ANSWER_WAIT).ok()?;
        exchange.pending = false;
        exchange.remember(answered.clone(), verdict.clone(), Instant::now());
        (answered == *question).then_some(verdict).flatten()
    }
}

#[cfg(not(windows))]
impl Exchange {
    fn remember(&mut self, question: Question, verdict: Option<String>, at: Instant) {
        self.remembered.retain(|(q, ..)| *q != question);
        if self.remembered.len() >= REMEMBERED_ANSWERS {
            self.remembered.pop_front();
        }
        self.remembered.push_back((question, verdict, at));
    }
}

/// The row's command line with its unverified script operand replaced by the file it resolves to,
/// when that file proves a provider and the line still fits the Host's form and bound.
#[cfg(not(windows))]
fn resolved_line(row: &TerminalProcess, resolver: &FileResolver) -> Option<String> {
    let image = row.image.as_deref()?;
    let mut argv = row.arguments()?;
    let index = unverified_script_operand(Some(image), Some(&argv))?;
    let operand = Path::new(&argv[index]);
    let path = if operand.is_absolute() {
        operand.to_owned()
    } else {
        let directory = Path::new(row.current_directory.as_deref()?);
        if !directory.is_absolute() {
            return None;
        }
        directory.join(operand)
    };
    argv[index] = resolver.answer(&Question::RealPath(path))?;
    if !proves(image, &argv) {
        return None;
    }
    let line = super::host_conventions::line(&argv)?;
    (orchbee_terminal_protocol::split_posix_command_line(&line).as_ref() == Some(&argv))
        .then_some(line)
}

/// The row's unverified native image under the folder that npm gives the package beside it, when
/// that proves a provider.
#[cfg(not(windows))]
fn resolved_image(row: &TerminalProcess, resolver: &FileResolver) -> Option<String> {
    let image = row.image.as_deref()?;
    if !unverified_native_image(image) {
        return None;
    }
    let argv = row.arguments()?;
    let path = Path::new(image);
    let (folder, name) = (path.parent()?, path.file_name()?);
    if !folder.is_absolute() {
        return None;
    }
    let package = resolver.answer(&Question::PackageName(folder.to_owned()))?;
    let packaged = folder.join("node_modules").join(package).join(name);
    let packaged = packaged.into_os_string().into_string().ok()?;
    proves(&packaged, &argv).then_some(packaged)
}

/// Whether `image` run with `argv` proves its provider, whatever the arguments ask of it.
#[cfg(not(windows))]
fn proves(image: &str, argv: &[String]) -> bool {
    match classify_agent_process(Some(image), Some(argv)) {
        Recognition::Interactive { .. } | Recognition::Noninteractive { .. } => true,
        Recognition::Unresolved { provider, reason } => {
            provider.is_some() && reason == AgentUnresolvedProcess::UnclassifiedArguments
        }
        Recognition::NotAgent | Recognition::RemoteClient => false,
    }
}
