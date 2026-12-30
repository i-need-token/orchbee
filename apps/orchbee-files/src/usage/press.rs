//! What a press on "refresh" does, and the clock of a window while an Agent is open that was told
//! nothing new for a while: one question of the Agent's own command to the provider, how much the
//! account it is signed in to may still use. It is the person's own program, typed into their own
//! shell, so the provider meets the program it meets in their terminal.
//!
//! Nothing here starts one by itself. Programs that asked several at once, or with runs they cut
//! short, are what cost people their sign-ins. So each folder of an Agent has one run at a time,
//! whichever window or Session asked, some time lies between two, and a run whose answer comes too
//! late for the window goes on to its end.
//!
//! The person's alias or function of the program's name comes first, as in their terminal. Some add
//! an option there that does not go with the question; then the program itself is asked. Antigravity
//! is asked in a folder of ours, where that brings an answer (`apart`). What answered is noted, so
//! that the next question takes a single run.

use std::{
    ffi::OsStr,
    fs, io,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use orchbee_agent_records::usage::{Limits, OwnCommand, Said, UsageAgent, apart};
use orchbee_files_protocol::{UsageAsker, UsageRefusal};
use orchbee_local_runtime::{
    CommandFailure, DataRoot, LogLevel, LogValue, PrivateCache, Questions, TypedCommand,
    TypedOutput, log_event,
};
use serde::{Deserialize, Serialize};

use super::stamp::{digest, now};

#[cfg(test)]
mod tests;

/// To tell its version or how it is signed in, a program asks nobody and is done in a moment. Should
/// it renew the sign-in then, that may take the better part of a minute.
const LOCAL: Duration = Duration::from_secs(60);
/// A question that lasts this long hangs.
const HANGS: Duration = Duration::from_secs(10 * 60);
const MINUTE: u64 = 60_000;
/// How long lies between the starts of two runs, in milliseconds. An open window of Codex asks as
/// often itself, and for that long Claude Code repeats its last answer without asking.
const PAUSE: u64 = MINUTE;
/// How long a provider that was asked too often is left alone, in milliseconds.
const LEFT_ALONE: u64 = 60 * MINUTE;
const MAXIMUM_NOTE: usize = 256;

/// Why a question brought nothing.
#[derive(Clone, Copy, Debug)]
pub(super) struct Refusal {
    pub(super) reason: UsageRefusal,
    /// When the next one may ask, in Unix milliseconds.
    pub(super) until: Option<u64>,
}

impl From<UsageRefusal> for Refusal {
    fn from(reason: UsageRefusal) -> Self {
        Self {
            reason,
            until: None,
        }
    }
}

impl Refusal {
    /// That of an `agent` which failed at `step`, which the log tells.
    fn failed(agent: UsageAgent, step: &'static str) -> Self {
        let fields = [("agent", agent.id()), ("step", step)];
        let fields = fields.map(|(name, value)| (name, LogValue::Token(value)));
        log_event(LogLevel::Warning, "usage-ask-failed", &fields);
        UsageRefusal::Failed.into()
    }

    fn outdated(agent: UsageAgent) -> Self {
        Self {
            reason: UsageRefusal::Outdated,
            ..Self::failed(agent, "version")
        }
    }

    fn too_soon(until: Option<u64>) -> Self {
        Self {
            reason: UsageRefusal::TooSoon,
            until,
        }
    }
}

/// What is known of an account from one question to the next.
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(default)]
struct Note {
    /// Before that time nobody asks again, in Unix milliseconds.
    until: u64,
    /// The way to ask by, as the last question found it. Without one the Agent's version and sign-in
    /// are looked at first, which takes a shell of its own for each and most of the time.
    way: Option<Way>,
}

/// How an account is asked.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default)]
struct Way {
    /// By the program itself, past the person's alias or function of its name.
    itself: bool,
    /// In the person's own folder, though the Agent is one that can be asked in another.
    own: bool,
}

