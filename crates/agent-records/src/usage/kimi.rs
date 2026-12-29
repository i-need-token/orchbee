//! Kimi Code's answers, from the log each agent of a session keeps:
//! `sessions/<folder>/<session>/agents/<agent>/wire.jsonl`, where the person's own agent is `main`.

use super::{Answer, Found, Reading, Record, Tokens, Watch, key, lines};
use serde::Deserialize;
use std::{
    io,
    path::{Path, PathBuf},
};

const MAIN: &str = "main";
/// Notes the folder and the title of a session.
const STATE_FILE: &str = "state.json";
const MAXIMUM_STATE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Deserialize)]
struct Used {
    #[serde(rename = "type")]
    kind: String,
    model: Option<String>,
    usage: Usage,
    /// Unix milliseconds.
    time: u64,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Usage {
    input_other: u64,
    input_cache_read: u64,
    input_cache_creation: u64,
    output: u64,
}

#[derive(Deserialize)]
struct State {
    cwd: Option<String>,
    title: Option<String>,
}

pub(super) fn places() -> Vec<PathBuf> {
    let configured = std::env::var_os("KIMI_CODE_HOME").filter(|value| !value.is_empty());
    let home = std::env::home_dir().map(|home| home.join(".kimi-code"));
    let homes = configured.map(PathBuf::from).into_iter().chain(home);
    homes.map(|home| home.join("sessions")).collect()
}

pub(super) fn holds(name: &str) -> bool {
    name == "wire.jsonl"
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.directory.is_none()
        && let [_folder, session, _agents, agent, _] =
            lines::below(&record.path, "sessions").as_slice()
    {
        reading.conversation = Some((*session).to_owned());
        reading.subagent = *agent != MAIN;
        reading.directory = state(&record.path).and_then(|state| state.cwd);
    }
    lines::read(&record.path, &mut reading.place, watch, |line| {
        let Some(used) = lines::parsed::<Used>(line, &[r#""usage.record""#]) else {
            return;
        };
        let tokens = Tokens {
            input: used.usage.input_other,
            cache_write: used.usage.input_cache_creation,
            cache_read: used.usage.input_cache_read,
            output: used.usage.output,
            ..Tokens::default()
        };
        if used.kind != "usage.record" || tokens.total() == 0 {
            return;
        }
        // A session that branched off another begins with a copy of that one's log.
        let numbers = [used.time, tokens.prompt(), tokens.output];
        let numbers = numbers.map(|number| number.to_string()).join(" ");
        found(Found::Answer(Answer {
            key: key(&["kimi", &numbers]),
            tokens,
            ..Answer::of(used.time, used.model.as_deref())
        }));
    })
}

/// The title of the session whose log is at `path`.
pub(super) fn title(path: &Path) -> Option<String> {
    state(path)?.title.filter(|title| !title.is_empty())
}

fn state(path: &Path) -> Option<State> {
    let session = path.ancestors().nth(3)?;
    let state = lines::bounded(&session.join(STATE_FILE), MAXIMUM_STATE_BYTES).ok()?;
    serde_json::from_slice(&state).ok()
}
