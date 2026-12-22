//! Pure logical-time policy for Client-owned physical Agent notifications.

// module-layer: values

use crate::agent_unread::TerminalVersion;
use std::collections::BTreeMap;

const MAXIMUM_OBSERVATIONS: usize = 4096;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentNotificationState {
    Idle,
    Done,
    Error,
    Working,
    Blocked,
    Unknown,
}

impl AgentNotificationState {
    pub(crate) const fn of(state: orchbee_workbench_protocol::PanelAgentState) -> Self {
        use orchbee_workbench_protocol::PanelAgentState;
        match state {
            PanelAgentState::Idle => Self::Idle,
            PanelAgentState::Done => Self::Done,
            PanelAgentState::Error => Self::Error,
            PanelAgentState::Working => Self::Working,
            PanelAgentState::Blocked => Self::Blocked,
            // An opening Agent has no turn yet, so it raises no notification.
            PanelAgentState::Unknown | PanelAgentState::Opening => Self::Unknown,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentNotificationKind {
    Done,
    Request,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum AgentSoundPolicy {
    #[default]
    Default,
    On,
    Off,
}

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct AgentNotificationIdentity {
    pub(crate) presentation_id: String,
    pub(crate) generation: String,
    pub(crate) host_epoch: String,
    pub(crate) host_terminal_id: String,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentNotificationObservation {
    pub(crate) identity: AgentNotificationIdentity,
    pub(crate) sequence: u64,
    pub(crate) agent: Option<String>,
    pub(crate) state: AgentNotificationState,
    pub(crate) seen: bool,
}

impl AgentNotificationObservation {
    /// Whether `next` was read from the same terminal, which may have moved to another Host.
    fn continues_in(&self, next: &Self) -> bool {
        self.version().continues_in(&next.version())
    }

    fn version(&self) -> TerminalVersion<'_, AgentNotificationState> {
        TerminalVersion {
            generation: &self.identity.generation,
            host: (&self.identity.host_epoch, &self.identity.host_terminal_id),
            sequence: self.sequence,
            agent: self.agent.as_deref(),
            state: self.state,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentNotificationPolicy {
    pub(crate) delay_millis: u64,
    pub(crate) popup_enabled: bool,
    pub(crate) sound_enabled: bool,
    pub(crate) agent_sounds: BTreeMap<String, AgentSoundPolicy>,
}

impl Default for AgentNotificationPolicy {
    fn default() -> Self {
        Self {
            delay_millis: 1000,
            popup_enabled: true,
            sound_enabled: false,
            agent_sounds: BTreeMap::new(),
        }
    }
}

impl AgentNotificationPolicy {
    /// The policy one validated notification profile asks for.
    pub(crate) fn of(
        settings: &orchbee_user_settings::notification_policy::NotificationSettings,
    ) -> Self {
        use orchbee_user_settings::notification_policy::AgentSoundSetting;
        Self {
            delay_millis: settings.delay_seconds.saturating_mul(1000),
            popup_enabled: settings.agent_delivery
                != orchbee_user_settings::notification_policy::NotificationDelivery::Off,
            sound_enabled: settings.sound_enabled,
            agent_sounds: settings
                .agent_sounds()
                .iter()
                .map(|(agent, setting)| {
                    (
                        agent.clone(),
                        match setting {
                            AgentSoundSetting::Default => AgentSoundPolicy::Default,
                            AgentSoundSetting::On => AgentSoundPolicy::On,
                            AgentSoundSetting::Off => AgentSoundPolicy::Off,
                        },
                    )
                })
                .collect(),
        }
    }

    fn sound_allowed(&self, agent: &str) -> bool {
        self.sound_enabled
            && self.agent_sounds.get(agent).copied().unwrap_or_default() != AgentSoundPolicy::Off
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentNotificationCommand {
    pub(crate) identity: AgentNotificationIdentity,
    pub(crate) sequence: u64,
    pub(crate) agent: String,
    pub(crate) kind: AgentNotificationKind,
    pub(crate) popup: bool,
    pub(crate) sound: bool,
}

/// One state of one Agent, as every Client of this computer names it when it claims the
/// notification about that state: the terminal's own Presentation, the incarnation that hosts it,
/// and the Server's sequence, which advances whenever the Agent's label or state changes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NotificationEvent {
    pub presentation: String,
    pub generation: String,
    pub host_epoch: String,
    pub host_terminal_id: String,
    pub sequence: u64,
}

impl AgentNotificationCommand {
    /// The Agent state this command raises; `presentation` is the terminal's own Presentation,
    /// without a qualifier the identity carries.
    pub(crate) fn event(&self, presentation: &str) -> NotificationEvent {
        NotificationEvent {
            presentation: presentation.to_owned(),
            generation: self.identity.generation.clone(),
            host_epoch: self.identity.host_epoch.clone(),
            host_terminal_id: self.identity.host_terminal_id.clone(),
            sequence: self.sequence,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct Candidate {
    identity: AgentNotificationIdentity,
    sequence: u64,
    agent: String,
    state: AgentNotificationState,
    kind: AgentNotificationKind,
    due_millis: u64,
    after_draw_serial: u64,
    configuration_revision: u64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct Tracked {
    observation: AgentNotificationObservation,
    candidate: Option<Candidate>,
    displayed: bool,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct AgentNotificationScheduler {
    policy: AgentNotificationPolicy,
    configuration_revision: u64,
    draw_serial: u64,
    tracked: BTreeMap<String, Tracked>,
    retired: bool,
}

impl AgentNotificationScheduler {
    /// Installs one already-validated profile. Invalid reloads never call this boundary.
    pub(crate) fn configure(&mut self, revision: u64, policy: AgentNotificationPolicy) -> bool {
        if self.retired || (self.configuration_revision == revision && self.policy == policy) {
            return false;
        }
        self.configuration_revision = revision;
        self.policy = policy;
        for tracked in self.tracked.values_mut() {
            tracked.candidate = None;
        }
        true
    }

    /// Publishes one complete physical round atomically at caller-supplied monotonic time.
    pub(crate) fn observe(
        &mut self,
        now_millis: u64,
        observations: Vec<AgentNotificationObservation>,
    ) -> Result<bool, ()> {
        if self.retired {
            return Ok(false);
        }
        if observations.len() > MAXIMUM_OBSERVATIONS {
            return Err(());
        }
        let mut next = BTreeMap::new();
        for current in observations {
            let presentation = current.identity.presentation_id.clone();
            if next.contains_key(&presentation) {
                return Err(());
            }
            let previous = self.tracked.get(&presentation);
            if let Some(previous) = previous
                && previous.observation.identity == current.identity
                && (current.sequence < previous.observation.sequence
                    || (current.sequence == previous.observation.sequence
                        && current != previous.observation))
            {
                return Err(());
            }
            let candidate =
                previous.and_then(|previous| self.next_candidate(now_millis, previous, &current));
            let displayed = previous.is_some_and(|previous| {
                previous.observation.continues_in(&current)
                    && previous.observation.sequence == current.sequence
                    && previous.displayed
            });
            next.insert(
                presentation,
                Tracked {
                    observation: current,
                    candidate,
                    displayed,
                },
            );
        }
        let changed = next != self.tracked;
        self.tracked = next;
        Ok(changed)
    }

    fn next_candidate(
        &self,
        now_millis: u64,
        previous: &Tracked,
        current: &AgentNotificationObservation,
    ) -> Option<Candidate> {
        if !previous.observation.continues_in(current)
            || previous.observation.agent != current.agent
        {
            return None;
        }
        if previous.observation.sequence == current.sequence {
            return (!current.seen && !previous.displayed)
                .then(|| previous.candidate.clone())
                .flatten()
                .map(|candidate| Candidate {
                    identity: current.identity.clone(),
                    ..candidate
                });
        }
        if current.seen {
            return None;
        }
        let kind = transition_kind(previous.observation.state, current.state)?;
        let agent = current.agent.clone()?;
        if !self.policy.popup_enabled && !self.policy.sound_allowed(&agent) {
            return None;
        }
        Some(Candidate {
            identity: current.identity.clone(),
            sequence: current.sequence,
            agent,
            state: current.state,
            kind,
            due_millis: now_millis.checked_add(self.policy.delay_millis)?,
            after_draw_serial: self.draw_serial.checked_add(1)?,
            configuration_revision: self.configuration_revision,
        })
    }

    /// A successful complete frame opens the zero-delay gate. Failed draws never call this.
    pub(crate) fn after_draw(&mut self) -> bool {
        if self.retired {
            return false;
        }
        let Some(next) = self.draw_serial.checked_add(1) else {
            self.retire();
            return true;
        };
        self.draw_serial = next;
        false
    }

    /// Marks only an exact successfully painted physical version seen and cancels its candidate.
    pub(crate) fn acknowledge(
        &mut self,
        identity: &AgentNotificationIdentity,
        sequence: u64,
    ) -> bool {
        let Some(tracked) = self.tracked.get_mut(&identity.presentation_id) else {
            return false;
        };
        if tracked.observation.identity != *identity || tracked.observation.sequence != sequence {
            return false;
        }
        let changed =
            !tracked.observation.seen || !tracked.displayed || tracked.candidate.is_some();
        tracked.observation.seen = true;
        tracked.candidate = None;
        tracked.displayed = true;
        changed
    }

    /// Cancels an exact successfully painted version without changing attention seen state.
    pub(crate) fn suppress_painted(
        &mut self,
        identity: &AgentNotificationIdentity,
        sequence: u64,
    ) -> bool {
        let Some(tracked) = self.tracked.get_mut(&identity.presentation_id) else {
            return false;
        };
        if tracked.observation.identity != *identity || tracked.observation.sequence != sequence {
            return false;
        }
        let changed = !tracked.displayed || tracked.candidate.is_some();
        tracked.candidate = None;
        tracked.displayed = true;
        changed
    }

    /// Settles at most one ready candidate. Busy manual/user surfaces retain the candidate.
    pub(crate) fn take_ready(
        &mut self,
        now_millis: u64,
        sink_available: bool,
    ) -> Option<AgentNotificationCommand> {
        if self.retired || !sink_available {
            return None;
        }
        let presentation = self
            .tracked
            .iter()
            .filter_map(|(presentation, tracked)| {
                let candidate = tracked.candidate.as_ref()?;
                (candidate.due_millis <= now_millis
                    && candidate.after_draw_serial <= self.draw_serial
                    && candidate.configuration_revision == self.configuration_revision
                    && tracked.observation.identity == candidate.identity
                    && tracked.observation.sequence == candidate.sequence
                    && tracked.observation.state == candidate.state
                    && !tracked.observation.seen
                    && !tracked.displayed)
                    .then_some((presentation, candidate))
            })
            .min_by(|(left_id, left), (right_id, right)| {
                left.due_millis
                    .cmp(&right.due_millis)
                    .then_with(|| left.after_draw_serial.cmp(&right.after_draw_serial))
                    .then_with(|| left_id.cmp(right_id))
            })
            .map(|(presentation, _)| presentation.clone())?;
        let candidate = self.tracked.get_mut(&presentation)?.candidate.take()?;
        let popup = self.policy.popup_enabled;
        let sound = self.policy.sound_allowed(&candidate.agent);
        (popup || sound).then_some(AgentNotificationCommand {
            identity: candidate.identity,
            sequence: candidate.sequence,
            agent: candidate.agent,
            kind: candidate.kind,
            popup,
            sound,
        })
    }

    /// An observation gap drops every baseline and candidate. The next complete
    /// round is a fresh baseline, so no transition is inferred across the gap.
    pub(crate) fn unavailable(&mut self) -> bool {
        if self.retired || self.tracked.is_empty() {
            return false;
        }
        self.tracked.clear();
        true
    }

    pub(crate) fn retire(&mut self) {
        self.tracked.clear();
        self.retired = true;
    }
}

fn transition_kind(
    previous: AgentNotificationState,
    current: AgentNotificationState,
) -> Option<AgentNotificationKind> {
    match (previous, current) {
        (
            AgentNotificationState::Working,
            AgentNotificationState::Idle | AgentNotificationState::Done,
        ) => Some(AgentNotificationKind::Done),
        (
            AgentNotificationState::Idle | AgentNotificationState::Working,
            AgentNotificationState::Blocked,
        ) => Some(AgentNotificationKind::Request),
        _ => None,
    }
}

#[cfg(test)]
mod tests;
