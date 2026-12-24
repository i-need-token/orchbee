//! Decides for each remembered checkout whether what Git last said of it still stands, from the
//! files behind its branch facts, the changes its watch noticed and the time, and tells the watching
//! thread which checkouts to watch.

use super::{
    Apart, Changes, FOLLOWS_FOLDERS, Names, Reading, Recall, Said, Sources,
    apart::{holds_repository, repository_above, repository_entry},
};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

/// How long a checkout nobody asks about is remembered and watched. A window nobody sees may ask
/// only once a minute.
const FORGET_AFTER: Duration = Duration::from_secs(120);
/// How long an answer that no watch vouches for stands: at first, and at most after doubling while
/// Git keeps saying the same.
const UNWATCHED: Bounds = Bounds(Duration::from_secs(10), Duration::from_secs(120));
/// The same for a count that overran its bounds, which costs all of them each time, while a watch
/// vouches that nothing changed.
const OVERRUN: Bounds = Bounds(Duration::from_secs(10), Duration::from_secs(3600));
/// The longest such rest once something changed, which may have removed the reason.
const OVERRUN_CHANGED: Duration = Duration::from_secs(60);
/// The same for a checkout that could not be watched, before that is tried again.
const REFUSED: Bounds = Bounds(Duration::from_secs(60), Duration::from_secs(3600));
/// The shortest pause between two reads for changes of the working tree; the first change after a
/// pause is read at once.
const PAUSE: Duration = Duration::from_secs(4);
/// The pause in proportion to what the last read took.
const PAUSE_PER_READ: u32 = 4;
/// Folders that came or went between two reads, past which a checkout's folders are all found again.
const MAXIMUM_MOVED: usize = 1024;

/// The first and the longest length of a wait that doubles.
struct Bounds(Duration, Duration);

impl Bounds {
    /// The wait after `last`, which is `None` when the reason for waiting is new.
    fn after(&self, last: Option<Duration>) -> Duration {
        last.map_or(self.0, |last| (last * 2).clamp(self.0, self.1))
    }
}

/// How the watch of a checkout stands.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Watch {
    /// Nothing watches it.
    Off,
    /// The watching thread was asked to.
    Ordered,
    /// Every change is noticed since then.
    Since(Instant),
    /// It cannot be watched, and that is tried again at the time, if ever.
    Refused(Option<Instant>),
}

/// Why a checkout is not watched.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Refusal {
    /// Changes there are not all reported, or are too many for one checkout's sake.
    Place,
    /// A limit of the system, or a failure that may pass.
    Passing,
}

/// What the system reported of a path.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Report {
    /// Something came to be there.
    Appeared,
    /// What was there is gone.
    Vanished,
    /// What is there changed.
    Modified,
}

/// Where folders came or went in a checkout since the watching thread last looked.
#[derive(Debug, Default, Eq, PartialEq)]
pub(super) struct Moved {
    pub(super) vanished: HashSet<PathBuf>,
    pub(super) appeared: HashSet<PathBuf>,
    /// They are too many to name, or changes were lost.
    pub(super) unknown: bool,
    /// When the last of them was reported.
    at: Option<Instant>,
}

impl Moved {
    fn is_empty(&self) -> bool {
        !self.unknown && self.vanished.is_empty() && self.appeared.is_empty()
    }

    fn note(&mut self, path: &Path, report: Report, at: Instant) {
        if !FOLLOWS_FOLDERS {
            return;
        }
        if self.vanished.len() + self.appeared.len() >= MAXIMUM_MOVED {
            self.lose(at);
        }
        self.at = Some(at);
        match report {
            Report::Appeared if !self.unknown => self.appeared.insert(path.to_owned()),
            Report::Vanished if !self.unknown => self.vanished.insert(path.to_owned()),
            _ => false,
        };
    }

    fn lose(&mut self, at: Instant) {
        *self = Self {
            unknown: FOLLOWS_FOLDERS,
            at: Some(at),
            ..Self::default()
        };
    }
}

/// What the watching thread has to do.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Task {
    /// Stop watching these checkouts.
    Release(Vec<PathBuf>),
    Follow(Follow),
}

/// Watch a checkout, or the folders that came to be in one already watched.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct Follow {
    pub(super) root: PathBuf,
    /// The checkout is not watched yet.
    pub(super) begin: bool,
    pub(super) apart: Arc<Apart>,
    pub(super) moved: Moved,
}

