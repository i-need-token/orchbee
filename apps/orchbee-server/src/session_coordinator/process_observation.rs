//! Commit a complete Host Job sample after physical-generation validation; never infer exit from failure.
use super::{
    SessionCoordinator,
    agent_registration::RegistrationFact,
    agent_starts::Sampled,
    conversation_ids::{Reported, reported_session},
};
use crate::agent_screen::{Detection, ScreenEvidence, Stability};
use crate::binding_record::RecordedAgent;
use crate::terminal_coordinator::{
    BindingViewerTarget, RetainedBindingResolution, TerminalCoordinator,
};
use orchbee_agent_observation_protocol::{
    AgentProcessRecognition, AgentProcessRow, AgentReportProvider, AgentSampleVerdict,
    classify_agent_process, evaluate_agent_sample_for_run,
};
use orchbee_agent_records::Entered;
use orchbee_capability_node_protocol::{
    TerminalId as CapabilityTerminalId, WorkerId as CapabilityWorkerId,
};
use orchbee_server::{AgentResumeProvider, TerminalAgentBinding, TerminalAgentProcessObservation};
use orchbee_terminal_protocol::{
    MAXIMUM_ENTER_TIMES, MAXIMUM_PROCESS_SAMPLE_ROWS, TerminalProcess, TerminalProcessConsole,
    TerminalProcessInfo,
};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationDirectoryRow, TerminalPresentationId, WorkbenchDirectoryPath,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};
mod host_conventions;
pub(crate) use host_conventions::root_shell;
mod identity;
mod opening_directory;
mod run_processes;
#[cfg(all(test, not(windows)))]
mod tests;
mod unverified_rows;
#[cfg(all(test, windows))]
pub(crate) use identity::SETTLE;
#[cfg(all(test, windows))]
pub(crate) use identity::STALE;
pub(crate) use orchbee_agent_records::RunAnchor;
pub(crate) use run_processes::RunProcesses;
pub(crate) use unverified_rows::resolve_unverified_rows;
/// How long an Agent or a terminal that ended may have done so only because its computer goes down,
/// which ends one program after another and Orchbee's own perhaps last.
pub(crate) const GOING_DOWN: Duration = Duration::from_secs(15);
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Selected {
    pid: u32,
    created: u64,
    pub(crate) provider: AgentReportProvider,
}
impl Selected {
    pub(crate) fn pid(self) -> u32 {
        self.pid
    }
    /// The process creation time in sample row units.
    pub(crate) fn created(self) -> u64 {
        self.created
    }

    /// The run's own process, as the clock of its machine dates it.
    pub(crate) fn anchor(self) -> RunAnchor {
        RunAnchor {
            pid: self.pid,
            created: self.created,
        }
    }

    pub(crate) fn created_unix_milliseconds(self) -> Option<u64> {
        Some(self.created.checked_sub(UNIX_EPOCH_FILETIME)? / 10_000)
    }
}
/// A Terminal's settled run, which samples are placed against, with what last recognised its anchor.
#[derive(Clone, Debug)]
pub(crate) struct SettledRun {
    run: Selected,
    proof: Option<Proof>,
}
/// What last recognised an anchor row as its Agent's provider: the row's image then, and a digest of
/// its command line as the Host reported it. The row keeps the recognition that image gives it with
/// its own arguments while it stays readable with the same command line, though its image no longer
/// names the provider: an image path follows the file the process runs from, which an updater may
/// rename to a form no registry entry lists, while exec, the only way one process runs another
/// program, replaces its command line. The anchor's identifier and creation time name the process
/// on its machine, so a proof outlives the Terminal generation and the Server that made it: a later
/// generation of the same Terminal, and a Server that adopts it, read the anchor through it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Proof {
    anchor: Selected,
    image: String,
    command_line: [u8; 32],
}
impl Proof {
    /// What recognises `run`'s anchor row in `sample`: the row itself when it is readable and names
    /// the run's provider, else `kept` when it proved the same anchor.
    fn of(sample: &TerminalProcessInfo, run: Selected, kept: Option<Self>) -> Option<Self> {
        let fresh = sample
            .processes
            .iter()
            .find(|process| process.pid == run.pid && process.creation_time == run.created)
            .and_then(|process| {
                let read = row(process);
                if read.opaque || read.anchor_provider() != Some(run.provider) {
                    return None;
                }
                Some(Self {
                    anchor: run,
                    image: process.image.clone()?,
                    command_line: digest(process.command_line.as_deref()?),
                })
            });
        fresh.or_else(|| kept.filter(|proof| proof.anchor == run))
    }

    /// The recognition of `process`, which reads as `read` on its own: what the proven image gives
    /// it when it is the proven anchor, readable with the proven command line, and no longer names
    /// the provider on its own, as long as that still names the provider.
    fn recognition(
        &self,
        process: &TerminalProcess,
        read: AgentProcessRow,
    ) -> AgentProcessRecognition {
        let holds = process.pid == self.anchor.pid
            && process.creation_time == self.anchor.created
            && !read.opaque
            && read.anchor_provider() != Some(self.anchor.provider)
            && process
                .command_line
                .as_deref()
                .is_some_and(|line| digest(line) == self.command_line);
        if !holds {
            return read.recognition;
        }
        let argv = process.arguments();
        let recognition = classify_agent_process(Some(&self.image), argv.as_deref());
        let proven = AgentProcessRow {
            recognition,
            ..read
        };
        if proven.anchor_provider() == Some(self.anchor.provider) {
            recognition
        } else {
            read.recognition
        }
    }

    /// Whether `sample` still holds this proof's anchor without another command line: one it
    /// cannot read leaves the proof waiting, while a different one ends it.
    fn holds_in(&self, sample: &TerminalProcessInfo) -> bool {
        sample.processes.iter().any(|process| {
            process.pid == self.anchor.pid
                && process.creation_time == self.anchor.created
                && process
                    .command_line
                    .as_deref()
                    .is_none_or(|line| digest(line) == self.command_line)
        })
    }

    /// This proof as the binding record keeps it for the Terminal `key` names.
    fn recorded(&self, (worker, terminal): &(String, String)) -> RecordedAgent {
        RecordedAgent {
            worker_id: worker.clone(),
            terminal_id: terminal.clone(),
            pid: self.anchor.pid,
            creation_time: self.anchor.created,
            provider: self.anchor.provider,
            image: self.image.clone(),
            command_line: self.command_line,
        }
    }

