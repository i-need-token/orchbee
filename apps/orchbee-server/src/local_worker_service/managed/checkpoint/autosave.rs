//! One managed writer. Disk I/O never runs on a Client request or under the Session gate. A change
//! of the Workbench revision, of the Presentations a machine stopped, of the identities the Session
//! gave out, of what counts as still there though it just ended or of what another machine told of
//! its Agents' sessions is saved once it waited [`DEBOUNCE`], and each save reports the stops it
//! holds. What an Agent does may begin or open a conversation: it is saved once the Agent's files
//! had [`STORED`] to name it.
use crate::{
    local_terminal_service::{CheckpointMark, LocalTerminalService},
    session_coordinator::JustEnded,
};
use orchbee_local_runtime::SessionStore;
use orchbee_server::WorkbenchCheckpoint;
use orchbee_workbench_protocol::WorkerId;
use std::{
    io,
    sync::{Arc, Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};

const DEBOUNCE: Duration = Duration::from_millis(500);
const PERIOD: Duration = Duration::from_secs(30);
/// How long after an Agent did something its files surely name the conversation it is in.
const STORED: Duration = Duration::from_secs(1);
/// The longest that what Agents do waits while they go on, and the least between two saves of it.
const AGENTS: Duration = Duration::from_secs(5);
const POLL: Duration = Duration::from_millis(50);
const RETRY: Duration = Duration::from_secs(1);
/// The most one background save spends capturing terminal output before it saves anyway.
const OUTPUT_CAPTURE: Duration = Duration::from_secs(5);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum SaveKind {
    Background,
    Final,
}

fn should_publish(kind: SaveKind, matches_suppressed_initial: bool) -> bool {
    kind == SaveKind::Final || !matches_suppressed_initial
}

/// The save that is due.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Due {
    /// One with what terminals show.
    Whole,
    /// One for what Agents did, which leaves that as it was kept last.
    Agents,
}

struct Schedule {
    mark: Option<CheckpointMark>,
    dirty: Option<Instant>,
    /// When Agents first and last did what a save may not hold yet.
    agents: Option<(Instant, Instant)>,
    saved: Instant,
    periodic: Instant,
    retry: Option<Instant>,
}
impl Schedule {
    fn new(now: Instant) -> Self {
        Self {
            mark: None,
            dirty: Some(now + DEBOUNCE),
            agents: None,
            saved: now,
            periodic: now + PERIOD,
            retry: None,
        }
    }
    fn observe(&mut self, mark: CheckpointMark, now: Instant) {
        let Some(known) = self.mark.replace(mark) else {
            return;
        };
        let agents = mark.agents;
        if known.agents != agents {
            self.agents = Some((self.agents.map_or(now, |(first, _)| first), now));
        }
        if (CheckpointMark { agents, ..known }) != mark {
            self.dirty = Some(now + DEBOUNCE);
        }
    }
    fn due(&self, now: Instant) -> Option<Due> {
        if self.retry.is_some_and(|retry| now < retry) {
            return None;
        }
        if self.dirty.is_some_and(|due| now >= due) || now >= self.periodic {
            return Some(Due::Whole);
        }
        let (first, last) = self.agents?;
        let due = (last + STORED).min(first + AGENTS).max(self.saved + AGENTS);
        (now >= due).then_some(Due::Agents)
    }
    fn captured(&mut self, due: Due, mark: CheckpointMark, now: Instant) {
        self.observe(mark, now);
        if due == Due::Whole {
            self.dirty = None;
            self.periodic = now + PERIOD;
        }
        // The Agent's files may not have named the newest yet.
        self.agents = (self.agents)
            .filter(|(_, last)| now.saturating_duration_since(*last) < STORED)
            .map(|(_, last)| (last, last));
        self.saved = now;
        self.retry = None;
    }
    fn failed(&mut self, now: Instant) {
        self.retry = Some(now + RETRY);
        self.dirty = Some(now + RETRY);
    }
}