#[derive(Debug, Eq, PartialEq)]
pub(super) enum Next {
    Do(Task),
    /// Nothing until then, unless something comes up.
    Rest(Instant),
    /// Nothing is watched any more.
    End,
}

/// The last read of a checkout.
struct Known {
    sources: Sources,
    began: Instant,
    said: Said,
    /// How long the answer stands where no watch vouches for it.
    wait: Duration,
    /// When that is over.
    until: Instant,
    /// When lines may be counted again for a change.
    again: Instant,
}

struct Checkout {
    /// When a Client last asked.
    asked: Instant,
    known: Option<Known>,
    /// When a change that may change the counts was last noticed.
    changed: Option<Instant>,
    /// When a change was last passed over because of what is apart.
    passed: Option<Instant>,
    apart: Arc<Apart>,
    watch: Watch,
    /// How long the watch was last put off.
    put_off: Option<Duration>,
    moved: Moved,
}

impl Checkout {
    fn new(now: Instant) -> Self {
        Self {
            asked: now,
            known: None,
            changed: None,
            passed: None,
            apart: Arc::default(),
            watch: Watch::Off,
            put_off: None,
            moved: Moved::default(),
        }
    }

    fn is_watched(&self) -> bool {
        matches!(self.watch, Watch::Ordered | Watch::Since(_))
    }

    /// Whether the watching thread has something to do for the checkout.
    fn is_followed(&self) -> bool {
        match self.watch {
            Watch::Ordered => true,
            // Only a read that began later can tell which of the folders are apart.
            Watch::Since(_) => {
                let told = |known: &Known| self.moved.at.is_none_or(|at| at < known.began);
                !self.moved.is_empty() && self.known.as_ref().is_some_and(told)
            }
            Watch::Off | Watch::Refused(_) => false,
        }
    }

    fn recall(&self, sources: &Sources, counted: bool, now: Instant) -> Recall {
        let Some(known) = &self.known else {
            return Recall::Ask { count: counted };
        };
        let changes = known.said.changes();
        let (waits, pauses) = (now < known.until, now < known.again);
        let ask = Recall::Ask {
            count: counted && !(pauses && changes == Some(Changes::Overran)),
        };
        if known.sources != *sources {
            return ask;
        }
        let changed = self.changed.is_some_and(|changed| changed >= known.began);
        let stands = match changes {
            // Without the file that names the branch there is nothing to compare.
            _ if !sources.tell() => waits,
            None => waits,
            Some(_) if !counted => true,
            Some(Changes::Uncounted) => false,
            Some(_) if changed && !pauses => false,
            Some(Changes::Unknown | Changes::Overran) => waits,
            Some(Changes::Lines(_)) => match self.watch {
                // What changed after Git looked and before the watch began went unnoticed.
                Watch::Since(since) => since <= known.began,
                Watch::Off | Watch::Ordered | Watch::Refused(_) => waits,
            },
        };
        if stands {
            Recall::Stands(known.said.clone())
        } else {
            ask
        }
    }

    fn remember(&mut self, root: &Path, reading: Reading) {
        let Reading {
            sources,
            began,
            ended,
            said,
            apart,
            rested,
        } = reading;
        let (wait, until, again) = match &self.known {
            // The count stays at rest, for no longer than a change lets it.
            Some(known) if rested => (known.wait, known.until.min(known.again), known.again),
            known => {
                let overran = |said: &Said| said.changes() == Some(Changes::Overran);
                let last = known
                    .as_ref()
                    .filter(|known| known.said == said || (overran(&known.said) && overran(&said)));
                let last = last.map(|known| known.wait);
                let watched = matches!(self.watch, Watch::Since(since) if since <= began);
                let (wait, pause) = if overran(&said) {
                    let wait = if watched { OVERRUN } else { UNWATCHED }.after(last);
                    (wait, wait.min(OVERRUN_CHANGED))
                } else {
                    let pause = PAUSE.max((ended - began) * PAUSE_PER_READ);
                    (UNWATCHED.after(last), pause)
                };
                (wait, ended + wait, ended + pause)
            }
        };
        if let Some(apart) = apart {
            let returned = self.apart.missing_in(&apart);
            // What changed there while Git looked was passed over, and may have come too late for it.
            if !returned.is_empty() && self.passed.is_some_and(|passed| passed >= began) {
                self.changed = Some(ended);
            }
            for entry in returned {
                let at = self.moved.at;
                self.moved.note(&root.join(entry), Report::Appeared, began);
                self.moved.at = at;
            }
            self.apart = Arc::new(apart);
        }
        let counted = |changes| changes != Changes::Uncounted;
        if said.changes().is_some_and(counted)
            && match self.watch {
                Watch::Off => true,
                Watch::Refused(again) => again.is_some_and(|again| again <= ended),
                Watch::Ordered | Watch::Since(_) => false,
            }
        {
            self.watch = Watch::Ordered;
        }
        self.known = Some(Known {
            sources,
            began,
            said,
            wait,
            until,
            again,
        });
    }