    /// The proof `recorded` keeps, keyed by its Terminal.
    fn adopted(recorded: &RecordedAgent) -> ((String, String), Self) {
        (
            (recorded.worker_id.clone(), recorded.terminal_id.clone()),
            Self {
                anchor: Selected {
                    pid: recorded.pid,
                    created: recorded.creation_time,
                    provider: recorded.provider,
                },
                image: recorded.image.clone(),
                command_line: recorded.command_line,
            },
        )
    }
}
/// The SHA-256 digest of a command line as the Host reported it, which a proof compares instead of
/// keeping the text.
fn digest(command_line: &str) -> [u8; 32] {
    use sha2::Digest as _;
    sha2::Sha256::digest(command_line.as_bytes()).into()
}
/// The proofs of Terminals whose generation changed, or that a Server adopted, keyed like process
/// samples, until a sample of the Terminal's current generation takes each one up or drops it.
pub(super) type CarriedRecognitions = BTreeMap<(String, String), Proof>;
/// Whether `terminals` still retains the Terminal `key` names, in whichever phase.
fn retains(terminals: &TerminalCoordinator, (worker, terminal): &(String, String)) -> bool {
    let id = |text: &str| u128::from_str_radix(text, 16).ok().map(u128::to_be_bytes);
    let worker = id(worker).and_then(|id| CapabilityWorkerId::from_bytes(id).ok());
    let terminal = id(terminal).and_then(|id| CapabilityTerminalId::from_bytes(id).ok());
    let (Some(worker), Some(terminal)) = (worker, terminal) else {
        return false;
    };
    !matches!(
        terminals.retained_binding_resolution(terminal, worker),
        RetainedBindingResolution::Absent
    )
}
pub(super) struct Sample {
    pub(super) target: TerminalAgentBinding,
    started: Instant,
    identity: identity::IdentityState,
    input_revision: u64,
    first_seen: Instant,
    /// Whether a screen rule or program status has recognised this run's state since first sight.
    recognised: bool,
    screen: Stability,
    screen_input_revision: u64,
    directory: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    /// The run published last and the arguments after its program, read from that run's own row
    /// when it is interactive for the run's provider: while the run is published, the only command
    /// line a resume source reads. A run that ended leaves them for opening its Agent again.
    command_line: Option<(Selected, Vec<String>)>,
    /// The published run's processes and directories as this sample's rows gave them, which the
    /// process source read before a capture looks up, or those of the run in `left` as they were.
    run_processes: Option<RunProcesses>,
    /// What the published run itself told its terminal about coming back, if anything.
    reported: Option<Reported>,
    /// When Enter was pressed in the Terminal.
    entered: Entered,
    /// What last recognised the settled run's anchor row, or, before a run settles, the anchor of
    /// the run an earlier generation of this Terminal or the Server this one replaced proved.
    proof: Option<Proof>,
    /// The run that ended here last and when, until the Terminal was seen without an Agent for
    /// [`GOING_DOWN`]. A Terminal that is never seen again keeps it.
    left: Option<(Selected, Instant)>,
}
pub(super) type Samples = BTreeMap<(String, String), Sample>;

pub(crate) struct ProcessObservationScan {
    pub(crate) targets: Vec<ProcessObservationTarget>,
    pub(crate) retained: BTreeSet<[u8; 16]>,
}

pub(super) fn key(binding: &PresentationBinding) -> (String, String) {
    (
        binding.worker_id.as_str().into(),
        binding.terminal_id.as_str().into(),
    )
}
/// Decodes one complete Host sample into identity rows, where the anchor row `proof` names keeps
/// the recognition the proof gives it.
fn rows(sample: &TerminalProcessInfo, proof: Option<&Proof>) -> Vec<AgentProcessRow> {
    sample
        .processes
        .iter()
        .map(|process| {
            let read = row(process);
            AgentProcessRow {
                recognition: proof
                    .map_or(read.recognition, |proof| proof.recognition(process, read)),
                ..read
            }
        })
        .collect()
}
/// One sampled process's identity row, as its own image and command line read.
fn row(process: &TerminalProcess) -> AgentProcessRow {
    let argv = process.arguments();
    AgentProcessRow {
        pid: process.pid,
        parent_pid: process.parent_pid,
        creation_time: process.creation_time,
        opaque: process.image.is_none(),
        detached: matches!(
            process.console,
            TerminalProcessConsole::Detached | TerminalProcessConsole::None
        ),
        recognition: classify_agent_process(process.image.as_deref(), argv.as_deref()),
    }
}

/// Whether a row of one complete Host sample names `provider` on its own, as a Client's Agent start
/// reads a new terminal.
pub(crate) fn names_provider(sample: &TerminalProcessInfo, provider: &str) -> bool {
    rows(sample, None).iter().any(|row| {
        row.anchor_provider()
            .map(AgentReportProvider::native_provider_id)
            == Some(provider)
    })
}

/// The providers whose processes the rows of one complete Host sample name on their own, read as
/// [`names_provider`] reads them; none when a row the Host could not open, or a sample at its row
/// limit, may hide one. Identification can name no run while such a process still runs, as when
/// a helper of the Agent outlives its parent and reads as another provider's.
pub(crate) fn named_providers(sample: &TerminalProcessInfo) -> Option<Vec<&'static str>> {
    let rows = rows(sample, None);
    if sample.processes.len() >= MAXIMUM_PROCESS_SAMPLE_ROWS || rows.iter().any(|row| row.opaque) {
        return None;
    }
    let mut named: Vec<&'static str> = rows
        .iter()
        .filter_map(|row| row.anchor_provider())
        .map(AgentReportProvider::native_provider_id)
        .collect();
    named.sort_unstable();
    named.dedup();
    Some(named)
}

/// Windows sample rows carry FILETIME creation times: 100 ns units since 1601.
const UNIX_EPOCH_FILETIME: u64 = 116_444_736_000_000_000;

/// Decodes the Host's start time into row creation-time units, rounded up so that a later
/// creation time still proves a process started after the Host read the start marker.
fn open_invocation(
    command: orchbee_terminal_protocol::TerminalObservedCommand,
    shell: u32,
) -> identity::Open {
    identity::Open {
        command: command.id,
        shell,
        started: command.started_at.and_then(|nanoseconds| {
            nanoseconds
                .get()
                .div_ceil(100)
                .checked_add(UNIX_EPOCH_FILETIME)
        }),
    }
}

/// Converts a Host real-time reading to row creation-time units, rounded down so that a process
/// created no later than the reading never compares after it.
pub(crate) fn host_time_as_creation(unix_nanoseconds: std::num::NonZeroU64) -> Option<u64> {
    (unix_nanoseconds.get() / 100).checked_add(UNIX_EPOCH_FILETIME)
}

