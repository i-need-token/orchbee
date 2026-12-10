//! The stop a Session too old to join takes from the Orchbee that started it, which a TUI offers
//! at start: the store's Client of the Session's own version stops the selected Session in this
//! console once the person types its name, and nothing else can end its terminals. A release asks
//! for that name itself and refuses `--confirm`: every release on Windows, and on macOS from
//! 0.1.0-beta.14 and on Linux from 0.1.0-beta.25. An earlier macOS or Linux release, like a
//! development or test build, requires `--confirm` instead, so the start asks in its place, in the
//! same words.

use crate::{
    cli_text::CliText,
    local_activation,
    localization::Locale,
    termination_signal::{TerminationSignal, TerminationSource},
};
use std::{
    io::{self, BufRead, Read, Write},
    path::PathBuf,
    process::Command,
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::Duration,
};

/// A Session name is at most 64 bytes; a longer line can only mismatch.
const LINE_LIMIT: u64 = 1024;
/// The exit code of a usage error, which a build that requires `--confirm` answers without it.
const USAGE: i32 = 2;

/// Asks whether to restart the selected Session's terminals, the Session running Orchbee `session`
/// and this start Orchbee `client`, and has the store's Client of `session` stop it once the
/// person types its name; true once that Client stopped it. False without asking when the store
/// holds no such Client or the Session cannot be named.
pub(super) fn stop(session: &str, client: &str, locale: Locale) -> bool {
    let (Some(program), Some(name)) = (
        stored_client(session),
        local_activation::target_session_name(),
    ) else {
        return false;
    };
    let name = name.as_str();
    let question = locale.older_session_question(session, client);
    if io::stderr().lock().write_all(question.as_bytes()).is_err() {
        return false;
    }
    // A Ctrl+C at the prompt reaches this process too; held here, it ends only the prompt, and
    // the start then reports the Session as it is.
    let Ok(held) = TerminationSignal::install() else {
        return false;
    };
    let run_stop = |confirm: bool| {
        let mut command = Command::new(&program);
        command.arg("--session").arg(name).args(["server", "stop"]);
        if confirm {
            command.arg("--confirm");
        }
        command.status().ok()
    };
    if orchbee_local_runtime::is_release() {
        match run_stop(false) {
            Some(status) if status.code() == Some(USAGE) => {}
            status => return status.is_some_and(|status| status.success()),
        }
    }
    let text = CliText::new(locale);
    let prompt = text.cli_stop_terminals(name, None) + &text.cli_destructive_prompt(name, false);
    typed(&prompt, &held).is_some_and(|line| line.trim() == name)
        && run_stop(true).is_some_and(|status| status.success())
}

/// The Client of `version` in the release store, when the store holds one.
fn stored_client(version: &str) -> Option<PathBuf> {
    if !orchbee_release_records::valid_version(version) {
        return None;
    }
    let root = orchbee_local_runtime::release_store_root(|name| std::env::var_os(name)).ok()?;
    let program = root
        .join(orchbee_local_runtime::RELEASE_VERSIONS)
        .join(version)
        .join(orchbee_local_runtime::CohortArtifact::Client.file_name());
    program.is_file().then_some(program)
}

/// The line typed after `prompt`, or `None` once the person interrupts it or input ends. The read
/// blocks until a line arrives, so it runs on its own thread while the interrupt is watched here;
/// after an interrupt the start soon ends, and that thread with it.
fn typed(prompt: &str, held: &TerminationSignal) -> Option<String> {
    let mut stderr = io::stderr().lock();
    stderr
        .write_all(prompt.as_bytes())
        .and_then(|()| stderr.flush())
        .ok()?;
    drop(stderr);
    let (sender, receiver) = mpsc::channel();
    thread::Builder::new()
        .name("older-session-answer".into())
        .spawn(move || {
            let mut line = String::new();
            let read = io::stdin().lock().take(LINE_LIMIT).read_line(&mut line);
            let _sent = sender.send(read.ok().filter(|&count| count > 0).map(|_| line));
        })
        .ok()?;
    loop {
        if held.requested() {
            // The interrupt left the cursor on the prompt's line.
            let _written = io::stderr().write_all(b"\n");
            return None;
        }
        match receiver.recv_timeout(Duration::from_millis(20)) {
            Ok(line) => return line,
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return None,
        }
    }
}
