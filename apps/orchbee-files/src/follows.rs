//! `fs.follow`: the record an Agent keeps of a conversation a Client shows, followed on this
//! machine. The Server relays a follow only for the record, or a file in the folder, that the
//! connection's Panel Agent `conversation` stream names, and only while that stream stays open, so
//! this process follows the path it names wherever the Workspace's root is.
//!
//! One thread reads each followed file's metadata every 250 milliseconds while any follow is open,
//! and sends an Update when the file's size, modification time or identity moved; it ends with the
//! last follow. An Agent appends to its record through a handle it may keep open, and Windows
//! updates a directory's entry of such a file late, so a directory watch reports the growth late
//! or never, while the file's own metadata is current. The cost is one metadata read per followed
//! file per period. The file's identity is its creation time on Windows and its device and inode
//! elsewhere; a file that shrank, or another file in its place, starts a new `epoch`. Windows may
//! give a file that takes a recently removed name the removed file's creation time, so there a
//! replacement that is not shorter reads as growth. A follow whose file went ends as `not-found`.
//!
//! While a follow is open, `fs.read` of its path reads the file for the follow's connection in the
//! follow's Workspace. A read transfer opened that way serves no chunk once the last such follow
//! ended. Nothing else admits a followed file: no write, listing or grant reaches it.

use std::{
    collections::HashMap,
    fs::{self, Metadata},
    io,
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::Duration,
};

use orchbee_files_protocol::{
    CallId, ConnectionId, ErrorCode, FilePath, FilesError, FilesNotice, FilesReply, FollowState,
    MAXIMUM_SAFE_INTEGER, SafeInteger, Signed, WorkspaceId,
};

use crate::{
    calls::{Call, Events},
    entry,
    error::from_io,
    fs::Admission,
    scope::path::NativePath,
};

/// How often the follower reads each followed file's metadata.
const PERIOD: Duration = Duration::from_millis(250);

/// The open follows of every connection. A panic ends the process, so a poisoned lock is never
/// observed.
#[derive(Default)]
pub(crate) struct Follows {
    shared: Arc<Mutex<State>>,
}

#[derive(Default)]
struct State {
    follows: HashMap<CallId, Follow>,
    /// What each connection follows in each Workspace, by [`NativePath::key`].
    admitted: HashMap<(ConnectionId, WorkspaceId, String), Arc<Holders>>,
    /// The follower thread runs.
    running: bool,
}

/// Whether one follow is open: neither cancelled nor ended.
struct Life {
    cancelled: Arc<AtomicBool>,
    ended: AtomicBool,
}

impl Life {
    fn open(&self) -> bool {
        !self.cancelled.load(Ordering::Acquire) && !self.ended.load(Ordering::Acquire)
    }
}

/// The follows that admit one file for one connection in one Workspace. Once none holds it, it
/// never holds again: a later follow of the file starts another.
#[derive(Default)]
struct Holders {
    follows: Mutex<Vec<Arc<Life>>>,
    ended: AtomicBool,
}

impl Holders {
    /// Whether an open follow still holds the file.
    fn hold(&self) -> bool {
        if self.ended.load(Ordering::Acquire) {
            return false;
        }
        let mut follows = self.follows.lock().unwrap_or_else(PoisonError::into_inner);
        follows.retain(|life| life.open());
        if follows.is_empty() {
            self.ended.store(true, Ordering::Release);
            return false;
        }
        true
    }

    /// Adds a follow; false once none holds the file any longer.
    fn join(&self, life: &Arc<Life>) -> bool {
        let mut follows = self.follows.lock().unwrap_or_else(PoisonError::into_inner);
        if self.ended.load(Ordering::Acquire) {
            return false;
        }
        follows.push(Arc::clone(life));
        true
    }
}

/// One open follow. It admits its file until its call is cancelled or it ends by [`fail`].
struct Follow {
    events: Events,
    life: Arc<Life>,
    path: NativePath,
    epoch: u64,
    seen: Seen,
}

/// What a read of the file's metadata found.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Seen {
    identity: Identity,
    size: u64,
    mtime_ms: Signed,
}

#[cfg(windows)]
type Identity = u64;
#[cfg(unix)]
type Identity = (u64, u64);

impl Seen {
    fn of(metadata: &Metadata) -> Self {
        Self {
            identity: identity(metadata),
            size: metadata.len(),
            mtime_ms: entry::milliseconds(metadata.modified()),
        }
    }
}

#[cfg(windows)]
fn identity(metadata: &Metadata) -> Identity {
    std::os::windows::fs::MetadataExt::creation_time(metadata)
}

#[cfg(unix)]
fn identity(metadata: &Metadata) -> Identity {
    use std::os::unix::fs::MetadataExt;
    (metadata.dev(), metadata.ino())
}

/// What one read of a followed file's metadata leaves of its follow.
enum Next {
    Open,
    Cancelled,
    Gone,
}

