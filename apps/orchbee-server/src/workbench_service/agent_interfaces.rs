//! The Agent interfaces one Client connection reads. Each `interface` stream of the Panel Agent
//! protocol holds the terminal its Presentation shows while it stays open: located again at most
//! once a second while the stream is evaluated, and released when the stream closes or fails or
//! the connection ends. The Server reads a terminal's screen into a surface only while a stream
//! holds it.

use crate::local_terminal_service::InterfaceStream;
use orchbee_workbench_protocol::{
    AgentInterface, PanelAgentFailure, PresentationBinding, TerminalPresentationId,
    WorkbenchRequestId,
};
use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// How long a located terminal stands before a stream's evaluation locates it again.
const RELOCATE_AFTER: Duration = Duration::from_secs(1);

/// The open interface streams of one Client connection, by request.
#[derive(Default)]
pub(crate) struct AgentInterfaces {
    streams: Mutex<HashMap<WorkbenchRequestId, Stream>>,
}

struct Stream {
    presentation: TerminalPresentationId,
    located: Instant,
    stream: InterfaceStream,
}

impl AgentInterfaces {
    fn streams(&self) -> MutexGuard<'_, HashMap<WorkbenchRequestId, Stream>> {
        self.streams.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the stream `request` of `presentation` reads now, from the terminal it held when that
    /// was located within the last second, else from where `locate`, which runs without the lock,
    /// finds the Presentation's terminal now.
    pub(crate) fn answer(
        &self,
        request: &WorkbenchRequestId,
        presentation: &TerminalPresentationId,
        locate: impl FnOnce(Option<InterfaceStream>) -> Result<InterfaceStream, PanelAgentFailure>,
    ) -> Result<(Option<PresentationBinding>, AgentInterface), PanelAgentFailure> {
        let now = Instant::now();
        let held = self.streams().remove(request);
        let held = held.filter(|held| held.presentation == *presentation);
        let stream = match held {
            Some(held) if now.duration_since(held.located) < RELOCATE_AFTER => held,
            held => Stream {
                presentation: presentation.clone(),
                located: now,
                stream: locate(held.map(|held| held.stream))?,
            },
        };
        let answer = stream.stream.read();
        self.streams().insert(request.clone(), stream);
        Ok(answer)
    }

    /// Releases the terminal the stream `request` held, which closed.
    pub(crate) fn end(&self, request: &WorkbenchRequestId) {
        let ended = self.streams().remove(request);
        drop(ended);
    }
}
