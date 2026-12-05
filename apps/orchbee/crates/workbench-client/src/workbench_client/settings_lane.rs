//! Settings observes pushed snapshots in revision order and submits each explicit edit exactly
//! once, through the Workbench port.

// module-layer: workflow

use crate::{
    local_client::LocalOperationClock,
    native_settings::Token,
    workbench_port::{PendingReply, RecordStream, StreamEvent, WorkbenchPort},
};
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, SettingsOperation, SettingsOutcome, SettingsRequest,
    SettingsResult, SettingsSnapshot, StreamMode, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, read_workbench_response,
};
use std::{io, rc::Rc, sync::Mutex, time::Duration};

pub(super) struct Job {
    pub(super) token: Token,
    pub(super) request: SettingsRequest,
}
pub(super) struct Reply {
    pub(super) token: Token,
    pub(super) result: Result<SettingsResult, bool>,
}
struct Pending {
    token: Token,
    id: WorkbenchRequestId,
    request: Box<dyn PendingReply>,
}
struct State {
    origin: Rc<dyn WorkbenchPort>,
    clock: LocalOperationClock,
    session: SessionId,
    subscription: Box<dyn RecordStream>,
    pending: Option<Pending>,
    reply: Option<Reply>,
    observation: Option<SettingsSnapshot>,
    /// The newest revision observed; a snapshot no newer is dropped.
    observed: Option<u64>,
}
pub(super) struct Lane {
    state: Mutex<Option<State>>,
}
impl Lane {
    pub(super) fn spawn(
        origin: Rc<dyn WorkbenchPort>,
        clock: LocalOperationClock,
        session: SessionId,
    ) -> io::Result<Self> {
        let subscription = observe(&*origin, &session)?;
        Ok(Self {
            state: Mutex::new(Some(State {
                origin,
                clock,
                session,
                subscription,
                pending: None,
                reply: None,
                observation: None,
                observed: None,
            })),
        })
    }
    pub(super) fn submit(&self, job: Job) -> bool {
        let Ok(mut state) = self.state.lock() else {
            return false;
        };
        let Some(state) = state.as_mut() else {
            return false;
        };
        state.poll();
        if state.pending.is_some() || state.reply.is_some() {
            return false;
        }
        let id = job.request.request_id.clone();
        match state.origin.request(
            &WorkbenchRequest::Settings(job.request),
            state.clock.now() + Duration::from_secs(2),
            state.clock.clone(),
        ) {
            Ok(request) => {
                state.pending = Some(Pending {
                    token: job.token,
                    id,
                    request,
                })
            }
            Err(_) => {
                state.reply = Some(Reply {
                    token: job.token,
                    result: Err(false),
                })
            }
        }
        true
    }
    pub(super) fn take(&self) -> Option<Reply> {
        let mut state = self.state.lock().ok()?;
        let state = state.as_mut()?;
        state.poll();
        state.reply.take()
    }
    pub(super) fn take_observation(&self) -> Option<SettingsSnapshot> {
        let mut state = self.state.lock().ok()?;
        let state = state.as_mut()?;
        state.poll();
        state.observation.take()
    }
    pub(super) fn close(&mut self) {
        self.state
            .get_mut()
            .unwrap_or_else(|error| error.into_inner())
            .take();
    }
}
impl Drop for Lane {
    fn drop(&mut self) {
        self.close();
    }
}
fn observe(origin: &dyn WorkbenchPort, session: &SessionId) -> io::Result<Box<dyn RecordStream>> {
    origin.subscribe(
        &WorkbenchRequest::Settings(SettingsRequest {
            protocol_version: ProtocolVersion,
            request_id: observation_id(),
            session_id: session.clone(),
            operation: SettingsOperation::Read {},
        }),
        StreamMode::State,
    )
}
fn observation_id() -> WorkbenchRequestId {
    WorkbenchRequestId::parse("ffff0000000000000000000000000001").expect("nonzero read identity")
}
impl State {
    fn poll(&mut self) {
        loop {
            match self.subscription.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => {
                    if let Ok(WorkbenchResponse::Settings(reply)) =
                        read_workbench_response(&mut io::Cursor::new(bytes))
                        && reply.request_id == observation_id()
                        && reply.session_id == self.session
                    {
                        self.observe(&reply);
                    }
                }
                Ok(Some(StreamEvent::Gap | StreamEvent::Disconnected)) => {}
                Ok(None) | Err(_) => break,
            }
        }
        let Some(pending) = &self.pending else {
            return;
        };
        let Some(result) = pending.request.poll() else {
            return;
        };
        let result = match result {
            Ok(WorkbenchResponse::Settings(reply))
                if reply.request_id == pending.id && reply.session_id == self.session =>
            {
                Ok(reply)
            }
            Ok(_) => Err(true),
            Err(submitted) => Err(submitted),
        };
        let pending = self.pending.take().expect("pending request");
        if let Ok(reply) = &result {
            self.observe(reply);
        }
        self.reply = Some(Reply {
            token: pending.token,
            result,
        });
    }
    fn observe(&mut self, reply: &SettingsResult) {
        let (SettingsOutcome::Current { snapshot } | SettingsOutcome::Edited { snapshot, .. }) =
            &reply.outcome
        else {
            return;
        };
        let revision = snapshot.revision.value();
        if self.observed.is_none_or(|observed| observed < revision) {
            self.observed = Some(revision);
            self.observation = Some(snapshot.as_ref().clone());
        }
    }
}
