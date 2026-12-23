//! agy's Agent View as agy 1.6.2 draws it, recorded with made-up conversations: in it, the open
//! conversation reads as it does alone, whatever it shows. `scripts.rs` and `prompt.rs` have the
//! scripts that leave the view before they type anything else.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{
    AgentView, Anchor, Composer, Intent, Mode, Next, Outcome, Reading, Recognizers, Room, Script,
    StepKey, Stop, Surface,
};
use super::screens::MODEL;
use super::{Capture, RECORDED, VIEWS, capture, recording, screen};

/// How many cells the list takes that stands beside the open conversation, with the border.
const BESIDE: usize = 51;

/// Where the keys go while the view is open.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Keys {
    List,
    Open,
}

impl Keys {
    /// Where they go once the key went in that goes on from the list; nowhere else but to the open
    /// conversation once the view is closed.
    pub(super) const fn on(self) -> Option<Self> {
        match self {
            Self::List => Some(Self::Open),
            Self::Open => None,
        }
    }

    const fn told(self) -> &'static str {
        match self {
            Self::List => "? all keys · alt+] chat",
            Self::Open => "? all keys · alt+[ list",
        }
    }
}

/// The list in `rows` of `width` cells, with a title in characters that take two of them.
fn list(rows: usize, width: usize, keys: Keys) -> Vec<String> {
    let titles = [
        " ◆ Agent View",
        "› ▾ Unread  2",
        "  ● Return the library books",
        "  ● 周末去海边的安排",
        "",
        "  ▾ Recent  9",
        "    What stands between the harbor and the…",
    ];
    let hint = format!(" {}", keys.told());
    let row = |at: usize| {
        let row = if at + 1 == rows {
            hint.as_str()
        } else {
            titles.get(at).copied().unwrap_or_default()
        };
        let wide = row.chars().filter(|character| *character > '\u{2e80}');
        format!("{row:<0$}", width - wide.count())
    };
    (0..rows).map(row).collect()
}

/// agy's Agent View with `open` beside the list of the person's conversations, or under it in a
/// window no wider than it. The cursor shows only where the keys go.
pub(super) fn viewed(open: &Capture, keys: Keys, beside: bool) -> Capture {
    const NAMED: &str = " ◆ Return the library books";
    let cursor = open.cursor.filter(|_| keys == Keys::Open);
    if beside {
        let list = list(open.rows.len() + 1, BESIDE - 2, keys);
        let shown = std::iter::once(NAMED).chain(open.rows.iter().map(String::as_str));
        let looks = open.looks.iter().map(|runs| {
            (runs.iter())
                .map(|(run, style)| (run.start + BESIDE..run.end + BESIDE, *style))
                .collect()
        });
        let left = u16::try_from(BESIDE).expect("columns");
        return Capture {
            rows: (list.iter().zip(shown))
                .map(|(list, open)| format!("{list}│ {open}").trim_end().to_owned())
                .collect(),
            looks: std::iter::once(Vec::new()).chain(looks).collect(),
            columns: open.columns + left,
            cursor: cursor.map(|(column, row)| (column + left, row + 1)),
            ..open.clone()
        };
    }
    let columns = usize::from(open.columns);
    let mut rows = list(9, columns, keys);
    rows.extend(["─".repeat(columns), NAMED.to_owned()]);
    let top = rows.len();
    let mut looks = vec![Vec::new(); top];
    looks.extend_from_slice(&open.looks);
    rows.extend_from_slice(&open.rows);
    let down = u16::try_from(top).expect("rows");
    Capture {
        rows: (rows.into_iter())
            .map(|row| row.trim_end().to_owned())
            .collect(),
        looks,
        cursor: cursor.map(|(column, row)| (column, row + down)),
        ..open.clone()
    }
}

fn read(recognizers: &Recognizers, capture: &Capture) -> Option<Reading> {
    recognizers.read(&screen(capture), None)
}

#[test]
fn the_view_tells_where_its_keys_go_and_what_the_open_conversation_shows() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let told = |name: &str| match name {
        "view-120-full" | "view-80-full" => (Keys::List.told(), true),
        "view-chat-110-full" => (Keys::Open.told(), true),
        "view-alone-80-full" => ("? all keys · alt+] split", false),
        _ => ("Delete \"errands\"? (y/n)", false),
    };
    for (name, text) in VIEWS {
        let (keys, open) = told(name);
        let reading = read(&recognizers, &capture(text));
        let Some(Surface::AgentView(view)) = reading.map(|reading| reading.surface) else {
            panic!("{name} reads as no view");
        };
        assert_eq!((view.keys.as_str(), view.alone), (keys, !open), "{name}");
        let shown = view.open.map(|reading| reading.surface);
        let idle = matches!(&shown, Some(Surface::Main(main))
            if main.composer == Composer::Empty
                && main.mode == Some(Mode::Default)
                && main.model.as_deref() == Some(MODEL));
        assert!(idle == open, "{name} shows {shown:?}");
    }
}

#[test]
fn the_open_conversation_reads_in_the_view_as_it_does_alone() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (name, text) in RECORDED {
        for (keys, beside) in [
            (Keys::List, true),
            (Keys::List, false),
            (Keys::Open, true),
            (Keys::Open, false),
        ] {
            let mut open = capture(text);
            if keys == Keys::List {
                open.cursor = None;
            }
            let alone = read(&recognizers, &open);
            let view = AgentView {
                keys: keys.told().to_owned(),
                alone: false,
                open: alone.map(Box::new),
            };
            let shown = read(&recognizers, &viewed(&open, keys, beside));
            assert_eq!(
                shown.map(|reading| reading.surface),
                Some(Surface::AgentView(view)),
                "{name}, keys to {keys:?}, beside {beside}"
            );
        }
    }
}

/// A person's own key is pressed where the list names it, and where nothing does, agy's is unless
/// the person gave that one something else to do.
#[test]
fn the_view_is_left_with_the_key_that_does_it() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let idle = recording("idle-120-full");
    let first = |keys: Keys, named: &str, rebound: bool| {
        let mut shown = viewed(&idle, keys, true);
        let last = shown.rows.last_mut().expect("the hint");
        *last = last.replacen("alt+]", named, 1);
        let mut script = Script::new(Intent::Stop, Room::Keep);
        if rebound {
            script.rebinds_view();
        }
        script.next(&read(&recognizers, &shown).expect("the view"))
    };
    let press = |key| Next::Press {
        key: StepKey::Key(key),
        anchor: Anchor::Hint,
    };
    let refused = Next::Done(Outcome::Refused {
        typed: 0,
        reason: Stop::Unsupported,
    });
    let own = || press(SendRegionKey::AltRightBracket);
    assert_eq!(first(Keys::List, "alt+]", false), own());
    assert_eq!(first(Keys::Open, "alt+]", false), own());
    let bound = press(SendRegionKey::ControlK);
    assert_eq!(first(Keys::List, "ctrl+k", true), bound);
    assert_eq!(first(Keys::List, "ctrl+shift+f9", true), refused);
    assert_eq!(first(Keys::Open, "alt+]", true), refused);
}