/// This Server's clock now in row creation-time units, when it reads after the Unix epoch. A
/// remote Worker's rows follow that machine's clock, so a comparison is off by the two clocks'
/// difference.
pub(super) fn now_as_creation() -> Option<u64> {
    let elapsed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?;
    let nanoseconds = u64::try_from(elapsed.as_nanos()).ok()?;
    host_time_as_creation(std::num::NonZeroU64::new(nanoseconds)?)
}

/// One sample's rows, read through `proof`, and verdict, placed against `run`, the Terminal's
/// settled run, while its exact anchor is still in the sample.
fn evaluate(
    sample: &TerminalProcessInfo,
    run: Option<Selected>,
    proof: Option<&Proof>,
) -> (Vec<AgentProcessRow>, AgentSampleVerdict) {
    let rows = rows(sample, proof);
    let run = run
        .filter(|run| {
            rows.iter()
                .any(|row| row.pid == run.pid && row.creation_time == run.created)
        })
        .map(|run| run.pid);
    let verdict = evaluate_agent_sample_for_run(
        &rows,
        sample.processes.len() >= MAXIMUM_PROCESS_SAMPLE_ROWS,
        run,
    );
    (rows, verdict)
}
/// The anchor one sample names, placed against `run`, the Terminal's settled run; it only brackets
/// screen capture, while the identity state alone decides which run Panel reports attribute.
pub(crate) fn identify(sample: &TerminalProcessInfo, run: Option<&SettledRun>) -> Option<Selected> {
    let proof = run.and_then(|run| run.proof.as_ref());
    selection(evaluate(sample, run.map(|run| run.run), proof).1)
}
fn selection(verdict: AgentSampleVerdict) -> Option<Selected> {
    match verdict {
        AgentSampleVerdict::Anchor(anchor)
        | AgentSampleVerdict::Unresolved {
            anchor: Some(anchor),
            ..
        } => Some(Selected {
            pid: anchor.pid,
            created: anchor.creation_time,
            provider: anchor.provider,
        }),
        AgentSampleVerdict::Unresolved { anchor: None, .. }
        | AgentSampleVerdict::None
        | AgentSampleVerdict::Remote => None,
    }
}
impl From<identity::Run> for Selected {
    fn from(run: identity::Run) -> Self {
        Self {
            pid: run.pid,
            created: run.created,
            provider: run.provider,
        }
    }
}
impl Sample {
    fn published(&self) -> Option<Selected> {
        self.identity.published().map(Selected::from)
    }

    /// The published run, else the one its proof names, whose process is there.
    fn proven(&self) -> Option<Selected> {
        self.published()
            .or_else(|| self.proof.as_ref().map(|proof| proof.anchor))
    }

    /// The published run with the arguments after its program, if read.
    fn published_command_line(&self) -> Option<(Selected, &[String])> {
        let (run, arguments) = self.command_line.as_ref()?;
        (self.published() == Some(*run)).then_some((*run, arguments.as_slice()))
    }

    fn settled(&self) -> Option<SettledRun> {
        let run = Selected::from(self.identity.run()?);
        Some(SettledRun {
            run,
            proof: self.proof.clone().filter(|proof| proof.anchor == run),
        })
    }
}
impl SessionCoordinator {
    /// Called only after a correlated Host response and current Worker registry fence, under the Session gate.
    #[cfg(all(test, windows))]
    pub(crate) fn observe_host_process(
        &mut self,
        target: BindingViewerTarget,
        sample: &TerminalProcessInfo,
        started: Instant,
        now: Instant,
    ) -> bool {
        self.observe_host_screen(target, sample, None, started, now)
    }
    /// Screen evidence must be bounded and associated with the same process on both sides of capture.
    #[cfg(all(test, windows))]
    pub(crate) fn observe_host_screen(
        &mut self,
        target: BindingViewerTarget,
        sample: &TerminalProcessInfo,
        detection: Option<Detection>,
        started: Instant,
        now: Instant,
    ) -> bool {
        let screen = ScreenEvidence::new(detection, false);
        self.observe_host_screen_with_directory(target, sample, screen, None, started, now)
    }

