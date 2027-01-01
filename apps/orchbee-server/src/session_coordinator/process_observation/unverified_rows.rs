//! What the file system says of the rows a sample leaves unverified, since a shared or generic name
//! alone proves no provider.
//!
//! - A runtime's script on POSIX: a package manager installs a JavaScript Agent as a bin link, and
//!   the shebang hands the runtime that link, where npm's Windows shim hands it the package entry.
//!   The runtime reads the file the link resolves to, so that path, read against the process's own
//!   working folder, is the evidence a Windows command line carries.
//! - A native image: an Agent's release archive, as Pi's, holds its program compiled into one file
//!   beside the `package.json` of its package, in whatever folder a person or a version manager
//!   unpacks it. The row then names the image as an install of that package would.
//!
//! A row adopts either only when it proves a provider; every other row stays as the Host reported it.
//! The files are this computer's, so a program only another machine has stays unverified.
//!
//! The paths come from another process, and one on an unresponsive network mount can hold a file
//! system call indefinitely. Only one retained thread reads the file system: a sample waits a short
//! fixed time for its answer and otherwise keeps the Host's row, so one stuck lookup holds that
//! thread alone and never a terminal's routing.
use orchbee_agent_observation_protocol::{
    AgentProcessRecognition as Recognition, AgentUnresolvedProcess, classify_agent_process,
    unverified_native_image, unverified_script_operand,
};
use orchbee_terminal_protocol::{TerminalHostSystem, TerminalProcess, TerminalProcessInfo};
use std::{
    collections::VecDeque,
    io::Read as _,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock, mpsc},
    thread,
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

/// How long a sample waits for one answer. A later one still serves later samples.
pub(super) const ANSWER_WAIT: Duration = Duration::from_millis(25);
/// How long a remembered answer serves its path, so a terminal sampled every few seconds reads a
/// file once.
const ANSWER_LIFETIME: Duration = Duration::from_secs(10);
const REMEMBERED_ANSWERS: usize = 64;
/// The most of a `package.json` that is read for its name.
const MAXIMUM_PACKAGE_BYTES: u64 = 256 * 1024;

/// What a row needs from the file system.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Question {
    /// The file this path resolves to.
    RealPath(PathBuf),
    /// The name the `package.json` in this folder gives its package.
    PackageName(PathBuf),
}

/// The sample with each row the file system proves changed to say so, or `None` when no row changes.
pub(crate) fn resolve_unverified_rows(sample: &TerminalProcessInfo) -> Option<TerminalProcessInfo> {
    static RESOLVER: OnceLock<Option<FileResolver>> = OnceLock::new();
    let resolver = RESOLVER.get_or_init(|| FileResolver::spawn(file_answer));
    resolve_with(resolver.as_ref()?, sample)
}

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
pub(super) fn file_answer(question: &Question) -> Option<String> {
    match question {
        Question::RealPath(path) => file_real_path(path),
        Question::PackageName(folder) => package_name(&folder.join("package.json")),
    }
}

/// The file `path` resolves to, when it is a regular file with a UTF-8 path.
fn file_real_path(path: &Path) -> Option<String> {
    std::fs::canonicalize(path)
        .ok()
        .filter(|real| real.is_file())?
        .into_os_string()
        .into_string()
        .ok()
}

/// The `name` in the regular file `path`, when it is one npm gives a package, so that it adds only
/// the package's own folders to a path.
fn package_name(path: &Path) -> Option<String> {
    if !path.is_file() {
        return None;
    }
    let mut text = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAXIMUM_PACKAGE_BYTES)
        .read_to_end(&mut text)
        .ok()?;
    let package: serde_json::Value = serde_json::from_slice(&text).ok()?;
    let name = package.get("name")?.as_str()?;
    let plain = |part: &str| {
        part.starts_with(|c: char| c.is_ascii_alphanumeric())
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
    };
    let valid = match name.strip_prefix('@') {
        Some(scoped) => scoped
            .split_once('/')
            .is_some_and(|(scope, name)| plain(scope) && plain(name)),
        None => plain(name),
    };
    valid.then(|| name.to_owned())
}

/// Owns the one thread that reads the file system for samples. A caller skips at once while an
/// earlier lookup is unanswered or another caller is waiting, so at most one call is ever stuck.
pub(super) struct FileResolver {
    exchange: Mutex<Exchange>,
}

struct Exchange {
    requests: mpsc::SyncSender<Question>,
    answers: mpsc::Receiver<(Question, Option<String>)>,
    /// A request was sent whose answer has not been received.
    pending: bool,
    remembered: VecDeque<(Question, Option<String>, Instant)>,
}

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

impl Exchange {
    fn remember(&mut self, question: Question, verdict: Option<String>, at: Instant) {
        self.remembered.retain(|(q, ..)| *q != question);
        if self.remembered.len() >= REMEMBERED_ANSWERS {
            self.remembered.pop_front();
        }
        self.remembered.push_back((question, verdict, at));
    }
}

/// The POSIX row's command line with its unverified script operand replaced by the file it resolves
/// to, when that file proves a provider and the line still fits the Host's form and bound.
fn resolved_line(row: &TerminalProcess, resolver: &FileResolver) -> Option<String> {
    if row.host_system()? != TerminalHostSystem::Posix {
        return None;
    }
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

/// The row's unverified native image as an install of the package beside it would name it, when that
/// proves a provider.
fn resolved_image(row: &TerminalProcess, resolver: &FileResolver) -> Option<String> {
    let image = row.image.as_deref()?;
    if !unverified_native_image(image) {
        return None;
    }
    let argv = row.arguments()?;
    let path = Path::new(image);
    let folder = path.parent().filter(|folder| folder.is_absolute())?;
    let package = resolver.answer(&Question::PackageName(folder.to_owned()))?;
    let installed = folder
        .join("node_modules")
        .join(package)
        .join(path.file_name()?)
        .into_os_string()
        .into_string()
        .ok()?;
    proves(&installed, &argv).then_some(installed)
}

/// Whether `image` run with `argv` proves its provider, whatever the arguments ask of it.
fn proves(image: &str, argv: &[String]) -> bool {
    match classify_agent_process(Some(image), Some(argv)) {
        Recognition::Interactive { .. } | Recognition::Noninteractive { .. } => true,
        Recognition::Unresolved { provider, reason } => {
            provider.is_some() && reason == AgentUnresolvedProcess::UnclassifiedArguments
        }
        Recognition::NotAgent | Recognition::RemoteClient => false,
    }
}
