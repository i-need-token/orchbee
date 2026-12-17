//! The connections programs of this machine made to the ports the link's `listen` channels hold,
//! each until an `inbound` channel takes it or its time passes.

use orchbee_machine_protocol::ConnectionId;
use std::{
    collections::BTreeMap,
    net::TcpStream,
    time::{Duration, Instant},
};

/// How long a connection waits for its `inbound` channel.
const WAIT: Duration = Duration::from_secs(10);

struct Arrival {
    /// The `listen` channel whose port the connection reached.
    channel: u32,
    connection: TcpStream,
    until: Instant,
}

/// The connections that wait, by the ids their channels named them with.
#[derive(Default)]
pub(super) struct Arrivals(BTreeMap<ConnectionId, Arrival>);

impl Arrivals {
    /// Keeps `connection`, which reached `channel`'s port at `now`.
    pub(super) fn keep(
        &mut self,
        id: ConnectionId,
        channel: u32,
        connection: TcpStream,
        now: Instant,
    ) {
        let arrival = Arrival {
            channel,
            connection,
            until: now + WAIT,
        };
        self.0.insert(id, arrival);
    }

    /// The connections to `channel`'s port that wait.
    pub(super) fn count(&self, channel: u32) -> usize {
        self.of(channel).count()
    }

    /// The connection `id` with the channel whose port it reached, unless it waits no more.
    pub(super) fn take(&mut self, id: &ConnectionId) -> Option<(u32, TcpStream)> {
        let arrival = self.0.remove(id)?;
        Some((arrival.channel, arrival.connection))
    }

    /// Closes the connections to `channel`'s port whose time passed by `now`.
    pub(super) fn expire(&mut self, channel: u32, now: Instant) {
        self.0
            .retain(|_, arrival| arrival.channel != channel || now < arrival.until);
    }

    /// When the first of the connections to `channel`'s port closes.
    pub(super) fn due(&self, channel: u32) -> Option<Instant> {
        self.of(channel).map(|arrival| arrival.until).min()
    }

    /// Closes every connection to `channel`'s port.
    pub(super) fn close(&mut self, channel: u32) {
        self.0.retain(|_, arrival| arrival.channel != channel);
    }

    fn of(&self, channel: u32) -> impl Iterator<Item = &Arrival> {
        self.0
            .values()
            .filter(move |arrival| arrival.channel == channel)
    }
}
