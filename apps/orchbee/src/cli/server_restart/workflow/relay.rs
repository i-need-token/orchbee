//! The relay of a person's restart to the Session's own Server, which runs it as its restart
//! helper: from the Server's place, outside every Job a terminal's programs run in, and with the
//! environment, and so the configuration location, the Session started with, never the
//! requester's. The request names the Client of the cohort this program's own restart would start
//! from, so the Session moves to this build as that restart would move it. The requester then
//! watches the `restarts` member of the Session's `query` for the run its ticket joined, and reports
//! the managed machines that run waits for. A Server that predates the relay, runs without a
//! lifecycle owner or cannot start that Client leaves the restart to this program. A request that joined the Server's own move, which
//! refuses where a Terminal Host needs replacing, asks once more for a restart of its own.
use super::{Endpoint, MACHINES, cancelled, entropy, look, running_server};
use crate::cli::console_interrupt::ArmedSignals;
use crate::cli::server_restart::{DEADLINE, FailedPhase, Refusal, Restart, reply};
use orchbee_connection_handshake::{
    EnvironmentName, HandoverOutcome, HandoverRefusal, HandoverTicket, ProcessEntry, QueryResult,
};
use orchbee_local_client_protocol::HandoverReply;
use orchbee_local_runtime::{CohortArtifact, ModeCheckedLocalSessionRendezvous as Rendezvous};
use serde_json::Value;
use std::{
    num::NonZeroU32,
    thread,
    time::{Duration, Instant},
};

/// The `query` extension that lists the restart helper's runs that requests wait on.
const RESTARTS: &str = "restarts";
/// How long the relayed request may take.
const ASK: Duration = Duration::from_secs(2);
/// How often the Session is looked at while its Server's helper runs.
const WATCH: Duration = Duration::from_millis(500);
/// The longest one run is watched: the helper's wait for managed machines and its own deadline,
/// with room for the helper to start.
const WATCHED: Duration = MACHINES
    .saturating_add(DEADLINE)
    .saturating_add(Duration::from_secs(30));
/// How long the Session's endpoint may stay gone before no Server is judged to serve it.
const GONE: Duration = Duration::from_secs(30);
/// How long the Server's answers may leave a request's ticket out of its runs before the request is
/// judged lost.
const MISSING: Duration = Duration::from_secs(5);

/// How the run a request joined ended for it.
enum Watched {
    Ended(Restart),
    /// The Server's own move refused for a Terminal Host the active release requires replacing,
    /// which a person's restart may leave running.
    AutomaticHost,
}

/// Relays the restart to the Server that answered `first`, naming the Client of the
/// [`restart_cohort`](super::restart_cohort), which is read before `deadline`, and watches the run
/// the request joined to its end. `None` when that Server does not run restarts for that Client, or
/// no such cohort is found, so this program runs the restart itself.
pub(super) fn relay(
    session: &Rendezvous,
    environment: &EnvironmentName,
    first: &QueryResult,
    deadline: Instant,
    signals: &mut ArmedSignals,
    progress: &mut dyn FnMut(u32),
    machines_pending: &mut Option<u32>,
) -> Option<Restart> {
    let server = running_server(first)?.pid;
    let client = super::restart_cohort(deadline)?.executable(CohortArtifact::Client);
    let client = client.to_str()?;
    let mut asked_again = false;
    loop {
        let ticket = HandoverTicket::from_bytes(entropy()?);
        let reply = orchbee_local_client_protocol::exchange_restart_relay_before(
            session.client_socket_path(),
            environment.clone(),
            ticket,
            client,
            Instant::now() + ASK,
            signals.poll_fd(),
        );
        match reply {
            Ok(HandoverReply::Result(HandoverOutcome::Started)) => {}
            Ok(HandoverReply::Result(HandoverOutcome::Refused(HandoverRefusal::Busy))) => {
                return Some(Restart::Refused(Refusal::Busy));
            }
            // The request may have reached the Server, whose run then reports to its ticket.
            Err(error) if error.submitted => {}
            // The Server predates the relay, runs without a lifecycle owner, or cannot start this
            // Client.
            Ok(_) | Err(_) => return None,
        }
        match watch(
            session,
            environment,
            server,
            ticket,
            signals,
            progress,
            machines_pending,
        ) {
            Watched::Ended(restart) => return Some(restart),
            Watched::AutomaticHost if !asked_again => asked_again = true,
            Watched::AutomaticHost => return Some(Restart::Refused(Refusal::Host)),
        }
    }
}