/// Asks what the account that `agent` is signed in to in its folder `home` may still use; `named` is
/// that folder by the path the Agent has for it. What is noted of it lies in the data `root`.
pub(super) fn ask(
    agent: UsageAgent,
    home: &str,
    named: &Path,
    root: &DataRoot,
    by: UsageAsker,
) -> Result<Vec<Limits>, Refusal> {
    let command = agent.own_command().ok_or(UsageRefusal::Failed)?;
    let failed = |step| Refusal::failed(agent, step);
    let notes = root.usage();
    let name = format!(
        "ask-{}",
        digest(format!("{} {home}", agent.id()).as_bytes())
    );
    // It is held until the run ended.
    let mut held = match PrivateCache::acquire(&notes, &name) {
        Ok(held) => held,
        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
            let noted = PrivateCache::read_existing(&notes, &name, MAXIMUM_NOTE);
            let noted = noted.ok().flatten().map(|noted| Note::read(&noted).until);
            return Err(Refusal::too_soon(noted));
        }
        Err(_) => return Err(failed("note")),
    };
    let noted = held.read(&name, MAXIMUM_NOTE).map_err(|_| failed("note"))?;
    let noted = noted.map_or_else(Note::default, |noted| Note::read(&noted));
    // One further away was noted before the clock was set back.
    if (now() + 1..=now() + LEFT_ALONE).contains(&noted.until) {
        return Err(Refusal::too_soon(Some(noted.until)));
    }
    let mut keep = |until, way| {
        let note = serde_json::to_vec(&Note { until, way }).unwrap_or_default();
        held.replace(&name, &note).map_err(|_| failed("note"))
    };
    let mut asking = Asking {
        agent,
        command,
        named,
        empty: root.asked_limits(),
        ours: root.asked_antigravity(),
        way: noted.way.unwrap_or_default(),
    };
    PrivateCache::prepare(&asking.empty).map_err(|_| failed("folder"))?;
    if noted.way.is_none() {
        asking.fit()?;
    }
    let (said, until) = loop {
        if by == UsageAsker::Clock && asking.starts_programs() {
            // A press may follow at once.
            keep(0, Some(asking.way))?;
            return Err(UsageRefusal::PersonOnly.into());
        }
        let until = now() + PAUSE;
        keep(until, noted.way)?;
        let (said, other) = asking.question()?;
        match other {
            Some(way) => asking.way = way,
            None if said == Said::TooOften => break (said, now() + LEFT_ALONE),
            None => break (said, until),
        }
    };
    let answered = matches!(said, Said::Limits(_) | Said::TooOften);
    keep(until, answered.then_some(asking.way))?;
    if !answered && noted.way.is_some() {
        // It tells why the Agent does not answer again.
        asking.fit()?;
    }
    let refusal = match said {
        Said::Limits(limits) => return Ok(limits),
        Said::SignedOut => UsageRefusal::SignedOut.into(),
        Said::NoPlan => UsageRefusal::NoPlan.into(),
        Said::TooOften => failed("too-often"),
        Said::Outdated => Refusal::outdated(agent),
        Said::Nothing => failed("question"),
    };
    Err(Refusal {
        until: Some(until),
        ..refusal
    })
}

/// One question to an Agent, with all it takes.
struct Asking<'a> {
    agent: UsageAgent,
    command: OwnCommand,
    /// The Agent's folder by its own path.
    named: &'a Path,
    /// Where the command runs, with nothing for an Agent to read.
    empty: PathBuf,
    /// Where an Agent works that is not asked in the person's own folder.
    ours: PathBuf,
    way: Way,
}

