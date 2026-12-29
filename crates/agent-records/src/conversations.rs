//! What an Agent's own records say of its conversations: the title of each, by the rule its
//! records follow, the earlier conversations it held in a folder, each by its id, title and when
//! it was last active, with what was said last in the newest of Antigravity's, and the side
//! question Antigravity last answered beside one. The title is what the Agent gave the
//! conversation where it gives one, else the first line of the person's first message that is more
//! than a slash command, cut at [`MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS`] characters; each
//! provider's module names its sources. Every read is bounded, and nothing read here is kept beyond
//! what its caller holds or logged.
//!
//! [`MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS`]: orchbee_workbench_protocol::MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS

use orchbee_workbench_protocol::{
    AgentConversationList, AgentConversationProvider, AgentLookupConversation, AgentLookupExchange,
    MAXIMUM_AGENT_LOOKUP_CONVERSATIONS, PresentationConversationTitle,
};
use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

use crate::claude;

mod antigravity;
mod claude_code;
mod codex;
mod lines;
#[cfg(test)]
mod tests;

/// The most bytes of a record's start a list reads.
const LIST_HEAD_BYTES: u64 = 64 * 1024;
/// The most bytes of a record's end a list reads.
const LIST_TAIL_BYTES: u64 = 64 * 1024;
/// The most records one list reads: twice what it shows, so that the subagents' and other
/// folders' records it passes over seldom shorten it.
const MAXIMUM_LIST_READS: usize = 2 * MAXIMUM_AGENT_LOOKUP_CONVERSATIONS;
/// The most conversations of a list, its newest, that say what was said last in them.
const MAXIMUM_LIST_EXCHANGES: usize = 50;
/// The most bytes a list grows to, encoded, with what was said last: under the result's budget by
/// what the answer adds around the list and where its conversations are open.
const LIST_BYTES_WITH_EXCHANGES: usize = 240 * 1024;
/// The latest time a list can carry: the largest integer a JSON number holds exactly.
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// One earlier conversation as a list shows it.
#[derive(Debug)]
struct Earlier {
    id: String,
    title: Option<PresentationConversationTitle>,
    /// Unix milliseconds by this machine's clock.
    last_active: u64,
}

pub use antigravity::SideExchange;
pub(crate) use antigravity::SideReader;

/// Reads the title of one conversation as its record grows.
#[derive(Debug)]
pub struct TitleReader(Provided);

#[derive(Debug)]
enum Provided {
    ClaudeCode(claude_code::ClaudeCode),
    Codex(codex::Codex),
    Antigravity(antigravity::Antigravity),
}

impl TitleReader {
    #[must_use]
    pub fn new(provider: AgentConversationProvider) -> Self {
        Self(match provider {
            AgentConversationProvider::ClaudeCode => Provided::ClaudeCode(Default::default()),
            AgentConversationProvider::Codex => Provided::Codex(Default::default()),
            AgentConversationProvider::Antigravity => Provided::Antigravity(Default::default()),
        })
    }

    /// The title of the conversation `id`, whose record is `record`, once what was read can tell
    /// it: `Some(None)` for a conversation without one yet. `home` is the person's home folder.
    ///
    /// # Errors
    ///
    /// Any error reading the record.
    pub fn read(
        &mut self,
        home: &Path,
        id: &str,
        record: &Path,
    ) -> io::Result<Option<Option<PresentationConversationTitle>>> {
        match &mut self.0 {
            Provided::ClaudeCode(reader) => reader.read(record),
            Provided::Codex(reader) => reader.read(home, id, record),
            Provided::Antigravity(reader) => reader.read(home, id, record),
        }
    }
}

/// The conversations `provider` held in `folder`, in the files of the home folder `home`, the most
/// recently active first, as many as a list holds; `more` says older ones were left out, or may have
/// been.
#[must_use]
pub fn earlier(
    home: &Path,
    provider: AgentConversationProvider,
    folder: &str,
) -> AgentConversationList {
    earlier_in(provider, home, &claude::roots(home), folder)
}

/// [`earlier`] for the home folder `home` and Claude Code's configuration directories `claude`.
fn earlier_in(
    provider: AgentConversationProvider,
    home: &Path,
    claude: &[PathBuf],
    folder: &str,
) -> AgentConversationList {
    let (mut found, mut more) = match provider {
        AgentConversationProvider::ClaudeCode => claude_code::earlier(claude, folder),
        AgentConversationProvider::Codex => codex::earlier(home, folder),
        AgentConversationProvider::Antigravity => antigravity::earlier(home, folder),
    };
    found.retain(|earlier| (1..=MAXIMUM_SAFE_INTEGER).contains(&earlier.last_active));
    found.sort_unstable_by(|left, right| {
        right
            .last_active
            .cmp(&left.last_active)
            .then_with(|| left.id.cmp(&right.id))
    });
    more |= found.len() > MAXIMUM_AGENT_LOOKUP_CONVERSATIONS;
    found.truncate(MAXIMUM_AGENT_LOOKUP_CONVERSATIONS);
    let mut list = AgentConversationList {
        conversations: found
            .into_iter()
            .map(|earlier| AgentLookupConversation {
                id: earlier.id,
                title: earlier.title.map(|title| title.as_str().to_owned()),
                last_active: earlier.last_active,
                open_in: None,
                last: None,
            })
            .collect(),
        more,
    };
    if provider == AgentConversationProvider::Antigravity {
        add_exchanges(&mut list, |id| antigravity::last_exchange(home, id));
    }
    list
}

/// Adds what was said last, as `read` finds it for an id, to the newest conversations of `list`,
/// up to the one with which the list would outgrow [`LIST_BYTES_WITH_EXCHANGES`].
fn add_exchanges(
    list: &mut AgentConversationList,
    read: impl Fn(&str) -> Option<AgentLookupExchange>,
) {
    let Ok(encoded) = serde_json::to_vec(list) else {
        return;
    };
    let mut bytes = encoded.len();
    for row in list.conversations.iter_mut().take(MAXIMUM_LIST_EXCHANGES) {
        let Some(last) = read(&row.id) else {
            continue;
        };
        let Ok(encoded) = serde_json::to_vec(&last) else {
            continue;
        };
        bytes += r#","last":"#.len() + encoded.len();
        if bytes >= LIST_BYTES_WITH_EXCHANGES {
            return;
        }
        row.last = Some(last);
    }
}

/// Whether `request`, a message the person sent, is only a slash command such as `/compact`: a
/// slash and the command's name, which may hold `-`, `_` and `:`, and nothing else. A message that
/// is a path, such as `/etc/hosts`, names no command: its slash or its dot is no part of a name.
fn bare_command(request: &str) -> bool {
    request.trim().strip_prefix('/').is_some_and(|name| {
        !name.is_empty()
            && name.chars().all(|character| {
                character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | ':')
            })
    })
}

/// The last `most` bytes of the file at `path`, from the start of a line.
fn tail_text(path: &Path, most: u64) -> io::Result<String> {
    let mut file = File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(most);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(most).read_to_end(&mut bytes)?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(match (start, text.find('\n')) {
        (0, _) => text.into_owned(),
        (_, Some(end)) => text[end + 1..].to_owned(),
        (_, None) => String::new(),
    })
}
