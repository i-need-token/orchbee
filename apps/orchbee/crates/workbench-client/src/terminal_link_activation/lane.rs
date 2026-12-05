//! The native lane behind the link activation port: fresh reads and one external effect on the
//! lane's own Client Connection.

use std::{
    sync::{
        Arc,
        atomic::{AtomicU8, Ordering},
        mpsc::{self, Receiver, SyncSender, TrySendError},
    },
    time::Instant,
};

use crate::{
    local_client::{LocalClientOrigin, LocalOperationClock, cancellation::Cancellation},
    machine_observation,
    terminal_link_activation::{
        Activation, Guard, ReadAttachment,
        browser::{Error as BrowserError, SystemBrowser},
        context,
        driver::{Job, LinkLane, Notice, Refusal},
        plugin,
    },
};
use orchbee_local_ipc::{AsLocalIo, LocalStream};

use crate::background_thread::BackgroundThread;
use orchbee_workbench_protocol::PluginLinkCatalogGuard;

pub(crate) struct Lane {
    sender: Option<SyncSender<Job>>,
    outcomes: Receiver<Notice>,
    wake: LocalStream,
    stopping: Arc<AtomicU8>,
    task: BackgroundThread,
}

impl Lane {
    pub(crate) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
    ) -> std::io::Result<Self> {
        let (sender, commands) = mpsc::sync_channel::<Job>(1);
        let (output, outcomes) = mpsc::sync_channel(1);
        let (reader, wake) = LocalStream::pair()?;
        let stopping = Arc::new(AtomicU8::new(0));
        let stop = Arc::clone(&stopping);
        let task = BackgroundThread::spawn("orchbee-link-activation", move || {
            let mut browser = SystemBrowser;
            while let Ok(job) = commands.recv() {
                if stop.load(Ordering::Acquire) != 0 {
                    break;
                }
                let result = execute(&origin, &clock, &reader, &stop, &job, &mut browser);
                if output.send(result).is_err() {
                    break;
                }
            }
        })?;
        Ok(Self {
            sender: Some(sender),
            outcomes,
            wake,
            stopping,
            task,
        })
    }
}

impl LinkLane for Lane {
    fn send(&self, job: Job) -> Result<(), Refusal> {
        let Some(sender) = self.sender.as_ref() else {
            return Err(Refusal::Ended);
        };
        match sender.try_send(job) {
            Ok(()) => Ok(()),
            Err(TrySendError::Full(_)) => Err(Refusal::Busy),
            Err(TrySendError::Disconnected(_)) => Err(Refusal::Ended),
        }
    }

    fn take_outcome(&self) -> Option<Notice> {
        self.outcomes.try_recv().ok()
    }

    fn finished(&self) -> bool {
        self.task.is_finished()
    }

    fn interrupt(&mut self) {
        self.stopping.store(1, Ordering::Release);
        self.sender.take();
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
    }

    /// Process exit: observes the thread's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.interrupt();
        self.task.join_before(deadline)
    }

    /// Joins the interrupted thread; only Client retirement waits here.
    fn close(mut self: Box<Self>) {
        self.interrupt();
        let _ = self.task.join();
    }
}
impl Drop for Lane {
    fn drop(&mut self) {
        // Only close and stop_before wait; an unfinished thread is detached here.
        self.interrupt();
    }
}

struct LaneGuard<'a> {
    clock: &'a LocalOperationClock,
    wake: &'a LocalStream,
    stopping: &'a AtomicU8,
}

impl Guard for LaneGuard<'_> {
    type Error = ();

    fn check(&mut self, deadline: Instant) -> Result<(), Self::Error> {
        if self.stopping.load(Ordering::Acquire) != 0 || self.clock.now() >= deadline {
            Err(())
        } else {
            Ok(())
        }
    }

    fn wake(&self) -> Option<orchbee_local_ipc::LocalIo<'_>> {
        Some(self.wake.as_local_io())
    }
}

/// One-shot external browser submission boundary, replaced by a recording port in tests.
trait BrowserPort {
    /// Submit the URL once and report whether the platform accepted that request.
    fn open(&mut self, url: &str) -> Result<(), BrowserError>;
}

impl BrowserPort for SystemBrowser {
    fn open(&mut self, url: &str) -> Result<(), BrowserError> {
        SystemBrowser::open(self, url)
    }
}

enum EffectHandoff {
    Plugin(Result<Activation, plugin::Error<()>>),
    NoHandler,
}

