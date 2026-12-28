//! Settings › Machines as values: what the TUI knows of this computer and of each saved machine,
//! and the one request the person made on the page. The exchange of the TUI writes the facts and
//! carries out the requests; Settings shows the facts and hands back its request, so neither reads
//! the other's state. `apps/orchbee/docs/machines.md#machines-in-settings` owns the rules.

// module-layer: values

use crate::machine_status::{Explanation, Here, Line};
use orchbee_machine_protocol::capacity::Capacity;
use std::cmp::Ordering;

/// More saved machines than this, and the list offers `Find a machine`.
pub const FILTER_THRESHOLD: usize = 8;

/// What Settings › Machines shows.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Facts {
    /// What this computer has free; `None` until the hub read it.
    pub local: Option<Capacity>,
    /// Every saved machine, by name in natural order.
    pub machines: Vec<Machine>,
    /// The system password store can be used, so a machine's page offers Forget.
    pub passwords: bool,
    /// How the person's last request ended, until the next one.
    pub outcome: Option<Outcome>,
    /// The machine the person just added from Settings, which the list focuses once.
    pub added: Option<String>,
    /// The terminals other computers' Sessions run on this computer, in [`Lent::order`].
    pub lent: Vec<Lent>,
    /// What the page's words read from this computer.
    pub here: Here,
}

/// The terminals one Session of another computer runs on this computer, as the Lent group lists
/// them: one remote node.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lent {
    /// The node: that computer's installation and the Session's ID there.
    pub node: orchbee_user_settings::node_name::NodeName,
    /// What that computer calls itself; `None` reads as another computer.
    pub computer: Option<String>,
    /// The Session's name there; `None` for its `default` Session without a display name.
    pub label: Option<String>,
    /// How many terminals run here, at least 1.
    pub terminals: u32,
    /// The share of this computer's processor time they used between the last two reads, in whole
    /// percent.
    pub processor: Option<u8>,
    /// The memory their processes hold for themselves, in bytes.
    pub memory: Option<u64>,
    /// The person reclaims them: their terminals are being stopped.
    pub reclaiming: bool,
}

impl Lent {
    /// The Lent group's order: computers by name in natural order, an unnamed one after the
    /// named, and within one computer its `default` Session without a display name first and then
    /// the others by name. Numbers never move a row.
    #[must_use]
    pub fn order(&self, other: &Self) -> Ordering {
        self.computer
            .is_none()
            .cmp(&other.computer.is_none())
            .then_with(|| named_order(self.computer.as_deref(), other.computer.as_deref()))
            .then_with(|| self.label.is_some().cmp(&other.label.is_some()))
            .then_with(|| named_order(self.label.as_deref(), other.label.as_deref()))
            .then_with(|| self.node.installation().cmp(other.node.installation()))
            .then_with(|| self.node.session().cmp(other.node.session()))
    }
}

fn named_order(left: Option<&str>, right: Option<&str>) -> Ordering {
    match (left, right) {
        (Some(left), Some(right)) => natural_order(left, right),
        _ => Ordering::Equal,
    }
}

/// One saved machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Machine {
    pub id: String,
    pub label: String,
    /// What `ssh` connects to, as it is shown; `None` for a connection kind this build does not
    /// know.
    pub address: Option<String>,
    /// The `ssh` options it is reached with.
    pub options: Vec<String>,
    pub state: State,
    /// What it has free, while it is online and its Orchbee reported it.
    pub capacity: Option<Capacity>,
    /// When the last connection attempt ended, in milliseconds since the Unix epoch.
    pub last_attempt: Option<u64>,
    /// Why it reads its state, as every interface explains it.
    pub explanation: Explanation,
    /// The color its name is shown in.
    pub color: crate::machine_color::MachineColor,
    /// Whether Orchbee keeps it on this computer's version or asks before installing there.
    pub remote_install: crate::machine_updates::RemoteInstall,
    /// Where remote nodes run, this Session's terminals on it, as the interface that shows the
    /// page counts them from its own Session; `None` where it does not count them.
    pub session_terminals: Option<SessionTerminals>,
}

/// This Session's terminals on a saved machine where remote nodes run, which removing the machine
/// stops.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct SessionTerminals {
    /// How many of them run there.
    pub count: usize,
    /// Whether the machine's node serves them now. Those of a machine it cannot reach keep running
    /// there after a removal, until they are reclaimed there or the machine restarts.
    pub reachable: bool,
}

impl Machine {
    /// Whether `query` names it: any part of its name or address, without regard to case.
    #[must_use]
    pub fn matches(&self, query: &str) -> bool {
        let query = query.trim().to_lowercase();
        query.is_empty()
            || self.label.to_lowercase().contains(&query)
            || self
                .address
                .as_ref()
                .is_some_and(|address| address.to_lowercase().contains(&query))
    }

    /// The one action its Status row offers now; none while a connection is being made. A machine this computer can install its Orchbee on offers that;
    /// one whose Orchbee is newer offers, in a `release`, to update this computer.
    #[must_use]
    pub const fn action(&self, release: bool) -> Option<Action> {
        match self.explanation.action {
            Some(crate::machine_status::Action::Install) => return Some(Action::Install),
            Some(crate::machine_status::Action::Update) => return Some(Action::Update),
            _ => {}
        }
        match self.state {
            State::Online => Some(Action::Disconnect),
            State::Disabled => Some(Action::Connect),
            State::Offline => Some(Action::Retry),
            State::Reconnecting => Some(Action::RetryNow),
            State::NeedsLogin => Some(Action::LogIn),
            State::Connecting => None,
            // A development or test build has no update of its own.
            State::LocalNeedsUpdate if release => Some(Action::UpdateThisComputer),
            // It keeps trying in the background: the one thing to offer is to stop that.
            State::NeedsUpdate | State::LocalNeedsUpdate | State::Other(_) => {
                Some(Action::Disconnect)
            }
        }
    }