    /// Takes a report of `path` for the checkout, which stands at `root`.
    fn notice(&mut self, root: &Path, path: &Path, report: Report, now: Instant) {
        let Ok(relative) = path.strip_prefix(root) else {
            return;
        };
        if relative.as_os_str().is_empty() {
            // The folder that comes to be there again is another one.
            if report == Report::Vanished {
                self.watch = Watch::Off;
                self.changed = Some(now);
            }
            return;
        }
        if let Some(folder) = repository_entry(relative) {
            // The checkout's own Git folder is compared at every question.
            if folder.as_os_str().is_empty() || relative.parent() != Some(folder) {
                return;
            }
            return self.notice_repository(root, folder, report, now);
        }
        if self.apart.covers(relative) {
            self.passed = Some(now);
            // A pattern may ignore a folder and not a file of the same name.
            if report == Report::Appeared && self.apart.is_folder(relative) && !path.is_dir() {
                self.changed = Some(now);
            }
            return;
        }
        if FOLLOWS_FOLDERS
            && match report {
                Report::Appeared => path.is_dir(),
                Report::Vanished => true,
                Report::Modified => false,
            }
        {
            self.moved.note(path, report, now);
        }
        let unread = |known: &Known| self.changed.is_some_and(|changed| changed >= known.began);
        if self.known.as_ref().is_some_and(unread) {
            self.changed = Some(now);
            return;
        }
        // An entry that came or went in a folder is reported by itself.
        if report == Report::Modified && path.is_dir() {
            return;
        }
        if let Some(folder) = repository_above(root, relative) {
            Arc::make_mut(&mut self.apart).add_repository(folder);
            self.passed = Some(now);
            return;
        }
        self.changed = Some(now);
    }

    /// Takes a change of the `.git` in `folder` below the checkout: a repository of its own came to
    /// be there or went away, unless only its state changed.
    fn notice_repository(&mut self, root: &Path, folder: &Path, report: Report, now: Instant) {
        let ignored = self.apart.covers(folder) && !self.apart.is_repository(folder);
        if ignored || report == Report::Modified {
            return;
        }
        let at = root.join(folder);
        if !holds_repository(&at) {
            // Its files belong to the checkout from now on.
            Arc::make_mut(&mut self.apart).remove(folder);
            self.moved.note(&at, Report::Appeared, now);
        }
        self.changed = Some(now);
    }
}

/// Every remembered checkout, by its root, and what the watching thread holds.
#[derive(Default)]
pub(super) struct Memory {
    checkouts: HashMap<PathBuf, Checkout>,
    /// The checkouts the watching thread watches, or watched last.
    watched: HashSet<PathBuf>,
    /// The watching thread runs.
    watching: bool,
}

impl Memory {
    pub(super) fn names(&self, root: &Path) -> Names {
        let known = self
            .checkouts
            .get(root)
            .and_then(|checkout| checkout.known.as_ref());
        match known.map(|known| &known.said) {
            Some(Said::Status { status, .. }) => Names::of(status),
            Some(Said::Failed(_)) | None => Names::default(),
        }
    }

    pub(super) fn recall(
        &mut self,
        root: &Path,
        sources: &Sources,
        counted: bool,
        now: Instant,
    ) -> Recall {
        let checkout = self.checkout(root, now);
        let same = |known: &Known| sources.are_of_the_folder_in(&known.sources);
        if !checkout.known.as_ref().is_none_or(same) {
            // A watch may have gone along with the folder that was moved from here.
            *checkout = Checkout::new(now);
        }
        checkout.recall(sources, counted, now)
    }

    pub(super) fn remember(&mut self, root: &Path, reading: Reading) {
        let now = reading.ended;
        self.forget(now);
        self.checkout(root, now).remember(root, reading);
    }

    /// The checkout at `root`, which a Client asks about now.
    fn checkout(&mut self, root: &Path, now: Instant) -> &mut Checkout {
        let checkout = self
            .checkouts
            .entry(root.to_owned())
            .or_insert_with(|| Checkout::new(now));
        checkout.asked = now;
        checkout
    }