    pub(crate) fn observe_host_screen_with_directory(
        &mut self,
        target: BindingViewerTarget,
        sample: &TerminalProcessInfo,
        ScreenEvidence {
            detection,
            interface,
        }: ScreenEvidence,
        directory: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        started: Instant,
        now: Instant,
    ) -> bool {
        if started > now
            || sample.terminal_id.as_bytes() != &target.identity.terminal_id().as_bytes()
        {
            return false;
        }
        let Ok(facts) = self.terminal_agent_bindings() else {
            return false;
        };
        let worker = format!(
            "{:032x}",
            u128::from_be_bytes(target.worker.worker_id.as_bytes())
        );
        let terminal = format!(
            "{:032x}",
            u128::from_be_bytes(target.terminal_id.as_bytes())
        );
        let Some(physical) = facts
            .iter()
            .find(|f| {
                f.binding.worker_id.as_str() == worker
                    && f.binding.terminal_id.as_str() == terminal
                    && f.worker_generation == target.worker.generation
                    && f.identity == target.identity
            })
            .cloned()
        else {
            return false;
        };
        if !self.watch_started.contains_key(&worker)
            && let Some(now) = now_as_creation()
        {
            self.watch_started.insert(worker.clone(), now);
        }
        let watch_started = self.watch_started.get(&worker).copied();
        // Discard tracking only, never emit an exit from missing coordinator facts.
        self.retain_process_samples(&facts);
        self.retain_carried_agent_sessions(&facts);
        let key = key(&physical.binding);
        let prior = self.process_samples.get(&key);
        if prior.is_some_and(|p| p.started >= started) {
            return false;
        }
        let directory = directory.or_else(|| prior.and_then(|sample| sample.directory.clone()));
        let moved = directory.is_some()
            && prior.and_then(|sample| sample.directory.as_ref()) != directory.as_ref();
        // The projection read after this sample's rows supplies the open command.
        let open = self
            .open_command(&physical)
            .map(|command| open_invocation(command, sample.root_pid));
        let Some(workbench) = self.workbench.as_mut() else {
            return false;
        };
        let input_revision = workbench.terminal_agent_input_revision(&physical);
        let tracked = prior.filter(|p| p.target == physical);
        let mut identity =
            tracked.map_or_else(identity::IdentityState::default, |p| p.identity.clone());
        let settled = identity.run().map(Selected::from);
        // The proof this generation kept, or the one its predecessor or the replaced Server left,
        // read only for the settled run's own anchor once a run settled.
        let kept = match tracked {
            Some(prior) => prior.proof.clone(),
            None => self.carried_recognitions.get(&key).cloned(),
        }
        .filter(|proof| settled.is_none_or(|run| proof.anchor == run));
        let (rows, verdict) = evaluate(sample, settled, kept.as_ref());
        let old = prior.and_then(Sample::published);
        let departed = identity
            .observe(started, &rows, verdict, open, interface)
            .filter(|run| run.published)
            .map(Selected::from);
        let left = departed.and_then(|_| prior?.run_processes.as_ref()?.directory.clone());
        let retained = identity.published().map(Selected::from);
        let proof = match identity.run() {
            Some(run) => Proof::of(sample, Selected::from(run), kept),
            None => kept.filter(|proof| proof.holds_in(sample)),
        };
        // The sample's own anchor must still be the published run's for screen evidence.
        let selected = selection(verdict).filter(|selected| Some(*selected) == retained);
        let event = if let Some(old) = departed {
            Some((old.provider, true))
        } else if let Some(retained) = retained {
            let unchanged =
                old == Some(retained) && prior.is_some_and(|p| p.input_revision == input_revision);
            (!unchanged).then_some((retained.provider, false))
        } else {
            None
        };
        let same = prior.filter(|p| p.published() == retained);
        // A run this sample publishes for the first time, typed by hand or not, feeds Recent and
        // marks its catalog row found.
        let first_published = retained.filter(|_| same.is_none());
        let first_seen = same.map_or(started, |p| p.first_seen);
        let recognised = same.is_some_and(|p| p.recognised);
        // A newly seen run reads as opening until its screen is recognised or settles.
        let mut screen = same.map_or_else(
            || Stability::new(Detection::opening()),
            |p| p.screen.clone(),
        );
        let mut screen_input_revision = same.map_or(0, |p| p.screen_input_revision);
        let command_line = published_command_line(sample, retained, same)
            .or_else(|| tracked.and_then(|p| p.command_line.clone()));
        let reported = retained.and_then(|run| reported(sample, run));
        let entered = entered(&sample.resume_evidence.enter_times);
        if retained.is_some() && same.is_none_or(|p| p.entered != entered || p.reported != reported)
        {
            self.agent_entries += 1;
        }
        let just_left = departed
            .map(|run| (run, started))
            .or_else(|| tracked.and_then(|p| p.left))
            .filter(|(_, at)| {
                retained.is_none() && started.saturating_duration_since(*at) < GOING_DOWN
            });
        let run_processes = match retained {
            Some(run) => RunProcesses::of(run.anchor(), sample),
            None => just_left.and_then(|_| tracked?.run_processes.clone()),
        };
        let mut fallback = None;
        let since_seen = started.saturating_duration_since(first_seen);
        if departed.is_none()
            && selected.is_some()
            && let Some(detection) =
                crate::agent_screen::admit_startup_evidence(detection, since_seen, recognised)
        {
            let Ok(tick) = u64::try_from(since_seen.as_millis()) else {
                return false;
            };
            let Ok(prepared) = screen.prepare(detection, tick, false) else {
                return false;
            };
            screen = prepared.next;
            let republish = screen_input_revision != input_revision
                && !detection.skip
                && screen.published() == detection;
            if !detection.skip && screen.published() == detection {
                screen_input_revision = input_revision;
            }
            fallback = prepared
                .publish
                .or(republish.then_some(detection))
                .map(|p| orchbee_server::TerminalAgentScreenObservation {
                    state: p.state,
                    visible_blocker: p.visible_blocker,
                });
        }
        // Samples that keep naming no single chain cannot be read against the published run's
        // screen; once that outlasts the hold, the run reads unknown rather than its last state.
        let undecided = retained.filter(|_| {
            departed.is_none()
                && selected.is_none()
                && identity
                    .ambiguous_for(started)
                    .is_some_and(|held| held >= identity::STALE)
        });
        if undecided.is_some() {
            let Ok(tick) = u64::try_from(since_seen.as_millis()) else {
                return false;
            };
            let Ok(prepared) = screen.prepare(Detection::fallback(false), tick, false) else {
                return false;
            };
            screen = prepared.next;
            fallback = prepared
                .publish
                .map(|p| orchbee_server::TerminalAgentScreenObservation {
                    state: p.state,
                    visible_blocker: p.visible_blocker,
                });
        }
        if same.is_none() && departed.is_none() && retained.is_some() && fallback.is_none() {
            fallback = Some(orchbee_server::TerminalAgentScreenObservation {
                state: screen.published().state,
                visible_blocker: false,
            });
        }
        let recognised = recognised || screen.published().recognised();
        let event =
            event.or_else(|| fallback.and(selected.or(undecided).map(|p| (p.provider, false))));
        if let Some((provider, exited)) = event
            && workbench
                .observe_terminal_agent(
                    &physical,
                    &facts,
                    TerminalAgentProcessObservation {
                        observed_at: started,
                        agent: Some(provider),
                        fallback,
                        exited,
                    },
                    now,
                    super::agent_clock(retained.is_some_and(|run| {
                        watch_started.is_some_and(|since| run.created >= since)
                    })),
                )
                .is_err()
        {
            return false;
        }
        let input_revision = workbench.terminal_agent_input_revision(&physical);
        let released = departed.is_some() && retained.is_none();
        // A draft's new conversation and the title of the conversation name the terminal only
        // while its Agent runs there.
        if released {
            workbench.end_agent_conversation(&physical.binding);
        }
        self.observe_name_owner(&physical.binding, released);
        let sampled = Sampled {
            before: old.map(Selected::anchor),
            run: retained.map(Selected::anchor),
            ended: departed.is_some(),
        };
        self.agent_starts.follow(&key, &sampled, now);
        if let Some(agent) = first_published.and_then(|run| {
            orchbee_workbench_protocol::AgentStartSelector::parse(run.provider.native_provider_id())
        }) {
            self.record_agent_run(agent, target.worker.worker_id);
        }
        if let Some(directory) = &directory {
            self.follow_first_terminal_directory(&physical.binding, directory);
            self.follow_awaited_folder(&physical.binding, directory);
        }
        if moved && let Some(workbench) = self.workbench.as_ref() {
            // The File Bar's terminal scopes stand where their terminals do.
            workbench.event_journal().terminal_directory_moved();
        }
        if let Some(run) = departed {
            self.note_agent_departure(&key.0, run, left);
        }
        if let Some(run) = first_published {
            self.doubt_stored_sessions(&key.0, run);
        }
        self.bind_carried_agent_session(&physical, retained, sample);
        if self.carried_recognitions.remove(&key).is_some() {
            let run = proof.as_ref().map(|proof| proof.anchor);
            self.take_up_agent_session(&physical.binding, run);
        }
        self.process_samples.insert(
            key,
            Sample {
                target: physical,
                started,
                identity,
                input_revision,
                first_seen,
                recognised,
                screen,
                screen_input_revision,
                directory,
                command_line,
                run_processes,
                reported,
                entered,
                proof,
                left: just_left,
            },
        );
        true
    }
}

