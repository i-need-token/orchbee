//! Notifications about the Agents of the Sessions in the background, which the Session on screen
//! cannot observe. They follow the local policy, delay and transitions, read from each Session's
//! Agents as the shell last read them; nothing on screen shows those Agents, so no frame holds one
//! back. An Agent first read, and every Agent after a switch, is a fresh baseline, so a switch
//! raises nothing. Opening one shows its Session and then the Agent.

use super::{Agent, AgentOpening, Row, Switcher};
use crate::agent_notifications::NotificationEvent;
use crate::agent_notifications::{
    AgentNotificationIdentity, AgentNotificationKind, AgentNotificationObservation,
    AgentNotificationPolicy, AgentNotificationScheduler, AgentNotificationState,
};
use crate::localization::{Locale, NoticeLevel, NoticePlace};
use orchbee_agent_observation_protocol::{
    AgentAttachmentGeneration, AgentHostEpoch, AgentHostTerminalId, AgentLaunchBinding,
    AgentPresentationId,
};
use orchbee_client_exchange::time::Instant;
use orchbee_user_settings::notification_policy::{NotificationDelivery, NotificationSettings};
use orchbee_workbench_protocol::{Notification, NotificationSound};

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Notifications {
    scheduler: AgentNotificationScheduler,
    delivery: NotificationDelivery,
    /// The scheduler's logical time zero: the first observation.
    origin: Option<Instant>,
    /// The reading the scheduler last observed.
    observed: Option<u64>,
}

impl Notifications {
    fn millis(&self, now: Instant) -> Option<u64> {
        now.checked_duration_since(self.origin?)?
            .as_millis()
            .try_into()
            .ok()
    }
}

/// One Agent's identity among every Session's: the Session, whose name holds no `:`, then its
/// Presentation.
fn qualified(session: &str, presentation: &str) -> String {
    format!("{session}:{presentation}")
}

/// The terminal an Agent row names, as opening it checks it; none for a row outside the grammar.
fn physical(agent: &Agent) -> Option<AgentLaunchBinding> {
    Some(AgentLaunchBinding {
        presentation_id: AgentPresentationId::parse(&agent.presentation_id).ok()?,
        generation: AgentAttachmentGeneration::parse(&agent.generation).ok()?,
        host_epoch: AgentHostEpoch::parse(&agent.host_epoch).ok()?,
        host_terminal_id: AgentHostTerminalId::parse(&agent.host_terminal_id).ok()?,
    })
}

/// Where the Server of `session` lists `agent`: its own names are unknown but for the Tab's, and a
/// Tab nobody named is listed by its place.
fn notice_place<'a>(session: &'a str, agent: &'a Agent) -> NoticePlace<'a> {
    let unnamed = |position: u32| NoticeLevel {
        name: None,
        position: usize::try_from(position).unwrap_or(usize::MAX),
    };
    NoticePlace {
        session: Some(session),
        workspace: &agent.workspace,
        branch: None,
        tab: agent.tab.parse().map_or(
            NoticeLevel {
                name: Some(&agent.tab),
                position: 1,
            },
            unnamed,
        ),
        panel: unnamed(agent.panel),
        child: agent.child.map(unnamed),
    }
}

impl Switcher {
    /// Every Agent of the Sessions in the background, with its Session.
    fn background_agents(&self) -> impl Iterator<Item = (&Row, &Agent)> {
        self.rows
            .iter()
            .filter(|row| row.name != self.current)
            .flat_map(|row| row.agents.iter().map(move |agent| (row, agent)))
    }

    /// Takes the notification profile and the Agents of the Sessions in the background as last
    /// read, at `now`; true when what may notify changed.
    pub fn observe_notifications(&mut self, settings: &NotificationSettings, now: Instant) -> bool {
        if !self.offered {
            return false;
        }
        self.notifications.origin.get_or_insert(now);
        let Some(now_millis) = self.notifications.millis(now) else {
            return false;
        };
        self.notifications.delivery = settings.agent_delivery;
        let changed = self
            .notifications
            .scheduler
            .configure(0, AgentNotificationPolicy::of(settings));
        if self.notifications.observed == Some(self.revision) {
            return changed;
        }
        self.notifications.observed = Some(self.revision);
        let observations = self
            .background_agents()
            .map(|(row, agent)| AgentNotificationObservation {
                identity: AgentNotificationIdentity {
                    presentation_id: qualified(&row.name, &agent.presentation_id),
                    generation: agent.generation.clone(),
                    host_epoch: agent.host_epoch.clone(),
                    host_terminal_id: agent.host_terminal_id.clone(),
                },
                sequence: agent.sequence,
                agent: Some(agent.agent.clone()),
                state: AgentNotificationState::of(agent.state),
                // Nothing on screen shows another Session's Agent.
                seen: false,
            })
            .collect();
        let scheduler = &mut self.notifications.scheduler;
        // A reading the scheduler refuses is a gap: the next one is a fresh baseline.
        let observed = scheduler
            .observe(now_millis, observations)
            .unwrap_or_else(|()| scheduler.unavailable());
        // No frame shows another Session's Agent, so its notifications wait only for the delay.
        scheduler.after_draw();
        changed | observed
    }

    /// The next due notification about an Agent of a Session in the background, worded as one of
    /// this Session's, with that Session's label first, and the opening its card asks for.
    pub fn take_background_notification(
        &mut self,
        locale: Locale,
        sink_available: bool,
        now: Instant,
    ) -> Option<(
        NotificationDelivery,
        Notification,
        Option<AgentOpening>,
        NotificationEvent,
    )> {
        let now_millis = self.notifications.millis(now)?;
        let command = self
            .notifications
            .scheduler
            .take_ready(now_millis, sink_available)?;
        let (row, agent) = self.background_agents().find(|(row, agent)| {
            qualified(&row.name, &agent.presentation_id) == command.identity.presentation_id
        })?;
        let title = locale.agent_notification_title(
            &command.agent,
            matches!(command.kind, AgentNotificationKind::Request),
        );
        let body = locale.agent_notification_place(
            &command.agent,
            &notice_place(Self::label(row, self.default_label), agent),
        );
        let sound = match (command.sound, command.kind) {
            (false, _) => NotificationSound::None,
            (true, AgentNotificationKind::Done) => NotificationSound::Done,
            (true, AgentNotificationKind::Request) => NotificationSound::Request,
        };
        let message = Notification::normalize(&title, Some(&body), None, sound).ok()?;
        let opening = physical(agent).map(|physical| AgentOpening {
            session: row.name.clone(),
            physical,
            agent: command.agent.clone(),
        });
        let event = command.event(&agent.presentation_id);
        Some((self.notifications.delivery, message, opening, event))
    }
}
