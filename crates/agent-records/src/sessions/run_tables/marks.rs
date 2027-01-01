//! The run tables of Agents that leave a file of its own for the conversation a process of theirs is
//! in: one the process holds open, one named for the process, or one that names it.

use super::super::{amp_notes, named, process_started, sole};
use crate::{
    RunAnchor, RunProbe,
    files::{data_folder, folders, json_file, listed, written_since},
    locks::{holding, locks},
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use serde::Deserialize;
use std::path::{Path, PathBuf};

/// A file that only names a process or a conversation is no longer than this.
const MAXIMUM_MARK_BYTES: u64 = 256;

/// The text of the small file at `path`.
fn mark(path: &Path) -> Option<String> {
    let small = std::fs::metadata(path).ok()?.len() <= MAXIMUM_MARK_BYTES;
    let text = small.then(|| std::fs::read_to_string(path).ok())??;
    Some(text.trim().to_owned())
}

/// The id in the name of the file at `path`.
fn stem(path: &Path) -> Option<&str> {
    path.file_stem()?.to_str()
}

/// AtomCode keeps the lease of its conversation locked from its start on,
/// `~/.atomcode/sessions/<folder>/<id>.lease`; beside it lies the conversation once it has a message.
pub(super) fn atomcode(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let sessions = home.join(".atomcode").join("sessions");
    let folders = folders(&sessions);
    let leases = locks(folders.iter().map(PathBuf::as_path), ".lease");
    let leases = leases.into_iter().map(|(_, _, lease)| lease).collect();
    let held = holding(&sessions, leases, processes)?;
    let begun = |lease: &&PathBuf| {
        let kept = |kind: &&str| lease.with_extension(kind).is_file();
        ["events", "jsonl"].iter().any(kept)
    };
    sole((held.iter().filter(begun)).filter_map(|lease| named(stem(lease)?)))
}

/// Maki keeps the lock of its conversation, `sessions/locks/<id>`, and writes `sessions/<id>.jsonl` with
/// the first message.
pub(super) fn maki(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let sessions = data_folder(home, "maki", ".local/state/maki").join("sessions");
    let folder = sessions.join("locks");
    let files = locks([folder.as_path()], "").into_iter();
    let held = holding(&folder, files.map(|(_, _, lock)| lock).collect(), processes)?;
    sole((held.iter()).filter_map(|lock| {
        let id = named(stem(lock)?)?;
        (sessions.join(format!("{id}.jsonl")).is_file()).then_some(id)
    }))
}

/// Cursor keeps the database of the chat it shows open, `~/.cursor/chats/<folder>/<id>/store.db`, and
/// the log beside it is there as long. The `meta.json` there tells those of its subagents, which the
/// same process holds.
pub(super) fn cursor(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let chats = home.join(".cursor").join("chats");
    let shown = |chat: &PathBuf| {
        let about = || json_file::<serde_json::Value>(&chat.join("meta.json"));
        let subagent = |about: serde_json::Value| about.get("isSubagent")?.as_bool();
        chat.join("store.db-wal").is_file()
            && about().is_some_and(|about| subagent(about) != Some(true))
    };
    let open = (folders(&chats).iter().flat_map(|folder| folders(folder)))
        .filter(shown)
        .map(|chat| chat.join("store.db"))
        .collect();
    let held = holding(&chats, open, processes)?;
    let chats = held.iter().filter_map(|store| store.parent());
    sole(chats.filter_map(|chat| named(chat.file_name()?.to_str()?)))
}

/// J-Code notes the conversation each terminal's process shows in `~/.jcode/client_sessions/<pid>`.
pub(super) fn jcode(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let root = home.join(".jcode");
    sole(processes.iter().filter_map(|process| {
        let shown = (root.join("client_sessions")).join(process.pid.to_string());
        let id = written_since(&shown, unix_milliseconds(process.created)?)
            .then(|| named(&mark(&shown)?))??;
        let begun = root.join("sessions").join(format!("{id}.json"));
        begun.is_file().then_some(id)
    }))
}

/// Kiro leaves a lock with its process id where it keeps a conversation that is open: in
/// `~/.kiro/sessions/<folder>/<id>/.lock`, or for its earlier engine `~/.kiro/sessions/cli/<id>.lock`.
pub(super) fn kiro(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let sessions = home.join(".kiro").join("sessions");
    let held = |lock: &Path| {
        let about: serde_json::Value = json_file(lock)?;
        let started = process_started(processes, about.get("pid")?.as_u64()?)?;
        Some(written_since(lock, started))
    };
    let newer = (listed(&sessions).into_iter())
        .filter(|(_, _, metadata)| metadata.is_dir())
        .flat_map(|(_, folder, _)| listed(&folder))
        .filter(|(name, _, metadata)| metadata.is_dir() && name.starts_with("sess_"))
        .map(|(name, folder, _)| (name, folder.join(".lock")));
    let earlier = (listed(&sessions.join("cli")).into_iter())
        .filter_map(|(name, lock, _)| Some((name.strip_suffix(".lock")?.to_owned(), lock)));
    let found = newer.chain(earlier);
    sole((found.filter(|(_, lock)| held(lock) == Some(true))).filter_map(|(id, _)| named(&id)))
}

/// On Windows Mastracode leaves `locks/<id>.lock` with its process id while it is in a conversation.
/// Elsewhere it has sockets in their place.
#[cfg(windows)]
pub(super) fn mastracode(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let locks = data_folder(home, "mastracode", "").join("locks");
    sole(
        (listed(&locks).into_iter()).filter_map(|(name, lock, metadata)| {
            let started = process_started(processes, mark(&lock)?.parse().ok()?)?;
            since(crate::files::modified(&metadata)?, started)
                .then(|| named(name.strip_suffix(".lock")?))
                .flatten()
        }),
    )
}

#[derive(Deserialize)]
struct ReasonixPeer {
    pid: u64,
    session_path: PathBuf,
    /// When the process was last there; it writes the record anew every few seconds.
    beat_at: String,
}

/// Reasonix keeps `peers/live/<name>.json` for each conversation that is open, with the process and the
/// conversation's file, whose name without its ending is the id.
pub(super) fn reasonix(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let live = data_folder(home, "reasonix", ".reasonix")
        .join("peers")
        .join("live");
    let (_, conversation) = (listed(&live).into_iter())
        .filter(|(name, _, _)| name.ends_with(".json"))
        .filter_map(|(_, path, _)| {
            let peer: ReasonixPeer = json_file(&path)?;
            let beat = rfc3339_milliseconds(&peer.beat_at)?;
            since(beat, process_started(processes, peer.pid)?).then_some((beat, peer.session_path))
        })
        .max()?;
    (conversation.is_file())
        .then(|| stem(&conversation).map(str::to_owned))
        .flatten()
}

/// Amp notes each thread it shows under its folder and its terminal: the terminal's device on Linux,
/// the process that started it elsewhere. One started inside another terminal application, whose
/// variables it inherited, names its terminal by those.
pub(super) fn amp(home: &Path, probe: &RunProbe) -> Option<String> {
    let parents = probe.processes.iter().map(|process| process.pid);
    let parents = parents.chain(probe.parent).map(|pid| format!("pid:{pid}"));
    let devices = probe.processes.iter().filter_map(|process| {
        let input = std::fs::read_link(format!("/proc/{}/fd/0", process.pid)).ok()?;
        Some(format!("tty:{}", input.to_str()?))
    });
    let endings: Vec<String> = (parents.chain(devices))
        .map(|terminal| format!("-{}-interactive-session.json", amp_notes::digest(&terminal)))
        .collect();
    let started = unix_milliseconds(probe.anchor.created)?;
    amp_notes::noted(home, started, |name| {
        endings.iter().any(|ending| name.ends_with(ending))
    })
}