/// The published run's arguments after its program: kept from the same run's earlier sample once
/// read, else read from this sample's row with the run's pid and creation time, and only when that
/// row may be interactive for the run's provider.
fn published_command_line(
    sample: &TerminalProcessInfo,
    run: Option<Selected>,
    same: Option<&Sample>,
) -> Option<(Selected, Vec<String>)> {
    let run = run?;
    let kept = same.and_then(|p| p.command_line.as_ref());
    if let Some(kept) = kept.filter(|(kept, _)| *kept == run) {
        return Some(kept.clone());
    }
    let row = sample
        .processes
        .iter()
        .find(|p| p.pid == run.pid && p.creation_time == run.created)?;
    let argv = row.arguments();
    orchbee_agent_observation_protocol::agent_arguments(row.image.as_deref(), argv.as_deref())
        .filter(|(provider, _)| *provider == run.provider)
        .map(|(_, arguments)| (run, arguments))
}

/// The presses of Enter a Host gives. Before the first of as many as it keeps there may be more.
fn entered(times: &[u64]) -> Entered {
    let since = times.first().filter(|_| times.len() >= MAXIMUM_ENTER_TIMES);
    Entered {
        times: times.to_vec(),
        since: since.copied().unwrap_or(0),
    }
}

/// What the run `run` told its terminal about coming back: its own process, else the program that one
/// started under its own name, as npm's Codex starts the native one.
fn reported(sample: &TerminalProcessInfo, run: Selected) -> Option<Reported> {
    let provider = AgentResumeProvider::from_provider_id(run.provider.native_provider_id())?;
    let rows = &sample.processes;
    let mut process = (rows.iter())
        .find(|process| process.pid == run.pid && process.creation_time == run.created)?;
    // Each step goes to a later row, so the steps are no more than the rows.
    for _ in rows {
        let mut reports = sample.resume_evidence.reports.iter();
        if let Some(report) = reports.find(|report| report.pid == process.pid) {
            return reported_session(provider, report.command.as_ref());
        }
        let mut started = rows.iter().filter(|row| {
            row.parent_pid == Some(process.pid)
                && row.creation_time >= process.creation_time
                && self::row(row).anchor_provider() == Some(run.provider)
        });
        process = started.next()?;
        if started.next().is_some() {
            return None;
        }
    }
    None
}

/// A committed target captured before sampling; admission must still match this exact physical identity.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProcessObservationTarget {
    pub(crate) session_id: orchbee_workbench_protocol::SessionId,
    pub(crate) binding: PresentationBinding,
    pub(crate) target: BindingViewerTarget,
}
impl ProcessObservationTarget {
    /// Stable logical ordering for fair sampling across membership changes.
    pub(crate) fn key(&self) -> (String, String) {
        key(&self.binding)
    }

    /// The exact Terminal generation it names.
    pub(super) fn physical(&self) -> TerminalAgentBinding {
        TerminalAgentBinding {
            binding: self.binding.clone(),
            worker_generation: self.target.worker.generation,
            identity: self.target.identity,
        }
    }
}
/// A published run, as the latest sample of its terminal gave it.
pub(crate) struct SampledRun<'a> {
    /// The Worker of its terminal, so its machine.
    pub(crate) worker: &'a str,
    pub(crate) terminal: &'a TerminalAgentBinding,
    pub(crate) run: Selected,
    /// The identity result of its Terminal generation.
    pub(crate) identity: orchbee_agent_observation_protocol::AgentProcessIdentity,
    /// The run's processes, if read.
    pub(crate) processes: Option<&'a RunProcesses>,
    /// The arguments after its program, as [`SessionCoordinator::published_command_line`] gives
    /// them.
    pub(crate) arguments: Option<&'a [String]>,
    /// When Enter was pressed in its terminal.
    pub(crate) entered: &'a Entered,
}