    fn forget(&mut self, now: Instant) {
        self.checkouts
            .retain(|_, checkout| now < checkout.asked + FORGET_AFTER);
    }

    /// Whether a watching thread has to be started, which then counts as running.
    pub(super) fn takes_thread(&mut self) -> bool {
        !self.watching && {
            self.watching = self.checkouts.values().any(Checkout::is_followed);
            self.watching
        }
    }

    /// Forgets every checkout, so that nothing stays watched.
    pub(super) fn close(&mut self) {
        self.checkouts.clear();
    }

    /// What the watching thread does now.
    pub(super) fn next(&mut self, now: Instant) -> Next {
        self.forget(now);
        let ended: Vec<PathBuf> = self
            .watched
            .extract_if(|root| !self.checkouts.get(root).is_some_and(Checkout::is_watched))
            .collect();
        if !ended.is_empty() {
            return Next::Do(Task::Release(ended));
        }
        if let Some((root, checkout)) = self
            .checkouts
            .iter_mut()
            .find(|(_, checkout)| checkout.is_followed())
        {
            self.watched.insert(root.clone());
            return Next::Do(Task::Follow(Follow {
                root: root.clone(),
                begin: checkout.watch == Watch::Ordered,
                apart: Arc::clone(&checkout.apart),
                moved: std::mem::take(&mut checkout.moved),
            }));
        }
        let forgotten = self.checkouts.values().map(|known| known.asked).min();
        match forgotten.filter(|_| !self.watched.is_empty()) {
            Some(asked) => Next::Rest(asked + FORGET_AFTER),
            None => {
                self.watching = false;
                Next::End
            }
        }
    }

    /// Takes how following the checkout at `root` ended: whether folders are watched that were not
    /// before, in which changes went unnoticed until now, or why the checkout is not watched.
    pub(super) fn followed(&mut self, root: &Path, outcome: Result<bool, Refusal>, now: Instant) {
        let Some(checkout) = self.checkouts.get_mut(root) else {
            return;
        };
        match (outcome, checkout.watch) {
            (Ok(fresh), Watch::Since(_)) => {
                if fresh {
                    checkout.changed = Some(now);
                }
            }
            (Ok(_), Watch::Ordered) => {
                checkout.watch = Watch::Since(now);
                checkout.put_off = None;
            }
            // Its watch ended meanwhile.
            (Ok(_), Watch::Off | Watch::Refused(_)) => {}
            (Err(refusal), watch) => {
                if matches!(watch, Watch::Since(_)) {
                    // Changes go unnoticed from now on.
                    checkout.changed = Some(now);
                }
                checkout.watch = Watch::Refused(match refusal {
                    Refusal::Place => None,
                    Refusal::Passing => {
                        let wait = REFUSED.after(checkout.put_off);
                        checkout.put_off = Some(wait);
                        Some(now + wait)
                    }
                });
            }
        }
    }

    /// Takes one report of the system.
    pub(super) fn notice(&mut self, path: &Path, report: Report, now: Instant) {
        for (root, checkout) in &mut self.checkouts {
            checkout.notice(root, path, report, now);
        }
    }

    /// Changes at or below `path`, or anywhere, went unreported.
    pub(super) fn lost(&mut self, path: Option<&Path>, now: Instant) {
        for (root, checkout) in &mut self.checkouts {
            if path.is_none_or(|path| path.starts_with(root) || root.starts_with(path)) {
                checkout.changed = Some(now);
                checkout.moved.lose(now);
            }
        }
    }

    /// The watch that covers `path`, or every watch, ended by itself.
    pub(super) fn broke(&mut self, path: Option<&Path>, now: Instant) {
        let broken: Vec<PathBuf> = self
            .checkouts
            .iter()
            .filter(|(root, checkout)| {
                matches!(checkout.watch, Watch::Since(_))
                    && path.is_none_or(|path| path.starts_with(root))
            })
            .map(|(root, _)| root.clone())
            .collect();
        for root in broken {
            self.followed(&root, Err(Refusal::Passing), now);
        }
    }

    /// The watching thread ended, or could not start, and its watches with it.
    pub(super) fn thread_ended(&mut self, now: Instant) {
        self.watching = false;
        self.watched.clear();
        for checkout in self.checkouts.values_mut() {
            if checkout.is_watched() {
                checkout.watch = Watch::Refused(Some(now + REFUSED.0));
                checkout.changed = Some(now);
            }
        }
    }
}

#[cfg(test)]
mod tests;
