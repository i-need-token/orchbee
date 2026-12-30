//! What a person's press on "refresh" does: one run of the Agent's own command that asks the
//! provider how much the account it is signed in to may still use. It is the person's own program,
//! typed into their own shell, so the provider meets the program it meets in their terminal.
//!
//! Nothing here starts one by itself. A Client does so while an Agent is open whose account had no
//! news for a while. Programs that asked several at once, or with runs they cut short, are what cost
//! people their sign-ins. So each folder of an Agent has one run at a time, whichever window or
//! Session asked, some time lies between two, and a run whose answer comes too late for the window
//! goes on to its end.

use std::{
    ffi::OsStr,
    io,
    path::Path,
    time::{Duration, Instant},
};

use orchbee_agent_records::usage::{Limits, OwnCommand, Said, UsageAgent};
use orchbee_files_protocol::UsageRefusal;
use orchbee_local_runtime::{LogLevel, LogValue, PrivateCache, Questions, TypedCommand, log_event};

use super::stamp::{digest, now};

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
/// The size of a time in a note.
const MAXIMUM_NOTE: usize = 32;

/// Why a press brought nothing.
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

/// Asks what the account that `agent` is signed in to in its folder `home` may still use; `named` is
/// that folder by the path the Agent has for it. The time before which nobody asks again is noted in
/// `notes`, and the command runs in `empty`, a folder with nothing for an Agent to read.
///
/// The Agent's version and sign-in are looked at first, which takes a shell of its own for each and
/// most of the time. Where the folder `answered` before they are only looked at to tell why it does
/// not answer again.
pub(super) fn ask(
    agent: UsageAgent,
    home: &str,
    named: &Path,
    notes: &Path,
    empty: &Path,
    answered: bool,
) -> Result<Vec<Limits>, Refusal> {
    let command = agent.own_command().ok_or(UsageRefusal::Failed)?;
    let failed = |step: &'static str| {
        let fields = [("agent", agent.id()), ("step", step)];
        let fields = fields.map(|(name, value)| (name, LogValue::Token(value)));
        log_event(LogLevel::Warning, "usage-ask-failed", &fields);
        Refusal::from(UsageRefusal::Failed)
    };
    let too_soon = |until| Refusal {
        reason: UsageRefusal::TooSoon,
        until,
    };
    let note = format!(
        "ask-{}",
        digest(format!("{} {home}", agent.id()).as_bytes())
    );
    // It is held until the run ended.
    let mut held = match PrivateCache::acquire(notes, &note) {
        Ok(held) => held,
        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
            let noted = PrivateCache::read_existing(notes, &note, MAXIMUM_NOTE);
            return Err(too_soon(
                noted.ok().flatten().and_then(|noted| time(&noted)),
            ));
        }
        Err(_) => return Err(failed("note")),
    };
    let noted = held.read(&note, MAXIMUM_NOTE).map_err(|_| failed("note"))?;
    let next = noted.and_then(|noted| time(&noted)).unwrap_or(0);
    // One further away was noted before the clock was set back.
    if (now() + 1..=now() + LEFT_ALONE).contains(&next) {
        return Err(too_soon(Some(next)));
    }
    PrivateCache::prepare(empty).map_err(|_| failed("folder"))?;
    let run = |arguments: &[&str], questions: Option<Questions<'_>>, lasts: Duration| {
        let typed = TypedCommand {
            name: command.program,
            arguments,
            variable: folder_of(agent, named),
            folder: Some(empty),
            questions,
        };
        typed.run(Instant::now() + lasts, || Ok(false))
    };
    let outdated = || Refusal {
        reason: UsageRefusal::Outdated,
        ..failed("version")
    };
    let fit = || -> Result<(), Refusal> {
        if let Some(since) = command.since {
            let version = run(&["--version"], None, LOCAL).ok_or_else(|| failed("program"))?;
            if !OwnCommand::is_since(&version.printed, since) {
                return Err(outdated());
            }
        }
        let Some(sign_in) = command.sign_in else {
            return Ok(());
        };
        let status = run(sign_in, None, LOCAL);
        let printed = status.map_or_else(String::new, |status| status.printed);
        OwnCommand::signed_in(&printed, named).map_err(|said| match said {
            Said::SignedOut => UsageRefusal::SignedOut.into(),
            Said::NoPlan => UsageRefusal::NoPlan.into(),
            Said::Limits(_) | Said::TooOften | Said::Outdated | Said::Nothing => failed("sign-in"),
        })
    };
    if !answered {
        fit()?;
    }
    let mut wait = |pause: u64| {
        let until = now() + pause;
        let noted = held.replace(&note, until.to_string().as_bytes());
        noted.map(|()| until).map_err(|_| failed("note"))
    };
    let until = wait(PAUSE)?;
    let said = run(command.question, command.questions, HANGS);
    let said = said.map_or(Said::Nothing, |said| {
        command.answer(&said.printed, &said.complained, now())
    });
    let refused = |reason| Refusal {
        reason,
        until: Some(until),
    };
    if answered && !matches!(said, Said::Limits(_) | Said::TooOften) {
        fit()?;
    }
    match said {
        Said::Limits(limits) => Ok(limits),
        Said::SignedOut => Err(refused(UsageRefusal::SignedOut)),
        Said::NoPlan => Err(refused(UsageRefusal::NoPlan)),
        Said::TooOften => Err(Refusal {
            until: Some(wait(LEFT_ALONE)?),
            ..failed("too-often")
        }),
        Said::Outdated => Err(Refusal {
            until: Some(until),
            ..outdated()
        }),
        Said::Nothing => Err(Refusal {
            until: Some(until),
            ..failed("question")
        }),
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

/// The time a note holds.
fn time(noted: &[u8]) -> Option<u64> {
    std::str::from_utf8(noted).ok()?.trim().parse().ok()
}
