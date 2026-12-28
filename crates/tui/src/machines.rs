//! Saved endpoint identity and catalog policy; enabled does not imply connected.

// module-layer: state

use crate::machine_address;
pub use crate::machine_address::valid_target;
use crate::machine_color::MachineColor;
use crate::machine_updates::RemoteInstall;
use orchbee_user_settings::session_name::SessionName;
use serde_json::{Value, json};

const MAX_REVISION: u64 = 9_007_199_254_740_991;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProfileId(String);

/// The machine a selection names: this host or one saved endpoint.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Choice {
    Local,
    Remote(ProfileId),
}
impl ProfileId {
    pub fn parse(value: &str) -> Option<Self> {
        (value.len() == 32
            && value
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            && value.bytes().any(|b| b != b'0'))
        .then(|| Self(value.to_owned()))
    }
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// How Orchbee reaches a saved machine. The record names the kind, its target and, where the
/// person gave them, the `ssh` options that decide how it is reached, such as a key's path; their
/// own configuration for that kind (for SSH, `~/.ssh/config`, the agent and `known_hosts`)
/// supplies everything else. No password, key or remote platform is ever stored here.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Connection {
    /// An OpenSSH destination admitted by [`valid_target`], and the options given with it, as
    /// [`machine_address`] spells them.
    Ssh {
        target: String,
        options: Vec<String>,
    },
    /// A kind this build does not know, written by a later release. It is kept exactly as read and
    /// written back unchanged; the machine reads as unsupported and is never contacted.
    Unsupported(serde_json::Map<String, Value>),
}
impl Connection {
    pub fn ssh(target: &str) -> Option<Self> {
        Self::with_options(target, Vec::new())
    }
    /// An SSH connection with `options`; `None` for ones this build does not read.
    pub fn with_options(target: &str, options: Vec<String>) -> Option<Self> {
        (valid_target(target) && (options.is_empty() || machine_address::holds(&options))).then(
            || Self::Ssh {
                target: target.to_owned(),
                options,
            },
        )
    }
    /// The OpenSSH destination, when this build knows how to reach the machine.
    pub fn ssh_target(&self) -> Option<&str> {
        match self {
            Self::Ssh { target, .. } => Some(target),
            Self::Unsupported(_) => None,
        }
    }
    /// The options `ssh` takes before the target.
    pub fn ssh_options(&self) -> &[String] {
        match self {
            Self::Ssh { options, .. } => options,
            Self::Unsupported(_) => &[],
        }
    }
    pub const fn supported(&self) -> bool {
        matches!(self, Self::Ssh { .. })
    }
    /// The record's `connection`, with the options its profile holds beside it in `stored`, which
    /// it takes. Options this build does not read leave the machine unsupported, both kept as
    /// read: connecting without one could reach another machine.
    fn parse(value: &Value, stored: &mut serde_json::Map<String, Value>) -> Option<Self> {
        let object = value.as_object()?;
        let kind = object.get("kind")?.as_str()?;
        if !matches!(kind, SSH | SSH_ROUTED) {
            return valid_kind(kind).then(|| Self::Unsupported(object.clone()));
        }
        if !keys(value, &["kind", "target"]) {
            return None;
        }
        let target = object.get("target")?.as_str()?;
        if !valid_target(target) {
            return None;
        }
        let options = match stored.get(SSH_OPTIONS) {
            None => Some(Vec::new()),
            Some(Value::Array(words)) => words
                .iter()
                .map(|word| word.as_str().map(str::to_owned))
                .collect(),
            Some(_) => None,
        };
        let read = options.and_then(|options| {
            // A routed record without the options that route it is damaged, not direct.
            (kind == SSH || machine_address::routes(&options))
                .then(|| Self::with_options(target, options))
                .flatten()
        });
        Some(match read {
            Some(connection) => {
                stored.remove(SSH_OPTIONS);
                connection
            }
            None => Self::Unsupported(object.clone()),
        })
    }
    /// The persisted form: an unsupported kind is written back exactly as it was read.
    fn record(&self) -> Value {
        match self {
            // Where an option routes the connection, a kind of its own keeps a release that
            // cannot read the options from connecting without them.
            Self::Ssh { target, options } => {
                let kind = if machine_address::routes(options) {
                    SSH_ROUTED
                } else {
                    SSH
                };
                json!({"kind":kind,"target":target})
            }
            Self::Unsupported(object) => Value::Object(object.clone()),
        }
    }
    /// The public form in `orchbee.machine`: a kind this build does not know is the shared
    /// `{ "kind": "unsupported" }` shape, never the unread content.
    pub fn json(&self) -> Value {
        match self {
            Self::Ssh { target, options } => {
                let mut value = json!({"kind":"ssh","target":machine_address::shown(target)});
                if !options.is_empty() {
                    value["options"] = json!(options);
                }
                value
            }
            Self::Unsupported(_) => json!({"kind":"unsupported"}),
        }
    }
}
const SSH: &str = "ssh";
/// The kind of an SSH record whose options can send the connection elsewhere than its target says;
/// a release before it reads the machine as unsupported.
const SSH_ROUTED: &str = "ssh-routed";
/// The member of a profile's `extensions` that holds the `ssh` options.
const SSH_OPTIONS: &str = "sshOptions";
/// A connection kind's spelling: the handshake name grammar, so a later kind stays a plain word.
fn valid_kind(value: &str) -> bool {
    (1..=64).contains(&value.len())
        && value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// The person's [`RemoteInstall`] choice, taken out of a profile's `extensions`: Manual only where
/// [`REMOTE_INSTALL`] says so, since the record's top-level member was written `manual` by default
/// before any person could choose.
fn chosen_remote_install(extensions: &mut serde_json::Map<String, Value>) -> RemoteInstall {
    match extensions.remove(REMOTE_INSTALL) {
        Some(Value::String(value)) if value == RemoteInstall::Manual.as_str() => {
            RemoteInstall::Manual
        }
        _ => RemoteInstall::Managed,
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Draft {
    pub label: String,
    pub connection: Connection,
    pub session: SessionName,
}
impl Draft {
    /// An SSH machine draft.
    pub fn parse(label: &str, target: &str, session: &str) -> Option<Self> {
        if !valid_label(label) {
            return None;
        }
        Some(Self {
            label: label.into(),
            connection: Connection::ssh(target)?,
            session: SessionName::parse(session).ok()?,
        })
    }
    pub fn ssh_target(&self) -> Option<&str> {
        self.connection.ssh_target()
    }
    /// The draft of what `address` named.
    pub fn of(label: &str, address: &machine_address::Address, session: &str) -> Option<Self> {
        let mut draft = Self::parse(label, &address.target, session)?;
        draft.connection = Connection::with_options(&address.target, address.options.clone())?;
        Some(draft)
    }
}
pub fn valid_label(value: &str) -> bool {
    !value.trim().is_empty() && value.len() <= LABEL_LIMIT && !value.chars().any(char::is_control)
}
/// The longest name a saved machine takes, in bytes of UTF-8.
pub const LABEL_LIMIT: usize = 128;
/// The name that means this computer wherever a machine is named.
pub const LOCAL: &str = "local";
/// Whether `value` is [`LOCAL`] in any letter case. No saved machine can take that name; one an
/// older catalog already holds under it still loads and is named by its ID.
pub fn names_this_computer(value: &str) -> bool {
    value.eq_ignore_ascii_case(LOCAL)
}
/// The one of `machines`, each with the ID and label `of` gives, that an `<id|label>` operand
/// names: the exact ID first, otherwise the one machine with that exact label. Several machines
/// with that label are ambiguous; nothing falls back.
pub fn named<'a, T>(
    machines: &'a [T],
    selector: &str,
    of: impl Fn(&T) -> (&str, &str),
) -> Result<&'a T, Error> {
    if names_this_computer(selector) {
        return Err(Error::Reserved);
    }
    if let Some(machine) = machines.iter().find(|machine| of(machine).0 == selector) {
        return Ok(machine);
    }
    let mut matches = machines.iter().filter(|machine| of(machine).1 == selector);
    let first = matches.next().ok_or(Error::NotFound)?;
    if matches.next().is_some() {
        return Err(Error::Ambiguous);
    }
    Ok(first)
}
/// The label `machine add` saves when none is given: the host part of an admitted target, so
/// `user@10.0.0.8` becomes `10.0.0.8` and `ssh://u@[2001:db8::1]:22` becomes `2001:db8::1`.
pub fn default_label(target: &str) -> String {
    let authority = target.strip_prefix("ssh://").unwrap_or(target);
    let host = authority
        .split_once('@')
        .map_or(authority, |(_, host)| host);
    let host = match host.strip_prefix('[') {
        Some(rest) => rest.split_once(']').map_or(rest, |(address, _)| address),
        None => host.split_once(':').map_or(host, |(host, _)| host),
    };
    host.to_owned()
}
/// The name the add forms, which ask for none, save a machine under: its host name, or the whole
/// target when the host name is no name a machine takes; `None` when neither is, as for `local`.
/// The name is changed once the machine is saved.
pub fn added_label(target: &str) -> Option<String> {
    [default_label(target), target.to_owned()]
        .into_iter()
        .find(|label| valid_label(label) && !names_this_computer(label))
}
/// The name `known_hosts` keeps the host of `target` under, which `ssh-keygen -R` forgets: the
/// host alone on port 22, `[host]:port` on any other port.
pub fn known_hosts_name(target: &str) -> String {
    let host = default_label(target);
    let authority = target.strip_prefix("ssh://").unwrap_or(target);
    let address = authority
        .split_once('@')
        .map_or(authority, |(_, address)| address);
    let port = match address.strip_prefix('[') {
        Some(rest) => rest.split_once("]:").map(|(_, port)| port),
        None => address.split_once(':').map(|(_, port)| port),
    };
    match port.filter(|port| *port != "22") {
        Some(port) => format!("[{host}]:{port}"),
        None => host,
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Profile {
    pub id: ProfileId,
    pub draft: Draft,
    pub enabled: bool,
    pub remote_install: RemoteInstall,
    /// Kept in `extensions`, the record's forward slot, so an earlier release that rejects unknown
    /// members still reads the catalog: see [`COLOR`] and [`COLOR_VALUE`].
    pub color: MachineColor,
    /// Fields a later release added to this machine, kept unread and written back unchanged.
    pub extensions: serde_json::Map<String, Value>,
}
impl Profile {
    /// A newly added machine: enabled and kept on this computer's version, which adding it consents
    /// to. The catalog's add gives it its color.
    pub fn new(id: ProfileId, draft: Draft) -> Self {
        Self {
            id,
            draft,
            enabled: true,
            remote_install: RemoteInstall::Managed,
            color: MachineColor::DEFAULT,
            extensions: serde_json::Map::new(),
        }
    }
    /// The machine object of `orchbee.machine`.
    pub fn json(&self) -> Value {
        json!({"id":self.id.as_str(),"label":self.draft.label,"connection":self.draft.connection.json(),
            "session":self.draft.session.as_str(),"enabled":self.enabled,
            "remoteInstall":self.remote_install.as_str(),"color":self.color.to_string()})
    }
    fn record(&self) -> Value {
        let mut extensions = self.extensions.clone();
        let legacy = self.color.legacy();
        extensions.insert(COLOR.to_owned(), Value::from(legacy.to_string()));
        if self.color != legacy {
            extensions.insert(COLOR_VALUE.to_owned(), Value::from(self.color.to_string()));
        }
        let options = self.draft.connection.ssh_options();
        if !options.is_empty() {
            extensions.insert(SSH_OPTIONS.to_owned(), json!(options));
        }
        if self.remote_install == RemoteInstall::Manual {
            extensions.insert(
                REMOTE_INSTALL.to_owned(),
                Value::from(RemoteInstall::Manual.as_str()),
            );
        }
        // The top-level member mirrors the choice for earlier releases, which require it.
        json!({"id":self.id.as_str(),"label":self.draft.label,"connection":self.draft.connection.record(),
            "session":self.draft.session.as_str(),"enabled":self.enabled,
            "remoteInstall":self.remote_install.as_str(),"extensions":extensions})
    }
    /// A record without a color, or with one no release spells, takes `default`'s.
    fn parse(value: &Value, default: impl FnOnce() -> MachineColor) -> Option<Self> {
        let mut value = value.clone();
        let mut extensions = match value.as_object_mut()?.remove("extensions") {
            None => serde_json::Map::new(),
            Some(Value::Object(extensions)) => extensions,
            Some(_) => return None,
        };
        let mut member = |name: &str| {
            extensions
                .remove(name)
                .as_ref()
                .and_then(Value::as_str)
                .and_then(MachineColor::parse)
        };
        let (color, exact) = (member(COLOR), member(COLOR_VALUE));
        // The exact color stands while `color` still names its legacy preset; an earlier release
        // that recolored the machine changed `color` alone, and its choice wins.
        let color = exact
            .filter(|exact| color.is_none_or(|color| color == exact.legacy()))
            .or(color)
            .unwrap_or_else(default);
        let remote_install = chosen_remote_install(&mut extensions);
        let connection = Connection::parse(value.get("connection")?, &mut extensions)?;
        if !keys(
            &value,
            &[
                "id",
                "label",
                "connection",
                "session",
                "enabled",
                "remoteInstall",
            ],
        ) {
            return None;
        }
        // Still one of the two spellings earlier releases require; the choice is the extension's.
        RemoteInstall::parse(value["remoteInstall"].as_str()?)?;
        let label = value["label"].as_str().filter(|label| valid_label(label))?;
        Some(Self {
            id: ProfileId::parse(value["id"].as_str()?)?,
            draft: Draft {
                label: label.to_owned(),
                connection,
                session: SessionName::parse(value["session"].as_str()?).ok()?,
            },
            enabled: value["enabled"].as_bool()?,
            remote_install,
            color,
            extensions,
        })
    }
}
/// The member of a profile's `extensions` that every release reads as the machine's color: cyan,
/// purple, pink or grey, the presets the first releases know, so an earlier release keeps the
/// record and shows the nearest of them.
const COLOR: &str = "color";
/// The member that holds the color itself when [`COLOR`] can only name its nearest legacy preset:
/// a later preset's name, or a custom color's `#rrggbb`.
const COLOR_VALUE: &str = "colorValue";
/// The member of a profile's `extensions` that says the person chose Manual updates for the
/// machine; absent, the machine is kept on this computer's version. Earlier releases keep it
/// unread and write it back unchanged, and a machine one of them adds reads as kept in step.
const REMOTE_INSTALL: &str = "remoteInstall";
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Catalog {
    pub revision: u64,
    pub profiles: Vec<Profile>,
    /// Fields a later release added, kept unread and written back unchanged; two installed
    /// versions read this record at once.
    pub extensions: serde_json::Map<String, Value>,
}
#[derive(Clone, Debug)]
pub enum Edit {
    /// Without a color, the machine takes the one the fewest saved machines use.
    Add {
        id: ProfileId,
        draft: Draft,
        color: Option<MachineColor>,
    },
    Rename {
        id: ProfileId,
        label: String,
    },
    SetColor {
        id: ProfileId,
        color: MachineColor,
    },
    /// Keeps the machine on this computer's version, or asks before installing there.
    SetRemoteInstall {
        id: ProfileId,
        remote_install: RemoteInstall,
    },
    Remove(ProfileId),
    Enable {
        id: ProfileId,
        enabled: bool,
    },
}
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    Configuration,
    InvalidCatalog,
    Storage,
    Busy,
    NotFound,
    /// A label several machines share; only the ID selects one of them.
    Ambiguous,
    /// The name means this computer: no saved machine takes it or is selected by it.
    Reserved,
    /// The catalog would outgrow the file bound, which guards against a damaged file rather than
    /// limiting how many machines are saved.
    Capacity,
    RevisionExhausted,
}
impl Catalog {
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let mut value: Value = serde_json::from_slice(bytes).ok()?;
        let extensions = match value.as_object_mut()?.remove("extensions") {
            None => serde_json::Map::new(),
            Some(Value::Object(extensions)) => extensions,
            Some(_) => return None,
        };
        if !keys(&value, &["version", "revision", "profiles"]) || value["version"] != 1 {
            return None;
        }
        let revision = value["revision"].as_u64().filter(|v| *v <= MAX_REVISION)?;
        // A catalog holds as many machines as the person saves.
        let raw = value["profiles"].as_array()?;
        let mut profiles = Vec::<Profile>::new();
        for value in raw {
            // A machine saved without a color counts the colors of the ones before it.
            let profile = Profile::parse(value, || {
                MachineColor::least_used(profiles.iter().map(|p| p.color))
            })?;
            if profiles.iter().any(|p| p.id == profile.id) {
                return None;
            }
            profiles.push(profile);
        }
        Some(Self {
            revision,
            profiles,
            extensions,
        })
    }
    pub fn json(&self) -> Value {
        json!({"version":1,"revision":self.revision,
            "profiles":self.profiles.iter().map(Profile::record).collect::<Vec<_>>(),
            "extensions":self.extensions})
    }
    /// The machine an `<id|label>` operand names, as [`named`] finds it.
    pub fn resolve(&self, selector: &str) -> Result<&Profile, Error> {
        named(&self.profiles, selector, |profile| {
            (profile.id.as_str(), &profile.draft.label)
        })
    }
    /// Pure candidate construction: any refusal leaves the original untouched.
    pub fn edit(&self, edit: &Edit) -> Result<(Self, bool), Error> {
        let mut next = self.clone();
        match edit {
            Edit::Add { id, draft, color } => {
                if self.profiles.iter().any(|p| p.id == *id) {
                    return Err(Error::InvalidCatalog);
                }
                if names_this_computer(&draft.label) {
                    return Err(Error::Reserved);
                }
                let mut profile = Profile::new(id.clone(), draft.clone());
                profile.color = color.unwrap_or_else(|| self.default_color());
                next.profiles.push(profile);
            }
            Edit::Rename { id, label } => {
                if !valid_label(label) {
                    return Err(Error::InvalidCatalog);
                }
                if names_this_computer(label) {
                    return Err(Error::Reserved);
                }
                next.profile_mut(id)?.draft.label.clone_from(label);
            }
            Edit::Remove(id) => {
                let index = next
                    .profiles
                    .iter()
                    .position(|p| p.id == *id)
                    .ok_or(Error::NotFound)?;
                next.profiles.remove(index);
            }
            Edit::Enable { id, enabled } => next.profile_mut(id)?.enabled = *enabled,
            Edit::SetColor { id, color } => next.profile_mut(id)?.color = *color,
            Edit::SetRemoteInstall { id, remote_install } => {
                next.profile_mut(id)?.remote_install = *remote_install;
            }
        }
        let changed = self.profiles != next.profiles;
        if changed {
            next.revision = self
                .revision
                .checked_add(1)
                .filter(|r| *r <= MAX_REVISION)
                .ok_or(Error::RevisionExhausted)?;
        }
        Ok((next, changed))
    }
    /// The color a machine added now takes: the one the fewest saved machines use.
    pub fn default_color(&self) -> MachineColor {
        MachineColor::least_used(self.profiles.iter().map(|p| p.color))
    }
    fn profile_mut(&mut self, id: &ProfileId) -> Result<&mut Profile, Error> {
        self.profiles
            .iter_mut()
            .find(|p| p.id == *id)
            .ok_or(Error::NotFound)
    }
}
fn keys(value: &Value, expected: &[&str]) -> bool {
    value
        .as_object()
        .is_some_and(|o| o.len() == expected.len() && expected.iter().all(|k| o.contains_key(*k)))
}
#[cfg(test)]
mod tests;
