//! What the desktop page may ask of its saved machines, read from the page's record: each act is
//! the request Settings › Machines makes in the TUI, or the person's act on the login question.
//
// module-layer: input

use crate::{
    localization::Locale,
    machine_address,
    machine_color::MachineColor,
    machine_settings::{Action, Release, Request},
    machine_updates::RemoteInstall,
};
use orchbee_machine_protocol::{MAXIMUM_ANSWER_BYTES, wipe};
use serde_json::Value;
use std::fmt;

/// The longest machine id or label an intent may carry, in bytes.
const LONGEST: usize = 1_024;

/// The `address` member: what the address field takes, which a whole command makes long.
fn address(value: &Value) -> Option<String> {
    value
        .get("address")
        .and_then(Value::as_str)
        .filter(|text| text.len() <= machine_address::TEXT_LIMIT)
        .map(str::to_owned)
}

/// One request of the page.
#[derive(Debug, Eq, PartialEq)]
pub enum Intent {
    /// A Settings › Machines request other than Add.
    Settings(Request),
    /// Shows Add Machine: the form of the add in the background, or a new one.
    AddOpen,
    /// The address field's text, which the view reads back.
    AddRead { address: String },
    /// Puts the form away; an add in progress goes on.
    AddHide,
    /// The page has told report `number`.
    AddSeen { number: u64 },
    /// Adds `address`, named by its host, in `color`, the default when absent.
    Add {
        address: String,
        color: Option<MachineColor>,
    },
    /// Gives up the add and closes its form.
    AddClose,
    /// The person's choice on the notice of command login `login`: log in now, or not, which
    /// fails its commands; either closes a notice whose login ended.
    Offer { login: u32, accept: bool },
    /// The person's act on the login question `question` of episode `login`; a question no longer
    /// shown takes none.
    Login {
        login: u32,
        question: u32,
        act: LoginAct,
    },
}

/// The person's act on the login question.
#[derive(Debug, Eq, PartialEq)]
pub enum LoginAct {
    /// Send the typed answer, after the episode learns the remember box when it was offered.
    Answer {
        answer: Typed,
        remember: Option<bool>,
    },
    /// Trust a new host: Orchbee answers `yes` itself.
    Trust,
    /// End the login.
    Cancel,
    /// Close the question of a login that ended without the person.
    Close,
}

/// An answer as the page typed it: printable characters within the answer's bound, wiped when
/// dropped and never printed.
#[derive(Eq, PartialEq)]
pub struct Typed(Vec<u8>);

impl Typed {
    /// Takes `text` when every character can be typed into a login field.
    fn admit(text: String) -> Option<Self> {
        let typed = Self(text.into_bytes());
        let text = std::str::from_utf8(&typed.0).ok()?;
        (typed.0.len() <= MAXIMUM_ANSWER_BYTES && !text.chars().any(char::is_control))
            .then_some(typed)
    }

    pub fn characters(&self) -> impl Iterator<Item = char> + '_ {
        std::str::from_utf8(&self.0).unwrap_or_default().chars()
    }
}

impl Drop for Typed {
    fn drop(&mut self) {
        wipe(&mut self.0);
    }
}

impl fmt::Debug for Typed {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("Typed")
    }
}