/// Watches the Session until the run that reports to `ticket` ends, or another Server serves the
/// Session. `server` is the process ID of the Server the request went to.
fn watch(
    session: &Rendezvous,
    environment: &EnvironmentName,
    server: NonZeroU32,
    ticket: HandoverTicket,
    signals: &mut ArmedSignals,
    progress: &mut dyn FnMut(u32),
    machines_pending: &mut Option<u32>,
) -> Watched {
    let ticket = ticket.to_string();
    let deadline = Instant::now() + WATCHED;
    let mut missing: Option<Instant> = None;
    let mut gone: Option<Instant> = None;
    loop {
        // Once the request runs, a signal ends only the wait for it.
        if cancelled(signals) || Instant::now() >= deadline {
            return Watched::Ended(Restart::TimedOut);
        }
        match look(session, environment, deadline, Some(&mut *signals)) {
            Endpoint::Answered(answer) => {
                gone = None;
                let looked = Looked {
                    answer: &answer,
                    server,
                    ticket: &ticket,
                };
                if let Some(watched) = looked.judge(&mut missing, progress, machines_pending) {
                    return watched;
                }
            }
            Endpoint::Gone => {
                if gone.get_or_insert_with(Instant::now).elapsed() >= GONE {
                    return Watched::Ended(Restart::Failed(FailedPhase::Open));
                }
            }
            Endpoint::Cancelled => return Watched::Ended(Restart::TimedOut),
            Endpoint::Refused | Endpoint::Predates | Endpoint::Silent => {}
        }
        thread::sleep(WATCH.min(deadline.saturating_duration_since(Instant::now())));
    }
}

/// One answer of the Session while a run reports to `ticket`.
struct Looked<'a> {
    answer: &'a QueryResult,
    server: NonZeroU32,
    ticket: &'a str,
}

impl Looked<'_> {
    /// What the answer says about the request: `None` while its run goes on. `missing` is when the
    /// answers began to leave the ticket out.
    fn judge(
        &self,
        missing: &mut Option<Instant>,
        progress: &mut dyn FnMut(u32),
        machines_pending: &mut Option<u32>,
    ) -> Option<Watched> {
        let serving = running_server(self.answer)?;
        if serving.pid != self.server {
            // Another Server serves the Session: the restart moved it to this build, or another
            // request moved it elsewhere.
            return Some(Watched::Ended(
                if serving.product_version.as_str() == orchbee_local_runtime::PRODUCT_VERSION {
                    Restart::Restarted
                } else {
                    Restart::Refused(Refusal::Busy)
                },
            ));
        }
        let Some(run) = self.run() else {
            return (missing.get_or_insert_with(Instant::now).elapsed() >= MISSING)
                .then_some(Watched::Ended(Restart::Refused(Refusal::Busy)));
        };
        *missing = None;
        if run["state"] != "ended" {
            mirror(self.answer, serving, progress, machines_pending);
            return None;
        }
        *machines_pending = run["machinesPending"]
            .as_u64()
            .and_then(|count| u32::try_from(count).ok());
        Some(ended(run))
    }

    /// The newest run the `restarts` member lists that reports to the ticket.
    fn run(&self) -> Option<&Value> {
        self.answer
            .extensions()
            .get(RESTARTS)?
            .as_array()?
            .iter()
            .rev()
            .find(|run| {
                run["tickets"].as_array().is_some_and(|tickets| {
                    tickets
                        .iter()
                        .any(|listed| listed.as_str() == Some(self.ticket))
                })
            })
    }
}

/// Reports the managed machines the helper waits for, those still installing the version a Server
/// of another version follows, as the restart's own wait reports them.
fn mirror(
    answer: &QueryResult,
    serving: &ProcessEntry,
    progress: &mut dyn FnMut(u32),
    machines_pending: &mut Option<u32>,
) {
    if serving.product_version.as_str() == orchbee_local_runtime::PRODUCT_VERSION {
        return;
    }
    let count =
        crate::cli::server_query::machine_updates(answer).map_or(0, |updates| updates.pending);
    if count == machines_pending.unwrap_or(0) {
        return;
    }
    *machines_pending = Some(count);
    if count > 0 {
        progress(count);
    }
}

/// The outcome an ended run reports. A refusal or phase this build does not know reads as `busy`
/// and `takeover`; a helper cancelled before its successor started, or one that gave no answer,
/// left the running Server serving.
fn ended(run: &Value) -> Watched {
    let text = |name: &str| run[name].as_str();
    Watched::Ended(match text("outcome") {
        Some("restarted") => Restart::Restarted,
        Some("refused") => {
            let refusal = text("reason")
                .and_then(reply::refusal_named)
                .unwrap_or(Refusal::Busy);
            if matches!(refusal, Refusal::Host) && run["automatic"] == true {
                return Watched::AutomaticHost;
            }
            Restart::Refused(refusal)
        }
        Some("failed") => Restart::Failed(
            text("phase")
                .and_then(reply::phase_named)
                .unwrap_or(FailedPhase::Takeover),
        ),
        Some("timed-out") => Restart::TimedOut,
        Some("session-too-old") => Restart::SessionTooOld,
        _ => Restart::Failed(FailedPhase::Start),
    })
}