impl SessionCoordinator {
    /// The identity result of one exact physical Terminal generation. Before its first committed
    /// sample the generation holds the initial `unknown` with `settling`.
    pub(crate) fn process_identity(
        &self,
        physical: &TerminalAgentBinding,
    ) -> orchbee_agent_observation_protocol::AgentProcessIdentity {
        self.process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)
            .map_or_else(
                || identity::IdentityState::default().result(),
                |sample| sample.identity.result(),
            )
    }

    /// How often Agents here did what may begin or open a conversation: one started or went into
    /// another state, someone pressed Enter at it, or it told its terminal how it comes back.
    pub(crate) fn agent_changes(&self) -> u64 {
        let states =
            (self.workbench.as_ref()).map_or(0, orchbee_server::WorkbenchAuthority::agent_changes);
        self.agent_entries + states
    }

    /// The run Panel reports attribute to the exact physical generation, if any.
    pub(crate) fn published_run(&self, physical: &TerminalAgentBinding) -> Option<Selected> {
        self.process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)
            .and_then(Sample::published)
    }

    /// The run in the exact physical generation: the published one, else, until one settled here,
    /// the one an earlier generation or the replaced Server proved, while its process is there.
    pub(super) fn proven_run(&self, physical: &TerminalAgentBinding) -> Option<Selected> {
        self.process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)
            .and_then(Sample::proven)
    }

    /// The run of every tracked generation as [`Self::proven_run`] or [`Self::just_left_run`] has it,
    /// and each one whose proof waits for its Terminal's next generation, with the Worker of its
    /// terminal.
    pub(super) fn proven_runs(&self) -> impl Iterator<Item = (&str, Selected)> {
        let waiting = (self.carried_recognitions.iter())
            .map(|((worker, _), proof)| (worker.as_str(), proof.anchor));
        self.process_samples
            .iter()
            .filter_map(|((worker, _), sample)| {
                let run = sample.proven().or(sample.left.map(|(run, _)| run))?;
                Some((worker.as_str(), run))
            })
            .chain(waiting)
    }

    /// The run that ended in the exact physical generation no longer than [`GOING_DOWN`] before that
    /// was last seen, if any.
    pub(super) fn just_left_run(&self, physical: &TerminalAgentBinding) -> Option<Selected> {
        let (run, _) = (self.process_samples.get(&key(&physical.binding)))
            .filter(|sample| sample.target == *physical)?
            .left?;
        Some(run)
    }

    /// How many tracked generations have such a run.
    pub(super) fn just_left_runs(&self) -> usize {
        let samples = self.process_samples.values();
        samples.filter(|sample| sample.left.is_some()).count()
    }

    /// Whether the last sample of the terminal the Presentation `presentation` shows held no Agent.
    pub(crate) fn agent_exited(&self, presentation: &str) -> bool {
        self.presentation_terminal(presentation)
            .and_then(|binding| self.process_samples.get(&key(binding)))
            .is_some_and(|sample| sample.published().is_none())
    }

    /// The published run of every tracked generation.
    pub(crate) fn published_run_processes(&self) -> impl Iterator<Item = SampledRun<'_>> {
        self.process_samples
            .iter()
            .filter_map(|((worker, _), sample)| {
                Some(SampledRun {
                    worker,
                    terminal: &sample.target,
                    run: sample.published()?,
                    identity: sample.identity.result(),
                    processes: sample.run_processes.as_ref(),
                    arguments: sample
                        .published_command_line()
                        .map(|(_, arguments)| arguments),
                    entered: &sample.entered,
                })
            })
    }

    /// The exact physical generation's published run with the arguments after its program, as
    /// that run's own sample row gave them, if any.
    pub(crate) fn published_command_line(
        &self,
        physical: &TerminalAgentBinding,
    ) -> Option<(Selected, &[String])> {
        self.process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)?
            .published_command_line()
    }

    /// What the exact physical generation's published run told its terminal about coming back.
    pub(crate) fn published_report(&self, physical: &TerminalAgentBinding) -> Option<&Reported> {
        self.process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)?
            .reported
            .as_ref()
    }

    /// The run published last in the exact physical generation with the arguments after its
    /// program, whether it still runs or ended, as its own sample row gave them, if any.
    pub(crate) fn last_command_line(
        &self,
        physical: &TerminalAgentBinding,
    ) -> Option<(Selected, &[String])> {
        let sample = self
            .process_samples
            .get(&key(&physical.binding))
            .filter(|sample| sample.target == *physical)?;
        let (run, arguments) = sample.command_line.as_ref()?;
        Some((*run, arguments.as_slice()))
    }

    /// The anchor of the run Panel reports attribute to the exact physical generation, if any.
    /// Read under the same lock as [Self::process_identity], so an `agent` result names it.
    pub(crate) fn process_anchor(
        &self,
        physical: &TerminalAgentBinding,
    ) -> Option<orchbee_agent_observation_protocol::AgentProcessAnchor> {
        self.published_run(physical).map(|run| {
            orchbee_agent_observation_protocol::AgentProcessAnchor {
                pid: run.pid,
                provider: run.provider,
            }
        })
    }

    /// Answers `identify` for the presentation's current Terminal generation: the canonical
    /// owner resolves the generation, and this state supplies its identity under one lock.
    pub(crate) fn identify_presentation(
        &mut self,
        request: &orchbee_workbench_protocol::PanelAgentRequest,
        now: Instant,
    ) -> orchbee_workbench_protocol::PanelAgentOutcome {
        use orchbee_workbench_protocol::{
            PanelAgentAction as Action, PanelAgentFailure as Failure, PanelAgentOutcome as Outcome,
        };
        let Action::Identify { presentation_id } = &request.action else {
            return Outcome::Failed {
                reason: Failure::InvalidRequest,
            };
        };
        let probe = orchbee_workbench_protocol::PanelAgentRequest {
            action: Action::States {
                presentation_ids: vec![presentation_id.clone()],
            },
            ..request.clone()
        };
        let Some(states) = self.panel_agent(probe, now) else {
            return Outcome::Failed {
                reason: Failure::Unavailable,
            };
        };
        let (workbench_revision, binding) = match states.outcome {
            Outcome::States {
                workbench_revision,
                presentations,
                ..
            } => match presentations
                .into_iter()
                .next()
                .and_then(|row| row.snapshot)
            {
                Some(snapshot) => (workbench_revision, snapshot.binding),
                None => {
                    return Outcome::Failed {
                        reason: Failure::Unbound,
                    };
                }
            },
            Outcome::Failed { reason } => return Outcome::Failed { reason },
            _ => {
                return Outcome::Failed {
                    reason: Failure::Unavailable,
                };
            }
        };
        let hex = |bytes: [u8; 16]| format!("{:032x}", u128::from_be_bytes(bytes));
        let Some(physical) = self.terminal_agent_bindings().ok().and_then(|facts| {
            facts.into_iter().find(|fact| {
                hex(fact.identity.creation_id().as_bytes()) == binding.generation.as_str()
                    && hex(fact.identity.host_epoch().as_bytes()) == binding.host_epoch.as_str()
                    && hex(fact.identity.terminal_id().as_bytes())
                        == binding.host_terminal_id.as_str()
            })
        }) else {
            return Outcome::Failed {
                reason: Failure::BindingChanged,
            };
        };
        Outcome::Identified {
            workbench_revision,
            identity: self.process_identity(&physical),
            anchor: self.process_anchor(&physical),
            binding,
        }
    }

    /// Keeps the samples of each exact Terminal generation `registered` names. A dropped sample's
    /// proof waits for the next generation of its Terminal while the Session retains that Terminal
    /// in any phase; a Terminal it no longer retains keeps none.
    fn retain_process_samples(&mut self, registered: &[TerminalAgentBinding]) {
        let dropped: Vec<_> = self
            .process_samples
            .extract_if(.., |_, sample| !registered.contains(&sample.target))
            .collect();
        for (key, sample) in dropped {
            if let Some(run) = sample.published() {
                let directory = sample.run_processes.and_then(|run| run.directory);
                self.note_agent_departure(&key.0, run, directory);
            }
            if let Some(proof) = sample.proof {
                self.carried_recognitions.insert(key, proof);
            }
        }
        let terminals = &self.terminals;
        self.carried_recognitions
            .retain(|terminal, _| retains(terminals, terminal));
        self.awaited_folders
            .retain(|terminal, _| retains(terminals, terminal));
    }

    /// The published run of each tracked terminal of the Worker `worker`, so on one machine, with
    /// the run's processes as its latest sample gave them, if read.
    pub(super) fn machine_run_processes(
        &self,
        worker: &str,
    ) -> impl Iterator<Item = (&(String, String), Selected, Option<&RunProcesses>)> {
        self.process_samples
            .iter()
            .filter(move |(terminal, _)| terminal.0 == worker)
            .filter_map(|(terminal, sample)| {
                Some((terminal, sample.published()?, sample.run_processes.as_ref()))
            })
    }

    /// Takes up the proofs a binding record kept, which the Server that wrote it made, for the
    /// Terminals this Server adopted from it: each one recognises its anchor for the Terminal's
    /// first generation here while that anchor reads with the same command line. A Terminal that is
    /// yet to launch anew may have the ids of a recorded one and takes none.
    pub(crate) fn carry_agent_recognitions(&mut self, recorded: &[RecordedAgent]) {
        let adopted: BTreeSet<_> = self
            .agent_registration_snapshot()
            .unwrap_or_default()
            .iter()
            .map(|fact| key(fact.binding()))
            .collect();
        self.carried_recognitions.extend(
            (recorded.iter().map(Proof::adopted))
                .filter(|(terminal, _)| adopted.contains(terminal)),
        );
    }

    /// Every proof this Session holds, as the binding record keeps them: each tracked generation's,
    /// and each one still waiting for its Terminal's next generation.
    pub(crate) fn agent_recognitions(&self) -> Vec<RecordedAgent> {
        let mut proofs: BTreeMap<&(String, String), &Proof> =
            self.carried_recognitions.iter().collect();
        proofs.extend(
            self.process_samples
                .iter()
                .filter_map(|(key, sample)| Some((key, sample.proof.as_ref()?))),
        );
        proofs
            .into_iter()
            .map(|(key, proof)| proof.recorded(key))
            .collect()
    }

    /// The settled run of the Terminal `target` names, which screen capture places its samples
    /// against as this identity state does.
    pub(crate) fn settled_host_agent_run(&self, target: BindingViewerTarget) -> Option<SettledRun> {
        self.process_samples
            .values()
            .find(|sample| {
                sample.target.worker_generation == target.worker.generation
                    && sample.target.identity == target.identity
            })
            .and_then(Sample::settled)
    }

    /// A failed sample of an exactly tracked physical target ages its identity; it never ends a run.
    /// Screen evidence counts only between two samples that name the run, so the screen goes unread
    /// while samples fail. Once they have failed for the identity's stale window, the published
    /// run's state is reported unknown instead of its last observation, until a sample succeeds.
    pub(crate) fn observe_host_process_failure(
        &mut self,
        target: BindingViewerTarget,
        started: Instant,
        now: Instant,
    ) {
        let Some(sample) = self.process_samples.values_mut().find(|sample| {
            sample.target.worker_generation == target.worker.generation
                && sample.target.identity == target.identity
        }) else {
            return;
        };
        if sample.started >= started {
            return;
        }
        sample.started = started;
        if !sample.identity.fail(started)
            || sample.screen.published().state
                == orchbee_workbench_protocol::PanelAgentState::Unknown
        {
            return;
        }
        let Some(run) = sample.published() else {
            return;
        };
        // The next successful sample's screen then publishes whatever it shows, even its old state.
        sample.screen = Stability::new(Detection::fallback(true));
        let physical = sample.target.clone();
        let watched = (self.watched_since(physical.binding.worker_id.as_str()))
            .is_some_and(|since| run.created >= since);
        let Ok(facts) = self.terminal_agent_bindings() else {
            return;
        };
        if let Some(workbench) = self.workbench.as_mut() {
            // A refused observation leaves the report as it was, as any failed sample does.
            let _ = workbench.observe_terminal_agent(
                &physical,
                &facts,
                TerminalAgentProcessObservation {
                    observed_at: started,
                    agent: Some(run.provider),
                    fallback: Some(orchbee_server::TerminalAgentScreenObservation {
                        state: orchbee_workbench_protocol::PanelAgentState::Unknown,
                        visible_blocker: false,
                    }),
                    exited: false,
                },
                now,
                super::agent_clock(watched),
            );
        }
    }
    /// Since when this Server watches the processes of the terminals of the Worker `worker`, in
    /// sample row creation-time units, if it does.
    pub(super) fn watched_since(&self, worker: &str) -> Option<u64> {
        self.watch_started.get(worker).copied()
    }
    /// Whether the Agent that reports from `binding`'s terminal began in this Server's sight: its
    /// published run's process started after the Server began to watch, or the terminal has been
    /// sampled and shows no run yet, so the Agent that reports there is new.
    pub(super) fn agent_watched_from_start(&self, binding: &PresentationBinding) -> bool {
        let Some(since) = self.watched_since(binding.worker_id.as_str()) else {
            return false;
        };
        self.process_samples
            .get(&key(binding))
            .is_some_and(|sample| sample.published().is_none_or(|run| run.created >= since))
    }
    /// Scheduling hint only; publication still validates the complete physical/process identity.
    pub(crate) fn process_observation_has_agent(&self, target: &ProcessObservationTarget) -> bool {
        self.process_samples
            .get(&key(&target.binding))
            .is_some_and(|sample| {
                sample.identity.tracking()
                    && sample.target.binding == target.binding
                    && sample.target.worker_generation == target.target.worker.generation
                    && sample.target.identity == target.target.identity
            })
    }

    /// Whether the Agent in the terminal `target` seems to have stopped working, which further
    /// samples have to confirm before it is told.
    pub(crate) fn agent_stop_unconfirmed(&self, target: &ProcessObservationTarget) -> bool {
        self.process_samples
            .get(&key(&target.binding))
            .is_some_and(|sample| sample.screen.holds_idle())
    }

    /// The latest exact-physical directory of a Workspace's first terminal: the first Tab's
    /// leading Panel primary, reported by OSC 7 or else its root process. Never attaches a viewer.
    pub(crate) fn workspace_terminal_directory(
        &self,
        workspace_id: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
    ) -> Option<(
        orchbee_workbench_protocol::WorkerId,
        orchbee_workbench_protocol::WorkbenchDirectoryPath,
    )> {
        let snapshot = self.workbench.as_ref()?.snapshot();
        let workspace = snapshot.navigation.workspace(workspace_id)?;
        let binding = super::directory_label::first_terminal(snapshot, workspace)?;
        Some((binding.worker_id.clone(), self.terminal_directory(binding)?))
    }

    /// The latest exact-physical directory of the terminal `binding` names, reported by OSC 7 or
    /// else its root process; none before one is sampled. Never attaches a viewer.
    pub(crate) fn terminal_directory(
        &self,
        binding: &PresentationBinding,
    ) -> Option<WorkbenchDirectoryPath> {
        let facts = self
            .agent_registration_for_bindings(std::slice::from_ref(binding))
            .ok()?;
        self.sampled_directory(facts.first()?)
    }

    /// The latest directory of the terminal each of `presentations` shows, as
    /// [`Self::terminal_directory`] gives it.
    pub(crate) fn presentation_directories(
        &self,
        presentations: &[TerminalPresentationId],
    ) -> Vec<PresentationDirectoryRow> {
        let facts = self.agent_registration_snapshot().unwrap_or_default();
        presentations
            .iter()
            .map(|presentation| PresentationDirectoryRow {
                presentation_id: presentation.clone(),
                directory: facts
                    .iter()
                    .find(|fact| fact.presentation_id().as_str() == presentation.as_str())
                    .and_then(|fact| self.sampled_directory(fact)),
            })
            .collect()
    }

    pub(super) fn sampled_directory(
        &self,
        fact: &RegistrationFact,
    ) -> Option<WorkbenchDirectoryPath> {
        let sample = self.process_samples.get(&key(fact.binding()))?;
        let physical = TerminalAgentBinding {
            binding: fact.binding().clone(),
            worker_generation: fact.worker_generation(),
            identity: fact.identity(),
        };
        (sample.target == physical).then(|| sample.directory.clone())?
    }

    /// What a current-directory read samples and what it falls back to: the Workspace's first
    /// terminal as an unfenced observation target, and the Workspace's own directory with the
    /// machine it is on, none for this computer.
    pub(crate) fn current_directory_sources(
        &mut self,
        session_id: &orchbee_workbench_protocol::SessionId,
        workspace_id: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
        panel: Option<&orchbee_workbench_protocol::CurrentDirectoryPanel>,
    ) -> Result<CurrentDirectorySources, orchbee_workbench_protocol::CurrentDirectoryFailure> {
        use orchbee_workbench_protocol::CurrentDirectoryFailure as Failure;
        let workbench = self.workbench.as_ref().ok_or(Failure::Unavailable)?;
        if workbench.session_id() != session_id {
            return Err(Failure::Denied);
        }
        let snapshot = workbench.snapshot();
        let workspace = snapshot
            .navigation
            .workspace(workspace_id)
            .ok_or(Failure::NotFound)?;
        let directory = snapshot.navigation.workspace_directory(workspace_id);
        let primary = directory.map(|directory| directory.path.clone());
        let machine = directory.and_then(|directory| directory.machine.clone());
        let binding = match panel {
            Some(panel) => super::directory_label::displayed_terminal(snapshot, workspace, panel)
                .map_err(|()| Failure::NotFound)?,
            None => super::directory_label::first_terminal(snapshot, workspace),
        };
        let Some(binding) = binding.cloned() else {
            return Ok((None, primary, machine));
        };
        // A registration that cannot be read leaves the Workspace's own directory to answer.
        let target = self
            .process_observation_targets()
            .ok()
            .and_then(|targets| targets.into_iter().find(|target| target.binding == binding));
        Ok((target, primary, machine))
    }

    /// Read existing exact-physical samples only; never attach a viewer or substitute a child cwd.
    pub(crate) fn cached_checkpoint_directories(
        &self,
        targets: &[ProcessObservationTarget],
    ) -> Vec<(
        PresentationBinding,
        orchbee_workbench_protocol::WorkbenchDirectoryPath,
    )> {
        targets
            .iter()
            .filter_map(|target| {
                let sample = self.process_samples.get(&key(&target.binding))?;
                if sample.target.binding != target.binding
                    || sample.target.worker_generation != target.target.worker.generation
                    || sample.target.identity != target.target.identity
                {
                    return None;
                }
                Some((target.binding.clone(), sample.directory.clone()?))
            })
            .collect()
    }

    pub(crate) fn reset_screen_stabilization(&mut self) {
        for sample in self.process_samples.values_mut() {
            sample.screen = Stability::new(if sample.recognised {
                Detection::fallback(false)
            } else {
                Detection::opening()
            });
            sample.screen_input_revision = 0;
        }
    }
    /// Returns current unfenced registrations and prunes tracking only after a successful full scan.
    pub(crate) fn process_observation_targets(
        &mut self,
    ) -> Result<Vec<ProcessObservationTarget>, orchbee_server::WorkbenchTerminalInvariantError>
    {
        self.process_observation_scan().map(|scan| scan.targets)
    }

    /// A temporarily fenced terminal still belongs to the committed session
    /// and retains evidence owned by the periodic sampler.
    pub(crate) fn process_observation_scan(
        &mut self,
    ) -> Result<ProcessObservationScan, orchbee_server::WorkbenchTerminalInvariantError> {
        use orchbee_server::WorkbenchTerminalInvariantError as Invalid;
        let Some(workbench) = self.workbench.as_ref() else {
            self.process_samples.clear();
            self.carried_recognitions.clear();
            self.terminal_observations.clear();
            self.carried_agent_sessions.clear();
            self.known_sessions.clear();
            self.agent_messages.clear();
            self.agent_starts.clear();
            return Ok(ProcessObservationScan {
                targets: vec![],
                retained: BTreeSet::new(),
            });
        };
        let session_id = workbench.session_id().clone();
        let facts = self.agent_registration_snapshot()?;
        let mut targets = BTreeMap::new();
        let mut retained = Vec::new();
        let mut retained_ids = BTreeSet::new();
        for fact in facts {
            let binding = fact.binding().clone();
            retained.push(TerminalAgentBinding {
                binding: binding.clone(),
                worker_generation: fact.worker_generation(),
                identity: fact.identity(),
            });
            let terminal_id = u128::from_str_radix(binding.terminal_id.as_str(), 16)
                .ok()
                .and_then(|n| {
                    orchbee_capability_node_protocol::TerminalId::from_bytes(n.to_be_bytes()).ok()
                })
                .ok_or(Invalid)?;
            let target = BindingViewerTarget {
                terminal_id,
                identity: fact.identity(),
                worker: crate::terminal_coordinator::WorkerPlacement {
                    worker_id: fact.worker_id(),
                    generation: fact.worker_generation(),
                },
            };
            retained_ids.insert(terminal_id.as_bytes());
            if self.target_lifecycle(target) != super::TargetLifecycle::Unfenced {
                continue;
            }
            let candidate = ProcessObservationTarget {
                session_id: session_id.clone(),
                binding,
                target,
            };
            if let Some(previous) = targets.insert(candidate.key(), candidate.clone())
                && previous != candidate
            {
                return Err(Invalid);
            }
        }
        self.retain_process_samples(&retained);
        self.terminal_observations
            .retain(|_, s| retained.contains(&s.physical));
        self.retain_carried_agent_sessions(&retained);
        let terminals = &self.terminals;
        self.agent_messages
            .retain(|terminal| retains(terminals, terminal));
        self.agent_starts
            .retain(|terminal| retains(terminals, terminal));
        Ok(ProcessObservationScan {
            targets: targets.into_values().collect(),
            retained: retained_ids,
        })
    }
}

/// What a current-directory read samples, the Workspace's own directory it falls back to, and the
/// machine that directory is on, none for this computer.
pub(crate) type CurrentDirectorySources = (
    Option<ProcessObservationTarget>,
    Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    Option<orchbee_workbench_protocol::WorkbenchMachineId>,
);
