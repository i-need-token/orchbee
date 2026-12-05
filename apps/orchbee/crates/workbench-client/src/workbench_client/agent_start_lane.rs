//! The native start workflow behind the start port: one Agent startup workflow on its own thread
//! over the Session's Client Connection, woken by its cancellation stream.

// module-layer: workflow

use std::time::Instant;

use orchbee_local_ipc::{AsLocalIo, LocalStream};

use crate::{
    agent_board::start::jobs::{RunRequest, StartRun},
    agent_start::Request,
    background_thread::BackgroundThread,
    local_client::{LocalClientOrigin, LocalOperationClock},
};

pub(super) struct Run {
    wake: LocalStream,
    task: BackgroundThread,
    cancelled: bool,
}

impl Run {
    pub(super) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        run: RunRequest,
    ) -> std::io::Result<Self> {
        let RunRequest {
            panel,
            provider,
            deadline,
            progress,
            reports,
        } = run;
        let (reader, wake) = LocalStream::pair()?;
        let task = BackgroundThread::spawn("orchbee-agent-start", move || {
            let report = crate::agent_start::run_on_origin(
                Request::new(None, provider, Vec::new()),
                Instant::now(),
                deadline,
                Some(reader.as_local_io()),
                &origin,
                clock,
                panel,
                &|value| {
                    if let Ok(mut progress) = progress.lock() {
                        *progress = Some(value);
                    }
                },
            );
            let _ = reports.send(report);
        })?;
        Ok(Self {
            wake,
            task,
            cancelled: false,
        })
    }
}

impl StartRun for Run {
    fn cancel(&mut self) {
        if self.cancelled {
            return;
        }
        self.cancelled = true;
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
    }

    fn join(&mut self) {
        let _ = self.task.join();
    }

    fn join_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.task.join_before(deadline)
    }
}

impl Drop for Run {
    fn drop(&mut self) {
        self.cancel();
    }
}