pub(in crate::local_worker_service::managed) struct Saver {
    stop: mpsc::Sender<()>,
    join: Option<thread::JoinHandle<()>>,
    stopping: bool,
    failed_join: bool,
}
impl Saver {
    pub(in crate::local_worker_service::managed) fn start(
        store: Arc<Mutex<SessionStore>>,
        terminals: Arc<LocalTerminalService>,
        worker: WorkerId,
        suppress_initial_empty: bool,
        bindings: Arc<Mutex<super::bindings::Writer>>,
        icons: Arc<Mutex<super::navigation_icons::Writer>>,
    ) -> io::Result<Self> {
        let mut suppressed_payload = if suppress_initial_empty {
            let (_, bytes) = terminals.cached_checkpoint(&worker, JustEnded::StillThere)?;
            Some(bytes)
        } else {
            None
        };
        Self::spawn(move |receive| {
            let mut schedule = Schedule::new(Instant::now());
            let mut last_error = None;
            loop {
                // Cancellation also fences a capture that has not begun. A write in progress must
                // return before join can authorize the final clean-stop capture.
                match receive.try_recv() {
                    Ok(()) | Err(mpsc::TryRecvError::Disconnected) => break,
                    Err(mpsc::TryRecvError::Empty) => {}
                }
                let now = Instant::now();
                let result = (|| -> io::Result<bool> {
                    schedule.observe(terminals.checkpoint_mark()?, now);
                    let Some(due) = schedule.due(now) else {
                        return Ok(false);
                    };
                    if due == Due::Whole {
                        terminals.capture_kept_output_within(OUTPUT_CAPTURE);
                    }
                    let (mark, bytes) =
                        terminals.cached_checkpoint(&worker, JustEnded::StillThere)?;
                    schedule.captured(due, mark, now);
                    if !publish_for_kind(
                        &store,
                        &bytes,
                        SaveKind::Background,
                        suppressed_payload.as_deref() == Some(bytes.as_slice()),
                    )? {
                        return Ok(false);
                    }
                    suppressed_payload = None;
                    terminals.after_checkpoint_save(&bytes);
                    terminals.machine_stops_saved(mark.machine_stops);
                    Ok(true)
                })();
                match result {
                    Err(error) => {
                        if last_error != Some(error.kind()) {
                            eprintln!(
                                "orchbee-server diagnostic component=checkpoint operation=autosave stage=save cause=io:{:?}",
                                error.kind()
                            );
                        }
                        last_error = Some(error.kind());
                        schedule.failed(Instant::now());
                    }
                    Ok(_) => last_error = None,
                }
                // The binding record keeps its own schedule; a failed checkpoint save never holds
                // it back.
                if let Ok(mut bindings) = bindings.lock() {
                    bindings.look(&terminals, &worker);
                }
                // So does the record of icon choices.
                if let Ok(mut icons) = icons.lock() {
                    icons.look(&terminals, Instant::now());
                }
                match receive.recv_timeout(POLL) {
                    Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                }
            }
        })
    }

    fn spawn(run: impl FnOnce(mpsc::Receiver<()>) + Send + 'static) -> io::Result<Self> {
        let (stop, receive) = mpsc::channel();
        let join = thread::Builder::new()
            .name("workbench-checkpoint".into())
            .spawn(move || run(receive))?;
        Ok(Self {
            stop,
            join: Some(join),
            stopping: false,
            failed_join: false,
        })
    }

    pub(in crate::local_worker_service::managed) fn stop_before(
        &mut self,
        deadline: Instant,
    ) -> io::Result<()> {
        if !self.stopping {
            self.stopping = true;
            let _ = self.stop.send(());
        }
        if self.failed_join {
            return Err(io::Error::other("checkpoint saver panicked"));
        }
        while self.join.as_ref().is_some_and(|join| !join.is_finished()) {
            if Instant::now() >= deadline {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(10));
        }
        if let Some(join) = self.join.take()
            && join.join().is_err()
        {
            self.failed_join = true;
            return Err(io::Error::other("checkpoint saver panicked"));
        }
        Ok(())
    }
}

fn publish(store: &Mutex<SessionStore>, bytes: &[u8]) -> io::Result<()> {
    store
        .lock()
        .map_err(|_| io::Error::other("checkpoint store failed"))?
        .publish_validated(bytes, |payload| WorkbenchCheckpoint::parse(payload).is_ok())
}

fn publish_for_kind(
    store: &Mutex<SessionStore>,
    bytes: &[u8],
    kind: SaveKind,
    matches_suppressed_initial: bool,
) -> io::Result<bool> {
    if !should_publish(kind, matches_suppressed_initial) {
        return Ok(false);
    }
    publish(store, bytes)?;
    Ok(true)
}

pub(super) fn publish_final(store: &Mutex<SessionStore>, bytes: &[u8]) -> io::Result<()> {
    // Explicit clean stop confirms the current workspace even when it still matches the
    // all-invalid empty fallback that background publication suppresses.
    match publish_for_kind(store, bytes, SaveKind::Final, true)? {
        true => Ok(()),
        false => Err(io::Error::other("final checkpoint was suppressed")),
    }
}

#[cfg(test)]
mod tests;