    /// What its Status row's button does to bring its connection back; none where the button would
    /// only stop Orchbee from connecting to it.
    #[must_use]
    pub fn reconnecting_action(&self, release: bool) -> Option<Action> {
        self.action(release)
            .filter(|action| *action != Action::Disconnect)
    }

    /// Its Orchbee's version, as the hub last reported it.
    #[must_use]
    pub fn version(&self) -> Option<&str> {
        self.explanation.lines.iter().find_map(|line| match line {
            Line::Version(version) => Some(version.as_str()),
            _ => None,
        })
    }
}

/// A machine's state as the page words it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum State {
    Online,
    Connecting,
    Reconnecting,
    /// Orchbee connects to it, but it did not answer.
    Offline,
    /// Disconnected in Settings (the record's disabled state): nothing connects it until Connect.
    Disabled,
    NeedsLogin,
    /// Its Orchbee is too old for this computer's.
    NeedsUpdate,
    /// This computer's Orchbee is too old for its.
    LocalNeedsUpdate,
    /// Any other state, by the key of the machine list's word for it.
    Other(&'static str),
}

/// What a Status row's button does.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Action {
    /// Stops Orchbee from connecting to it, across restarts too: the record is disabled.
    Disconnect,
    /// Enables the record again, which connects it.
    Connect,
    Retry,
    RetryNow,
    LogIn,
    /// Installs this computer's Orchbee there, the person's consent, and then connects.
    Install,
    /// Installs this computer's Orchbee over the older one there, and then connects.
    Update,
    /// Opens About and checks for an update of this computer's Orchbee, which is older than the
    /// machine's.
    UpdateThisComputer,
}

/// What the person asked on the page.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Request {
    /// Opens Add Machine.
    Add,
    Rename {
        machine: String,
        label: String,
    },
    Act {
        machine: String,
        action: Action,
    },
    ForgetPassword(String),
    /// Gives the machine another color.
    SetColor {
        machine: String,
        color: crate::machine_color::MachineColor,
    },
    /// Keeps the machine on this computer's version, or asks before installing there.
    SetRemoteInstall {
        machine: String,
        remote_install: crate::machine_updates::RemoteInstall,
    },
    /// Removes the record, after the Session's release of the machine where it can release one.
    Remove {
        machine: String,
        release: Release,
    },
    /// Reclaims the terminals one Session of another computer runs here, which the Lent group
    /// lists: they stop, and the programs in them end.
    Reclaim(orchbee_user_settings::node_name::NodeName),
}

/// How the Session's release of a machine ended, which comes before the removal of its record
/// where it can release one: it then ends its terminals there while the machine's node serves them,
/// and reaches the machine no more.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Release {
    /// Not asked: the page's request before the interface asks, or one whose Session cannot release
    /// a machine, as an earlier release's.
    Unasked,
    /// The Session released the machine; `ended` says whether none of its terminals runs there any
    /// more.
    Released { ended: bool },
    /// The Session refused or did not answer, so the record stays.
    Failed,
}

/// How a request ended, for the page's status line.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Outcome {
    /// The record went. `ended` is `None` without a release, whose terminals there keep running;
    /// otherwise whether none of this Session's terminals runs there any more.
    Removed {
        label: String,
        ended: Option<bool>,
    },
    /// The record stays: the Session did not release the machine.
    RemoveFailed(String),
    /// A new name the catalog refuses: empty, too long, a control character, or `local`.
    NameRefused,
    /// The machine list could not be saved.
    SaveFailed,
    PasswordForgotten,
    NoPasswordSaved,
    ForgetFailed,
    /// Not every terminal of the Lent group's Session could be proven stopped.
    ReclaimFailed(Lent),
}

impl Outcome {
    /// Whether the request ended as asked with nothing more to know, which the page already shows
    /// in place: a removal that left none of this Session's terminals running there, or a
    /// forgotten password. Such an outcome adds no notice.
    #[must_use]
    pub const fn routine(&self) -> bool {
        matches!(
            self,
            Self::Removed {
                ended: Some(true),
                ..
            } | Self::PasswordForgotten
        )
    }
}

/// Names in natural order: case aside, digit runs compare by value, so `build-2` comes before
/// `build-10`.
#[must_use]
pub fn natural_order(left: &str, right: &str) -> Ordering {
    let (mut left, mut right) = (left.chars().peekable(), right.chars().peekable());
    loop {
        match (left.peek().copied(), right.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(a), Some(b)) if a.is_ascii_digit() && b.is_ascii_digit() => {
                let a = digits(&mut left);
                let b = digits(&mut right);
                let (a, b) = (a.trim_start_matches('0'), b.trim_start_matches('0'));
                let order = a.len().cmp(&b.len()).then_with(|| a.cmp(b));
                if order != Ordering::Equal {
                    return order;
                }
            }
            (Some(a), Some(b)) => {
                let order = a.to_lowercase().cmp(b.to_lowercase());
                if order != Ordering::Equal {
                    return order;
                }
                left.next();
                right.next();
            }
        }
    }
}

fn digits(chars: &mut std::iter::Peekable<std::str::Chars<'_>>) -> String {
    let mut run = String::new();
    while let Some(digit) = chars.next_if(char::is_ascii_digit) {
        run.push(digit);
    }
    run
}

#[cfg(test)]
mod tests;
