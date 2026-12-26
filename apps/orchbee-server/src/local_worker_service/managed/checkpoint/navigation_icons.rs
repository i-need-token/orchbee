//! Keeps the Session's record of icon choices in step with the Session. Loading the store reads
//! the record, and the Session's terminal service takes its choices before the saver starts and
//! any Client is served. The saver then looks at the choices on every poll and writes the record
//! once a change has waited [`DEBOUNCE`]; each final capture writes it at once. It runs on the
//! saver thread or the stopping thread, never on a Client request or under the Session gate.
//!
//! The record is the person's own: one a later release wrote is never replaced, and a record this
//! build cannot read stays until a change replaces it. A write that fails is reported once by its
//! stage and cause, never with a choice, and fails no save, stop or restart: the record then keeps
//! the choices it held, and the next look tries again.

use crate::{
    local_terminal_service::LocalTerminalService,
    navigation_icon_record::{self, NavigationIconRecord, Read},
};
use orchbee_local_runtime::SessionStore;
use std::{
    io,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

/// How long the first change waits before the record is written; later changes ride along.
const DEBOUNCE: Duration = Duration::from_millis(500);
const RETRY: Duration = Duration::from_secs(1);

pub(in crate::local_worker_service::managed) struct Writer {
    store: Arc<Mutex<SessionStore>>,
    /// The choices the record kept, until the Session's terminal service takes them.
    kept: Option<NavigationIconRecord>,
    /// Whether the terminal service took what the record kept. Nothing is written before: the
    /// Session's choices are not known yet.
    restored: bool,
    /// Members a later release added to the record, written back unchanged.
    extensions: serde_json::Map<String, serde_json::Value>,
    /// The record stays as it is: a later release wrote it, or the Session could not take its
    /// choices.
    untouched: bool,
    /// The revision of the choices the record holds; `None` while it holds other choices.
    written: Option<u64>,
    due: Option<Instant>,
    /// The failure last reported, so one that repeats is reported once.
    reported: Option<(&'static str, String)>,
}

impl Writer {
    /// Reads the record `store` keeps. A record that cannot be read counts as none.
    pub(super) fn load(store: Arc<Mutex<SessionStore>>) -> Self {
        let read = store
            .lock()
            .map_err(|_| io::Error::other("checkpoint store failed"))
            .and_then(|store| store.read_navigation_icons());
        let mut writer = Self {
            store,
            kept: None,
            restored: false,
            extensions: serde_json::Map::new(),
            untouched: false,
            written: None,
            due: None,
            reported: None,
        };
        match read.map(|bytes| bytes.as_deref().map(navigation_icon_record::decode)) {
            Ok(None) => {}
            Ok(Some(Read::Kept(record))) => writer.kept = Some(record),
            Ok(Some(Read::Newer)) => {
                writer.untouched = true;
                eprintln!(
                    "orchbee-server diagnostic component=checkpoint operation=navigation-icons stage=read cause=later-version"
                );
            }
            Ok(Some(Read::Unusable)) => {
                eprintln!(
                    "orchbee-server diagnostic component=checkpoint operation=navigation-icons stage=read cause=unusable"
                );
            }
            Err(error) => writer.report("read", &error),
        }
        writer
    }

    /// Gives `terminals` the choices the record kept, once. The record is written again when it
    /// held a choice the Session no longer keeps.
    pub(super) fn restore(&mut self, terminals: &LocalTerminalService) {
        if std::mem::replace(&mut self.restored, true) {
            return;
        }
        let complete = match self.kept.take() {
            Some(record) => {
                self.extensions = record.extensions;
                match terminals.restore_navigation_icons(record.projects, record.workspaces) {
                    Ok(complete) => complete,
                    Err(error) => {
                        self.report("restore", &error);
                        self.untouched = true;
                        return;
                    }
                }
            }
            None => true,
        };
        self.written = if complete {
            terminals.navigation_icons_revision().ok()
        } else {
            None
        };
    }

    /// One look from the saver: notes a change and writes once the first unwritten change waited
    /// [`DEBOUNCE`].
    pub(super) fn look(&mut self, terminals: &LocalTerminalService) {
        if self.untouched || !self.restored {
            return;
        }
        let now = Instant::now();
        match terminals.navigation_icons_revision() {
            Ok(revision) if self.written != Some(revision) => {
                self.due.get_or_insert(now + DEBOUNCE);
            }
            Ok(_) => {}
            Err(error) => {
                self.report("capture", &error);
                return;
            }
        }
        if self.due.is_some_and(|due| now >= due) {
            self.due = if self.write(terminals) {
                None
            } else {
                Some(now + RETRY)
            };
        }
    }

    /// The write a final capture makes, whatever the schedule. A failure is reported only.
    pub(super) fn write_final(&mut self, terminals: &LocalTerminalService) {
        if self.untouched || !self.restored {
            return;
        }
        self.due = None;
        let _ = self.write(terminals);
    }

    /// Forgets what was last published, so the next look publishes even unchanged choices: a
    /// restart's successor may have replaced the record while it held the store.
    pub(super) fn forget_written(&mut self) {
        self.written = None;
    }

    /// Whether the record holds the choices as they stand.
    fn write(&mut self, terminals: &LocalTerminalService) -> bool {
        let icons = match terminals.navigation_icons_capture() {
            Ok(icons) => icons,
            Err(error) => {
                self.report("capture", &error);
                return false;
            }
        };
        let revision = icons.revision.value();
        if self.written == Some(revision) {
            return true;
        }
        let Some(bytes) = navigation_icon_record::encode(&icons, &self.extensions) else {
            self.report("bound", &io::ErrorKind::FileTooLarge.into());
            return false;
        };
        let published = self
            .store
            .lock()
            .map_err(|_| io::Error::other("checkpoint store failed"))
            .and_then(|mut store| {
                store.publish_navigation_icons(&bytes, |bytes| {
                    matches!(navigation_icon_record::decode(bytes), Read::Kept(_))
                })
            });
        match published {
            Ok(()) => {
                self.written = Some(revision);
                self.reported = None;
                true
            }
            Err(error) => {
                self.report("save", &error);
                false
            }
        }
    }

    fn report(&mut self, stage: &'static str, error: &io::Error) {
        let cause = format!("io:{:?}", error.kind());
        if self
            .reported
            .as_ref()
            .is_some_and(|(reported, previous)| *reported == stage && *previous == cause)
        {
            return;
        }
        eprintln!(
            "orchbee-server diagnostic component=checkpoint operation=navigation-icons stage={stage} cause={cause}"
        );
        self.reported = Some((stage, cause));
    }
}