fn execute(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    wake: &LocalStream,
    stopping: &AtomicU8,
    job: &Job,
    browser: &mut impl BrowserPort,
) -> Notice {
    let mut guard = LaneGuard {
        clock,
        wake,
        stopping,
    };
    if guard.check(job.deadline).is_err() {
        return Notice::Failed;
    }
    let Ok(mut client) =
        origin.lane_before_cancellable(job.deadline, clock.clone(), Some(wake.as_local_io()))
    else {
        return Notice::Failed;
    };
    let Ok(snapshot) = machine_observation::snapshot(
        &mut client,
        job.deadline,
        Cancellation::new(Some(wake.as_local_io())),
    ) else {
        return Notice::Failed;
    };
    if job.source.snapshot_member(&snapshot).is_none() {
        return Notice::Failed;
    }
    let resolved = {
        let Ok(mut reader) = ReadAttachment::open(
            &mut client,
            &snapshot,
            &job.source,
            job.deadline,
            &mut guard,
        ) else {
            return Notice::Failed;
        };
        let result = reader.resolve(job.column, job.row, job.viewport.clone());
        if !reader.detach() {
            return Notice::Failed;
        }
        match result {
            Ok(result) => result,
            Err(_) => return Notice::Failed,
        }
    };
    let Some(url) = resolved.url.as_deref() else {
        return Notice::NoLink;
    };
    if plugin::validate_url::<()>(url).is_err() {
        return Notice::Failed;
    }
    let selection = match plugin::select_click(url, job.deadline, &mut guard) {
        Ok(selection) => selection,
        Err(_) => return Notice::Failed,
    };
    let initial_catalog = selection.catalog;
    let preflight = match selection.selection {
        Some(selection) => {
            let Ok(preflight) = plugin::Preflight::new::<()>(url, selection) else {
                return Notice::Failed;
            };
            Some(preflight)
        }
        None => None,
    };

    // Effect handoff gets a fresh canonical membership and a fresh attachment
    // read. It validates the same URL/carrier; it never adopts a replacement.
    let Ok(current) = machine_observation::snapshot(
        &mut client,
        job.deadline,
        Cancellation::new(Some(wake.as_local_io())),
    ) else {
        return Notice::Failed;
    };
    if job.source.snapshot_member(&current).is_none() {
        return Notice::Failed;
    }
    let (handoff, observed_context) = {
        let Ok(mut reader) =
            ReadAttachment::open(&mut client, &current, &job.source, job.deadline, &mut guard)
        else {
            return Notice::Failed;
        };
        let context = match preflight.as_ref() {
            Some(preflight) => match reader.observe_context(
                &current,
                &job.source.member,
                preflight.provided_context(),
            ) {
                Ok(context) => Some(context),
                Err(_) => return Notice::Failed,
            },
            None => None,
        };
        let result = reader.resolve(job.column, job.row, job.viewport.clone());
        if !reader.detach() {
            return Notice::Failed;
        }
        (result, context)
    };
    if !matches!(handoff, Ok(ref current) if current == &resolved) {
        return Notice::Failed;
    }
    if context::fence_member(
        &mut client,
        &current,
        &job.source.member,
        job.deadline,
        &mut guard,
    )
    .is_err()
    {
        return Notice::Failed;
    }

    match preflight {
        Some(preflight) => {
            let Some(context) = observed_context else {
                return Notice::Failed;
            };
            let Ok(invocation) = preflight.finish::<()>(context) else {
                return Notice::Failed;
            };
            settle_effect(
                EffectHandoff::Plugin(plugin::submit(
                    &mut client,
                    &current,
                    invocation,
                    job.deadline,
                    &mut guard,
                )),
                url,
                browser,
            )
        }
        None if browser_url(url) => {
            if guard.check(job.deadline).is_err() {
                Notice::Failed
            } else if let Ok(current) = plugin::select_click(url, job.deadline, &mut guard) {
                // No-handler is an effect-handoff fact. A newly matching
                // entry or any catalog publication refuses the browser route
                // instead of bypassing frozen plugin priority.
                if guard.check(job.deadline).is_err() {
                    Notice::Failed
                } else {
                    settle_browser(&initial_catalog, current, url, browser)
                }
            } else {
                Notice::Failed
            }
        }
        None => Notice::Failed,
    }
}

fn settle_browser(
    initial: &PluginLinkCatalogGuard,
    current: plugin::SelectionSnapshot,
    url: &str,
    browser: &mut impl BrowserPort,
) -> Notice {
    if current.catalog != *initial || current.selection.is_some() {
        Notice::Failed
    } else {
        settle_effect(EffectHandoff::NoHandler, url, browser)
    }
}

fn settle_effect(handoff: EffectHandoff, url: &str, browser: &mut impl BrowserPort) -> Notice {
    match handoff {
        EffectHandoff::Plugin(Ok(Activation::Started { .. })) => Notice::Handled,
        EffectHandoff::Plugin(Ok(Activation::Failed { .. })) => Notice::Failed,
        EffectHandoff::Plugin(Ok(Activation::Unknown { .. })) => Notice::Unknown,
        EffectHandoff::Plugin(Ok(Activation::NoLink | Activation::NoHandler) | Err(_)) => {
            Notice::Failed
        }
        EffectHandoff::NoHandler if browser_url(url) => match browser.open(url) {
            Ok(()) => Notice::Opened,
            Err(BrowserError::Unsupported) => Notice::Unsupported,
            Err(BrowserError::Failed) => Notice::Failed,
        },
        EffectHandoff::NoHandler => Notice::Failed,
    }
}

fn browser_url(url: &str) -> bool {
    url.starts_with("http://") || url.starts_with("https://")
}

#[cfg(test)]
mod tests;
