//! `lent list` and `lent close`: the terminals other computers' Sessions run on this computer. `list`
//! reads them on this computer alone, from the remote nodes' records and one `query` to each running
//! Terminal Host, a second time a second later when anything is lent, so each node's processor
//! share can be told. `close` reclaims one node's terminals, as the Lent group's Reclaim does. Both
//! act on this computer alone and connect to no machine. A terminal of a remote node, which another
//! computer's Session runs here, is refused before anything is read or ended.
//! `docs/machines.md#lent-commands` owns the rules.

use super::{
    Failure, FailureKind, Output,
    console_interrupt::{ArmedSignals, Finish},
    failure_output, output, present,
};
use crate::{
    cli_text::{CliText, escape::table_label},
    invocation::{LentCommand, OutputFormat, grammar::schemas::LENT_FAILURE_ID},
    localization::Locale,
};
use orchbee_local_runtime::{DataRoot, NodeName, lent_nodes, reclaim_node};
use orchbee_workbench_client::application::{
    machine_capacity::{UNKNOWN, held},
    machine_lent::{RECLAIM, Readings},
    machine_settings::Lent,
};
use serde_json::{Map, Value, json};
use std::{
    io,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

/// The time between the two reads a processor share is taken from.
const GAP: Duration = Duration::from_secs(1);
/// How long one read may take; each Host has at most a second of it.
const READ: Duration = Duration::from_secs(3);
/// How often an interrupt is looked for while the reads run.
const POLL: Duration = Duration::from_millis(50);
/// The largest integer every JSON reader keeps exact, which bounds `memoryBytes`.
const MAXIMUM_EXACT: u64 = 9_007_199_254_740_991;

/// Why `lent` ended without its result, as its failure document names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Reason {
    /// The command runs in a terminal another computer's Session runs here.
    NodeTerminal,
    /// No remote node of that ID runs here.
    NoNode,
    /// The data folder or its remote nodes could not be read.
    Unreadable,
    /// Not every process of the node could be proven ended, or its record could not be written.
    NotStopped,
    Interrupted,
    TooLarge,
    Internal,
}

impl Reason {
    const fn token(self) -> &'static str {
        match self {
            Self::NodeTerminal => "node-terminal",
            Self::NoNode => "no-node",
            Self::Unreadable => "unreadable",
            Self::NotStopped => "not-stopped",
            Self::Interrupted => "interrupted",
            Self::TooLarge => "output-too-large",
            Self::Internal => "internal",
        }
    }

    const fn kind(self) -> FailureKind {
        match self {
            Self::NodeTerminal => FailureKind::Denied,
            Self::NoNode => FailureKind::NotFound,
            Self::Unreadable | Self::NotStopped => FailureKind::CheckFailed,
            Self::Interrupted => FailureKind::Cancelled,
            Self::TooLarge => FailureKind::OutputTooLarge,
            Self::Internal => FailureKind::InternalFailure,
        }
    }
}

pub(crate) fn run(command: LentCommand, format: OutputFormat, locale: Locale) -> Output {
    match command {
        LentCommand::List => list(format, locale),
        LentCommand::Close(node) => close(&node, format, locale),
    }
}

/// Reclaims `node`'s terminals once, waiting at most [`RECLAIM`] for its processes to end. An
/// interrupt is latched while the reclaim runs, which it never cuts short; one latched at any point
/// ends the command as interrupted.
fn close(node: &NodeName, format: OutputFormat, locale: Locale) -> Output {
    // Another computer's Session reclaims nothing this computer lends to the others.
    if crate::local_activation::in_remote_node() {
        return failed(Reason::NodeTerminal, format, locale);
    }
    let Ok(mut signals) = ArmedSignals::arm_interrupts_latched() else {
        return failed(Reason::Internal, format, locale);
    };
    let reclaimed = match signals.take() {
        Ok(None) => reclaim(node),
        Ok(Some(_)) => Err(Reason::Interrupted),
        Err(_) => Err(Reason::Internal),
    };
    let mut finalization = None;
    let reclaimed = match signals.finish() {
        Ok(Finish::Clear) => reclaimed,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            Err(Reason::Interrupted)
        }
        Err(_) => Err(Reason::Internal),
    };
    let mut output = match reclaimed {
        Ok(()) => closed(node, format, locale),
        Err(reason) => failed(reason, format, locale),
    };
    output.finalization = finalization;
    output
}

fn reclaim(node: &NodeName) -> Result<(), Reason> {
    let root = DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| Reason::Unreadable)?;
    reclaim_node(&root, node, Instant::now() + RECLAIM).map_err(|error| {
        if error.kind() == io::ErrorKind::NotFound {
            Reason::NoNode
        } else {
            Reason::NotStopped
        }
    })
}

fn closed(node: &NodeName, format: OutputFormat, locale: Locale) -> Output {
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&json!({
            "schema": "orchbee.lent.close",
            "version": 1,
            "source": crate::cli_outcome::local_runtime_source(),
            "result": {"id": node.id()},
        })),
        OutputFormat::Text => output::encode_text(CliText::new(locale).cli_lent_closed()),
    };
    match encoded {
        Ok(stdout) => Output {
            status: 0,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failed(Reason::TooLarge, format, locale),
    }
}

