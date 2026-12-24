//! The thread that watches the remembered checkouts through `notify`, and runs only while one is
//! watched. Windows and macOS watch a checkout as a whole, Linux folder by folder. `notify` reports
//! on a thread of its own, which takes each change to the memory and waits for it, so nothing here
//! calls `notify` while it holds the memory.

use super::{
    Shared,
    memory::{Follow, Refusal, Report, Task},
    place::is_watchable,
};
use notify::{
    Config, Event, EventKind, EventKindMask, RecommendedWatcher, Watcher,
    event::{ModifyKind, RenameMode},
};
use std::{
    io,
    path::{Path, PathBuf},
    sync::Arc,
    thread,
    time::Instant,
};

#[cfg(target_os = "linux")]
mod folders;
#[cfg(not(target_os = "linux"))]
mod trees;

#[cfg(target_os = "linux")]
use folders as platform;
#[cfg(not(target_os = "linux"))]
use trees as platform;

const THREAD_NAME: &str = "orchbee-checkout-watch";

/// Starts the thread, which does what the memory asks for until nothing is watched.
pub(super) fn start(shared: Arc<Shared>) -> io::Result<()> {
    let watching = Watching {
        shared,
        watcher: None,
        watched: Default::default(),
    };
    thread::Builder::new()
        .name(THREAD_NAME.into())
        .spawn(move || watching.run())
        .map(drop)
}

struct Watching {
    shared: Arc<Shared>,
    watcher: Option<RecommendedWatcher>,
    watched: platform::Watched,
}

impl Watching {
    fn run(mut self) {
        while let Some(task) = self.shared.next_task() {
            match task {
                Task::Release(roots) => roots.iter().for_each(|root| self.release(root)),
                Task::Follow(follow) => {
                    let outcome = self.follow(&follow);
                    let now = Instant::now();
                    self.shared.lock().followed(&follow.root, outcome, now);
                }
            }
        }
    }

    fn follow(&mut self, follow: &Follow) -> Result<bool, Refusal> {
        if follow.begin {
            if !is_watchable(&follow.root) {
                return Err(Refusal::Place);
            }
            // What is left of a watch that ended by itself.
            self.release(&follow.root);
        }
        let watcher = match &mut self.watcher {
            Some(watcher) => watcher,
            None => self.watcher.insert(watcher(&self.shared)?),
        };
        self.watched.follow(watcher, follow)
    }

    fn release(&mut self, root: &Path) {
        if let Some(watcher) = &mut self.watcher {
            self.watched.release(watcher, root);
        }
    }
}

impl Drop for Watching {
    fn drop(&mut self) {
        // A panic took the watches with it.
        if thread::panicking() {
            self.shared.lock().thread_ended(Instant::now());
        }
    }
}

fn watcher(shared: &Arc<Shared>) -> Result<RecommendedWatcher, Refusal> {
    let shared = Arc::clone(shared);
    let config = Config::default().with_event_kinds(EventKindMask::CORE);
    RecommendedWatcher::new(move |event| report(&shared, event), config)
        .map_err(|_| Refusal::Passing)
}

/// Takes one report to the memory, on `notify`'s thread.
fn report(shared: &Shared, event: notify::Result<Event>) {
    let now = Instant::now();
    let mut memory = shared.lock();
    match event {
        Ok(event) if event.need_rescan() => {
            memory.lost(event.paths.first().map(PathBuf::as_path), now);
        }
        Ok(event) => {
            for (path, report) in reports(&event) {
                memory.notice(path, report, now);
            }
        }
        Err(error) => memory.broke(error.paths.first().map(PathBuf::as_path), now),
    }
}

/// What `event` says of each of its paths; nothing for mere access.
fn reports(event: &Event) -> impl Iterator<Item = (&Path, Report)> {
    let paths = event.paths.iter().map(PathBuf::as_path);
    paths.enumerate().filter_map(|(index, path)| {
        let there = match event.kind {
            EventKind::Access(_) | EventKind::Other => return None,
            EventKind::Create(_) => true,
            EventKind::Remove(_) => false,
            EventKind::Modify(ModifyKind::Name(RenameMode::From)) => false,
            EventKind::Modify(ModifyKind::Name(RenameMode::To)) => true,
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)) => index > 0,
            // The platform leaves open which end of the rename the path is.
            EventKind::Modify(ModifyKind::Name(RenameMode::Any | RenameMode::Other)) => {
                path.symlink_metadata().is_ok()
            }
            EventKind::Any | EventKind::Modify(_) => return Some((path, Report::Modified)),
        };
        let report = if there {
            Report::Appeared
        } else {
            Report::Vanished
        };
        Some((path, report))
    })
}