impl Asking<'_> {
    /// Whether the Agent can be asked at all, by its version and by how it is signed in.
    fn fit(&mut self) -> Result<(), Refusal> {
        let agent = self.agent;
        if let Some(since) = self.command.since {
            let recent = |printed: &str| OwnCommand::is_since(printed, since);
            let version = self.local(&["--version"], recent);
            let version = version.ok_or_else(|| Refusal::failed(agent, "program"))?;
            if !recent(&version) {
                return Err(Refusal::outdated(agent));
            }
        }
        let Some(sign_in) = self.command.sign_in else {
            return Ok(());
        };
        let named = self.named;
        let signed_in = |printed: &str| OwnCommand::signed_in(printed, named);
        let status = self.local(sign_in, |printed| signed_in(printed) != Err(Said::Nothing));
        signed_in(&status.unwrap_or_default()).map_err(|said| match said {
            Said::SignedOut => UsageRefusal::SignedOut.into(),
            Said::NoPlan => UsageRefusal::NoPlan.into(),
            Said::Limits(_) | Said::TooOften | Said::Outdated | Said::Nothing => {
                Refusal::failed(agent, "sign-in")
            }
        })
    }

    /// What the program prints of itself, without a word to the provider. Where that does not `tell`
    /// since the person's wrapper had it fail, the program itself is asked, now and from now on.
    fn local(&mut self, arguments: &[&str], tells: impl Fn(&str) -> bool) -> Option<String> {
        let mut ran = self.run(arguments, None, LOCAL)?;
        if !tells(&ran.printed) && failed_wrapped(&ran) {
            self.way.itself = true;
            ran = self.run(arguments, None, LOCAL)?;
        }
        Some(ran.printed)
    }

    /// Whether the question would start programs that the person set up for the Agent.
    fn starts_programs(&self) -> bool {
        self.agent == UsageAgent::Antigravity && self.way.own && apart::starts_programs(self.named)
    }

    /// Asks the provider. With what it says comes another way to ask by, where this one was in vain.
    fn question(&self) -> Result<(Said, Option<Way>), Refusal> {
        let failed = || Refusal::failed(self.agent, "folder");
        let in_ours = self.agent == UsageAgent::Antigravity && !self.way.own;
        let mut arguments = Vec::new();
        if in_ours {
            PrivateCache::prepare(&self.ours).map_err(|_| failed())?;
            // Of its runs the last one's log is enough.
            let log = self.ours.join("agy.log");
            let _absent = fs::remove_file(&log);
            arguments = apart::arguments(&self.ours, &log, self.named).ok_or_else(failed)?;
        }
        let arguments = arguments.iter().map(String::as_str);
        let arguments: Vec<_> = arguments
            .chain(self.command.question.iter().copied())
            .collect();
        let Some(ran) = self.run(&arguments, self.command.questions, HANGS) else {
            return Ok((Said::Nothing, None));
        };
        let said = self.command.answer(&ran.printed, &ran.complained, now());
        let other = self.way.other(&said, &ran, in_ours);
        Ok((said, other))
    }

    /// One run of the program by the way that is taken. None where the shell did not find it.
    fn run(
        &self,
        arguments: &[&str],
        questions: Option<Questions<'_>>,
        lasts: Duration,
    ) -> Option<TypedOutput> {
        let variables = self.command.variables.iter();
        let variables = variables.map(|(name, value)| (*name, Some(OsStr::new(*value))));
        let variables: Vec<_> = variables.chain(folder_of(self.agent, self.named)).collect();
        let typed = TypedCommand {
            name: self.command.program,
            itself: self.way.itself,
            arguments,
            variables: &variables,
            folder: Some(&self.empty),
            questions,
        };
        typed.run(Instant::now() + lasts, || Ok(false))
    }
}

impl Note {
    /// The note `noted`, or an empty one where it is none.
    fn read(noted: &[u8]) -> Self {
        serde_json::from_slice(noted).unwrap_or_default()
    }
}

impl Way {
    /// The way to ask by once a run by this one, `in_ours` where it worked in a folder of ours, was in
    /// vain as it `ran` and `said`. None where that has another reason.
    fn other(self, said: &Said, ran: &TypedOutput, in_ours: bool) -> Option<Self> {
        // Some computers keep the sign-in in the person's folder.
        let own = || *said == Said::SignedOut || apart::refused(ran.exit_code, &ran.complained);
        if in_ours && own() {
            Some(Self { own: true, ..self })
        } else if *said == Said::Nothing && failed_wrapped(ran) {
            Some(Self {
                itself: true,
                ..self
            })
        } else {
            None
        }
    }
}

/// Whether the person's alias or function of the program had it fail, as by an option that does not go
/// with what was typed: it ended by itself, and not well or, as Antigravity may, with how it is used.
fn failed_wrapped(ran: &TypedOutput) -> bool {
    let explained = || {
        let mut lines = ran.printed.lines().chain(ran.complained.lines());
        lines.any(|line| line.starts_with("Usage:"))
    };
    ran.wrapped()
        && match ran.failure {
            Some(failure) => failure == CommandFailure::ExitFailure,
            None => explained(),
        }
}

/// The variable that names an Agent its folder, where it has one, so that the account asked is the
/// one whose records are here. Only Claude Code's usual folder must not be named: it would look for
/// the sign-in of a folder that a person set up.
fn folder_of(agent: UsageAgent, home: &Path) -> Option<(&'static str, Option<&OsStr>)> {
    match agent {
        UsageAgent::ClaudeCode => {
            let usual = std::env::home_dir().is_some_and(|folder| folder.join(".claude") == home);
            Some(("CLAUDE_CONFIG_DIR", (!usual).then_some(home.as_os_str())))
        }
        UsageAgent::Codex => Some(("CODEX_HOME", Some(home.as_os_str()))),
        _ => None,
    }
}