fn list(format: OutputFormat, locale: Locale) -> Output {
    // Another computer's Session sees nothing of the others this computer lends terminals to.
    if crate::local_activation::in_remote_node() {
        return failed(Reason::NodeTerminal, format, locale);
    }
    let Ok(mut signals) = ArmedSignals::arm_interrupts_latched() else {
        return failed(Reason::Internal, format, locale);
    };
    let read = read(&mut signals);
    let mut finalization = None;
    let read = match signals.finish() {
        Ok(Finish::Clear) => read,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            Err(Reason::Interrupted)
        }
        Err(_) => Err(Reason::Internal),
    };
    let mut output = match read {
        Ok(lent) => listed(&lent, format, locale),
        Err(reason) => failed(reason, format, locale),
    };
    output.finalization = finalization;
    output
}

/// Reads the nodes on a thread of their own, twice when anything is lent, while this thread looks
/// for an interrupt.
fn read(signals: &mut ArmedSignals) -> Result<Vec<Lent>, Reason> {
    let root = DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| Reason::Unreadable)?;
    let (sender, receiver) = mpsc::channel();
    thread::Builder::new()
        .name("orchbee-lent-list".to_owned())
        .spawn(move || {
            let mut readings = Readings::default();
            let mut once = || {
                lent_nodes(&root, Instant::now() + READ)
                    .map(|nodes| readings.settle(nodes, Instant::now()))
            };
            let lent = once().and_then(|first| {
                if first.is_empty() {
                    return Ok(first);
                }
                thread::sleep(GAP);
                once()
            });
            let _ = sender.send(lent);
        })
        .map_err(|_| Reason::Internal)?;
    loop {
        match receiver.recv_timeout(POLL) {
            Ok(lent) => return lent.map_err(|_| Reason::Unreadable),
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if signals.take().map_err(|_| Reason::Internal)?.is_some() {
                    return Err(Reason::Interrupted);
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => return Err(Reason::Internal),
        }
    }
}

fn listed(lent: &[Lent], format: OutputFormat, locale: Locale) -> Output {
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&json!({
            "schema": "orchbee.lent.list",
            "version": 1,
            "source": crate::cli_outcome::local_runtime_source(),
            "result": {"nodes": lent.iter().map(node_json).collect::<Vec<_>>()},
        })),
        OutputFormat::Text if lent.is_empty() => {
            output::encode_text(CliText::new(locale).cli_lent_empty())
        }
        OutputFormat::Text => {
            let words = CliText::new(locale);
            let rows: Vec<Vec<String>> = lent.iter().map(|lent| row(lent, locale)).collect();
            output::render_text(|out| present::table_rows(out, &words.cli_lent_headers(), &rows))
        }
    };
    match encoded {
        Ok(stdout) => Output {
            status: 0,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failed(Reason::TooLarge, format, locale),
    }
}

/// One node in `nodes`: the names as the other computer gave them, `null` where it gave none, and
/// `"unknown"` for a number not read or one past the exact range no Host could have used.
fn node_json(lent: &Lent) -> Value {
    json!({
        "id": lent.node.id(),
        "computer": lent.computer,
        "session": lent.label,
        "terminals": lent.terminals,
        "cpuPercent": lent.processor.map_or_else(|| json!("unknown"), |percent| json!(percent)),
        "memoryBytes": lent
            .memory
            .filter(|bytes| *bytes <= MAXIMUM_EXACT)
            .map_or_else(|| json!("unknown"), |bytes| json!(bytes)),
    })
}

/// One node in the text table: the names the other computer gave, quoted, or this build's words
/// where it gave none.
fn row(lent: &Lent, locale: Locale) -> Vec<String> {
    let words = CliText::new(locale);
    vec![
        lent.node.id(),
        lent.computer
            .as_deref()
            .map_or_else(|| words.cli_lent_unnamed_computer().to_owned(), table_label),
        lent.label
            .as_deref()
            .map_or_else(|| locale.sessions_default_label().to_owned(), table_label),
        lent.terminals.to_string(),
        lent.processor
            .map_or_else(|| UNKNOWN.to_owned(), |percent| format!("{percent}%")),
        lent.memory.map_or_else(|| UNKNOWN.to_owned(), held),
    ]
}

fn failed(reason: Reason, format: OutputFormat, locale: Locale) -> Output {
    let mut output = failure_output(
        Failure::new(reason.kind())
            .failure_schema(LENT_FAILURE_ID)
            .details(Map::from_iter([
                ("stage".to_owned(), json!("lent")),
                ("reason".to_owned(), json!(reason.token())),
            ])),
        Some(format),
        locale,
    );
    output.stderr = CliText::new(locale)
        .cli_lent_failure(reason.token())
        .to_owned();
    output
}