/// The intent `value` names, or `None` for one this build does not carry. An answer is taken out
/// of `value`, so no copy of it stays behind.
#[must_use]
pub fn parse_intent(value: &mut Value) -> Option<Intent> {
    let act = value.get("act")?.as_str()?.to_owned();
    if let Some(act) = act.strip_prefix("login-") {
        return parse_login(act, value);
    }
    let text = |name: &str| {
        value
            .get(name)
            .and_then(Value::as_str)
            .filter(|text| text.len() <= LONGEST)
            .map(str::to_owned)
    };
    match act.as_str() {
        "add-open" => return Some(Intent::AddOpen),
        "offer-accept" | "offer-decline" => {
            let login = value
                .get("login")
                .and_then(Value::as_u64)
                .and_then(|id| u32::try_from(id).ok())?;
            return Some(Intent::Offer {
                login,
                accept: act == "offer-accept",
            });
        }
        "add-close" => return Some(Intent::AddClose),
        "add-hide" => return Some(Intent::AddHide),
        "add-seen" => {
            let number = value.get("number")?.as_u64()?;
            return Some(Intent::AddSeen { number });
        }
        "add-read" => {
            return Some(Intent::AddRead {
                address: address(value)?,
            });
        }
        // The Lent group's Session, by the node ID its row carries.
        "reclaim" => {
            let node = orchbee_local_runtime::NodeName::from_id(value.get("node")?.as_str()?)?;
            return Some(Intent::Settings(Request::Reclaim(node)));
        }
        "add" => {
            let color = match value.get("color") {
                None | Some(Value::Null) => None,
                Some(color) => Some(MachineColor::parse(color.as_str()?)?),
            };
            return Some(Intent::Add {
                address: address(value)?,
                color,
            });
        }
        _ => {}
    }
    let machine = text("machine")?;
    let act_on = |action| Request::Act {
        machine: machine.clone(),
        action,
    };
    let request = match act.as_str() {
        "disconnect" => act_on(Action::Disconnect),
        "connect" => act_on(Action::Connect),
        "retry" => act_on(Action::Retry),
        "retry-now" => act_on(Action::RetryNow),
        "log-in" => act_on(Action::LogIn),
        "install" => act_on(Action::Install),
        "update" => act_on(Action::Update),
        "rename" => Request::Rename {
            machine,
            label: text("label")?,
        },
        "set-color" => Request::SetColor {
            machine,
            color: MachineColor::parse(value.get("color")?.as_str()?)?,
        },
        "set-updates" => Request::SetRemoteInstall {
            machine,
            remote_install: RemoteInstall::parse(value.get("updates")?.as_str()?)?,
        },
        "forget-password" => Request::ForgetPassword(machine),
        // The window's release of the machine, when it asked the Session for one.
        "remove" => Request::Remove {
            machine,
            release: match value.get("release") {
                None | Some(Value::Null) => Release::Unasked,
                Some(release) => match release.as_str()? {
                    "ended" => Release::Released { ended: true },
                    "running" => Release::Released { ended: false },
                    "failed" => Release::Failed,
                    _ => return None,
                },
            },
        },
        _ => return None,
    };
    Some(Intent::Settings(request))
}

fn parse_login(act: &str, value: &mut Value) -> Option<Intent> {
    let id = |name: &str| {
        value
            .get(name)
            .and_then(Value::as_u64)
            .and_then(|id| u32::try_from(id).ok())
    };
    let (login, question) = (id("login")?, id("question")?);
    let act = match act {
        "answer" => {
            let remember = match value.get("remember") {
                None | Some(Value::Null) => None,
                Some(remember) => Some(remember.as_bool()?),
            };
            let Value::String(answer) = value.get_mut("answer")?.take() else {
                return None;
            };
            LoginAct::Answer {
                answer: Typed::admit(answer)?,
                remember,
            }
        }
        "trust" => LoginAct::Trust,
        "cancel" => LoginAct::Cancel,
        "close" => LoginAct::Close,
        _ => return None,
    };
    Some(Intent::Login {
        login,
        question,
        act,
    })
}

/// The locale a page names by its language tag. Native copy ships English and Simplified Chinese,
/// so every other locale the page ships reads English.
#[must_use]
pub fn parse_locale(tag: &str) -> Option<Locale> {
    match tag {
        "zh-CN" => Some(Locale::ZhCn),
        "en-US" | "zh-TW" | "ja-JP" | "ko-KR" | "de-DE" | "es-ES" | "fr-FR" | "pt-BR" | "pt-PT" => {
            Some(Locale::EnUs)
        }
        _ => None,
    }
}