impl Follows {
    /// Starts following `path` for `call` in `workspace`; it reads the file's metadata, so it runs
    /// where waiting is allowed. Its Snapshot states the file as it is now, and an error answers a
    /// path that names no file here.
    pub(crate) fn follow(&self, call: Call, workspace: WorkspaceId, path: &FilePath) {
        let refuse = |call: Call, error: FilesError| call.reply(&FilesReply::Error(error));
        let path = match NativePath::parse(path.as_str()) {
            Ok(path) => path,
            Err(refused) => return refuse(call, refused),
        };
        let seen = match fs::metadata(path.as_path()) {
            Ok(metadata) if metadata.is_file() => Seen::of(&metadata),
            Ok(metadata) if metadata.is_dir() => {
                return refuse(call, FilesError::new(ErrorCode::IsDirectory));
            }
            Ok(_) => return refuse(call, FilesError::new(ErrorCode::Failed)),
            Err(failure) => return refuse(call, from_io(&failure)),
        };
        let key = (call.connection(), workspace, path.key());
        let id = call.id();
        let life = Arc::new(Life {
            cancelled: call.cancellation(),
            ended: AtomicBool::new(false),
        });
        let mut state = lock(&self.shared);
        let holders = state.admitted.entry(key).or_default();
        if !holders.join(&life) {
            let fresh = Arc::new(Holders::default());
            fresh.join(&life);
            *holders = fresh;
        }
        let events = call.snapshot(&FilesNotice::FollowState(followed(0, seen)));
        let follow = Follow {
            events,
            life,
            path,
            epoch: 0,
            seen,
        };
        state.follows.insert(id, follow);
        if state.running {
            return;
        }
        let shared = Arc::clone(&self.shared);
        let started = thread::Builder::new()
            .name("orchbee-files-follow".into())
            .spawn(move || run(&shared));
        if started.is_ok() {
            state.running = true;
        } else if let Some(follow) = state.follows.remove(&id) {
            // Without the thread no Update would follow, so the follow ends rather than go quiet.
            drop(state);
            fail(follow, ErrorCode::Failed);
        }
    }

    /// The followed file `path` names for `connection` in `workspace`, with what keeps admitting a
    /// read of it, while a follow of it is open there.
    pub(crate) fn admitted(
        &self,
        connection: ConnectionId,
        workspace: WorkspaceId,
        path: &FilePath,
    ) -> Option<(NativePath, Admission)> {
        let path = NativePath::parse(path.as_str()).ok()?;
        let state = lock(&self.shared);
        let holders = state.admitted.get(&(connection, workspace, path.key()))?;
        holders.hold().then(|| {
            let holders = Arc::clone(holders);
            let admission: Admission = Arc::new(move || holders.hold());
            (path, admission)
        })
    }
}

/// The follower: reads every followed file's metadata each period until no follow is open.
fn run(shared: &Mutex<State>) {
    loop {
        let follows = {
            let mut state = lock(shared);
            state.admitted.retain(|_, holders| holders.hold());
            if state.follows.is_empty() {
                state.running = false;
                return;
            }
            std::mem::take(&mut state.follows)
        };
        // Metadata reads run without the lock, so a follow that starts meanwhile never waits on a
        // disk.
        let mut open = HashMap::with_capacity(follows.len());
        for (id, mut follow) in follows {
            match observe(&mut follow) {
                Next::Open => {
                    open.insert(id, follow);
                }
                Next::Cancelled => drop(follow),
                Next::Gone => fail(follow, ErrorCode::NotFound),
            }
        }
        lock(shared).follows.extend(open);
        thread::sleep(PERIOD);
    }
}

/// Sends what moved since the last read of `follow`'s file.
fn observe(follow: &mut Follow) -> Next {
    if follow.events.cancelled() {
        return Next::Cancelled;
    }
    let seen = match fs::metadata(follow.path.as_path()) {
        Ok(metadata) if metadata.is_file() => Seen::of(&metadata),
        // A file the Agent holds may refuse a read for a moment; the next period reads it again.
        Err(failure) if failure.kind() != io::ErrorKind::NotFound => return Next::Open,
        Ok(_) | Err(_) => return Next::Gone,
    };
    if seen == follow.seen {
        return Next::Open;
    }
    if seen.identity != follow.seen.identity || seen.size < follow.seen.size {
        follow.epoch += 1;
    }
    follow.seen = seen;
    follow
        .events
        .update(&FilesNotice::FollowState(followed(follow.epoch, seen)));
    Next::Open
}

/// Ends `follow` with `code`, after it stopped admitting its file.
fn fail(follow: Follow, code: ErrorCode) {
    follow.life.ended.store(true, Ordering::Release);
    follow.events.fail(&FilesError::new(code));
}

fn followed(epoch: u64, seen: Seen) -> FollowState {
    let bounded =
        |value: u64| SafeInteger::new(value.min(MAXIMUM_SAFE_INTEGER)).unwrap_or_default();
    FollowState {
        epoch: bounded(epoch),
        size: bounded(seen.size),
        mtime_ms: seen.mtime_ms,
    }
}

fn lock(shared: &Mutex<State>) -> MutexGuard<'_, State> {
    shared.lock().unwrap_or_else(PoisonError::into_inner)
}
