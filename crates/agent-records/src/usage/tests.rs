//! Every answer a record holds is given with the same key wherever it stands, and nothing else that
//! carries numbers is taken for one.
use super::{
    Conversation, Found, Layout, Limits, Reading, Record, Said, Speed, Tokens, UsageAgent, Watch,
    Window,
};
use super::{
    HandedOver, antigravity_status_line, antigravity_told, apart, claude, codex, records_in, titles,
};
use crate::Version;
use std::{
    cell::Cell,
    fs,
    path::{Path, PathBuf},
};

const RECORDED: &str = r#"{"timestamp":"2026-12-01T10:00:03.000Z","type":"token_usage_record","payload":{"thread_id":"t1","response_id":"resp_1","usage":{"input_tokens":1000,"cached_input_tokens":900,"output_tokens":50,"reasoning_output_tokens":20,"total_tokens":1050}}}"#;
const COUNTED: &str = r#"{"timestamp":"2026-12-01T10:00:04.000Z","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"input_tokens":1000,"cached_input_tokens":900,"output_tokens":50,"total_tokens":1050},"last_token_usage":{"input_tokens":1000,"cached_input_tokens":900,"output_tokens":50,"total_tokens":1050}},"rate_limits":{"limit_id":"codex","primary":{"used_percent":12.5,"window_minutes":300,"resets_at":1796000000},"secondary":null,"plan_type":"plus"}}}"#;
const TURN: &str = r#"{"timestamp":"2026-12-01T10:00:01.000Z","type":"turn_context","payload":{"model":"gpt-6.2-sol"}}"#;
const FAST: &str = r#"{"timestamp":"2026-12-01T10:00:01.000Z","type":"event_msg","payload":{"type":"thread_settings_applied","thread_settings":{"service_tier":"priority"}}}"#;

/// The first line of the rollout of thread `id`, written by release `version`.
fn thread(id: &str, version: &str, more: &str) -> String {
    format!(
        r#"{{"timestamp":"2026-12-01T10:00:00.000Z","type":"session_meta","payload":{{"id":"{id}","session_id":"t1","cwd":"/code/shop","cli_version":"{version}"{more}}}}}"#
    )
}

/// A folder under the system temporary directory, removed on drop.
struct Folder(PathBuf);

impl Folder {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let name = format!("orchbee-usage-{:032x}", u128::from_le_bytes(nonce));
        let path = std::env::temp_dir().join(name);
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    fn write(&self, path: &str, content: impl AsRef<[u8]>) -> PathBuf {
        let path = self.0.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, content).unwrap();
        path
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// An answer without its time.
#[derive(Clone, Debug, Eq, PartialEq)]
struct Given {
    key: u64,
    model: String,
    speed: Speed,
    tokens: Tokens,
    cost: Option<u64>,
    /// The conversation it was found in, where the record holds many.
    within: Option<Conversation>,
    /// The account that asked for it, where the record names one.
    account: Option<u64>,
}

fn found(agent: UsageAgent, path: &Path, reading: &mut Reading) -> (Vec<Given>, Vec<Limits>) {
    let record = Record {
        agent,
        home: PathBuf::new(),
        shared: false,
        path: path.to_owned(),
        size: 0,
        modified: 0,
    };
    let mut given = Vec::new();
    let mut told = Vec::new();
    let mut within = None;
    let mut account = None;
    let take = |found: Found<'_>| match found {
        Found::Conversation(conversation) => within = Some(conversation),
        Found::Account(named) => account = Some(named),
        Found::Answer(answer) => given.push(Given {
            key: answer.key,
            model: answer.model.to_owned(),
            speed: answer.speed,
            tokens: answer.tokens,
            cost: answer.cost,
            within: within.clone(),
            account,
        }),
        Found::Limits(limits) => told.push(limits),
    };
    record.read(reading, &Watch::default(), take).unwrap();
    (given, told)
}

fn read(agent: UsageAgent, path: &Path, reading: &mut Reading) -> Vec<Given> {
    found(agent, path, reading).0
}

/// A line of a Claude Code transcript for the answer `id`, with `more` in front of its message.
fn claude_line(kind: &str, id: &str, model: &str, output: u64, more: &str) -> String {
    format!(
        concat!(
            r#"{{{}"cwd":"C:\\code\\shop","message":{{"model":"{}","id":"{}","usage":"#,
            r#"{{"input_tokens":3,"cache_creation_input_tokens":100,"cache_read_input_tokens":5000,"#,
            r#""output_tokens":{},"cache_creation":{{"ephemeral_1h_input_tokens":40}},"#,
            r#""output_tokens_details":{{"thinking_tokens":7}}}}}},"#,
            r#""type":"{}","timestamp":"2026-12-01T10:00:00.000Z"}}"#,
            "\n"
        ),
        more, model, id, output, kind
    )
}

#[test]
fn a_claude_code_answer_has_one_key_on_all_its_lines_and_other_lines_give_none() {
    let folder = Folder::new();
    let transcript = [
        claude_line("assistant", "msg_1", "claude-opus-5-6", 20, ""),
        claude_line("assistant", "msg_1", "claude-opus-5-6", 20, ""),
        // The result of a sub-agent repeats what its own record holds.
        claude_line("user", "msg_9", "claude-opus-5-6", 900, ""),
        claude_line("assistant", "msg_2", "<synthetic>", 9, ""),
        claude_line("assistant", "msg_3", "claude-haiku-5-5", 4, ""),
    ];
    let path = folder.write("projects/shop/c1.jsonl", transcript.concat());
    let mut reading = Reading::default();
    let given = read(UsageAgent::ClaudeCode, &path, &mut reading);
    let models: Vec<&str> = given.iter().map(|answer| answer.model.as_str()).collect();
    assert_eq!(
        models,
        ["claude-opus-5-6", "claude-opus-5-6", "claude-haiku-5-5"]
    );
    assert_eq!(given[0], given[1]);
    assert_ne!(given[0].key, given[2].key);
    let tokens = Tokens {
        input: 3,
        cache_write: 60,
        cache_write_hour: 40,
        cache_read: 5_000,
        output: 20,
        reasoning: 7,
    };
    assert_eq!(given[0].tokens, tokens);
    assert_eq!(tokens.total(), 5_123);
    assert_eq!(reading.conversation.as_deref(), Some("c1"));
    assert_eq!(reading.directory.as_deref(), Some("C:\\code\\shop"));
    assert!(!reading.subagent);
}

#[test]
fn a_claude_code_conversation_says_whose_each_turn_is() {
    let folder = Folder::new();
    let owner = |account: &str, organization: &str| {
        format!(
            r#"{{"type":"session-owner","accountUuid":"{account}","organizationUuid":"{organization}","sessionId":"c1"}}{}"#,
            "\n"
        )
    };
    let answer = |id: &str| claude_line("assistant", id, "claude-opus-5-6", 20, "");
    let mut transcript = [
        owner("a", "o1"),
        answer("msg_1"),
        owner("a", "o1"),
        answer("msg_2"),
        owner("a", "o2"),
        answer("msg_3"),
    ]
    .concat();
    let path = folder.write("projects/shop/c1.jsonl", &transcript);
    let mut reading = Reading::default();
    let given = read(UsageAgent::ClaudeCode, &path, &mut reading);
    let accounts: Vec<_> = given.iter().map(|answer| answer.account.unwrap()).collect();
    assert_eq!(accounts[0], accounts[1]);
    assert_ne!(accounts[1], accounts[2]);
    // What is read later names the account only when it is another one.
    transcript += &[
        owner("a", "o2"),
        answer("msg_4"),
        owner("a", "o1"),
        answer("msg_5"),
    ]
    .concat();
    folder.write("projects/shop/c1.jsonl", &transcript);
    let given = read(UsageAgent::ClaudeCode, &path, &mut reading);
    let later: Vec<_> = given.iter().map(|answer| answer.account).collect();
    assert_eq!(later, [None, Some(accounts[0])]);
}

#[test]
fn a_refused_claude_code_request_says_which_limit_is_reached() {
    let folder = Folder::new();
    let refused = |kind: &str| {
        let limit = r#""quotaLimits":{"status":"rejected","resetsAt":1796130000,"rateLimitType":""#;
        let limit = format!(r#"{limit}{kind}"}},"#);
        claude_line("assistant", "msg_1", "<synthetic>", 0, &limit)
    };
    // One that holds for some models only leaves the others.
    let transcript = [refused("seven_day_opus"), refused("five_hour")].concat();
    let path = folder.write("projects/shop/c1.jsonl", transcript);
    let given = found(UsageAgent::ClaudeCode, &path, &mut Reading::default());
    let reached = Limits {
        id: "five_hour".to_owned(),
        models: None,
        plan: None,
        at: 1_796_119_200_000,
        refused: true,
        windows: vec![Window {
            minutes: Some(300),
            used: 10_000,
            resets_at: Some(1_796_130_000_000),
        }],
    };
    assert_eq!(given, (Vec::new(), vec![reached]));
}

#[test]
fn a_copy_of_a_claude_code_answer_is_known_or_left_out() {
    let folder = Folder::new();
    let line = |more: &str| claude_line("assistant", "msg_1", "claude-opus-5-6", 20, more);
    let original = folder.write("projects/shop/c1.jsonl", line(r#""requestId":"req_1","#));
    let original = read(UsageAgent::ClaudeCode, &original, &mut Reading::default());

    // A side question starts with the answers of its conversation, asked for by other requests.
    let aside = line(r#""requestId":"req_2","isSidechain":true,"#);
    let aside = folder.write("projects/shop/c1/subagents/agent-a.jsonl", aside);
    let mut reading = Reading::default();
    let copied = read(UsageAgent::ClaudeCode, &aside, &mut reading);
    assert_eq!(copied, original);
    assert_eq!(reading.conversation.as_deref(), Some("c1"));
    assert!(reading.subagent);

    // A fork names the conversation it copied; a compacted conversation empties the counts.
    let fork = line(r#""forkedFrom":{"sessionId":"c1"},"#);
    let zeroes = [":3,", ":100,", ":5000,", ":20,"]
        .iter()
        .fold(line(""), |line, count| line.replacen(count, ":0,", 1));
    let fork = folder.write("projects/shop/c2.jsonl", [fork, zeroes].concat());
    let copied = read(UsageAgent::ClaudeCode, &fork, &mut Reading::default());
    assert!(copied.is_empty());
}

#[test]
fn answers_that_a_line_of_claude_code_leaves_out_of_its_usage_count_beside_it() {
    let folder = Folder::new();
    let given = |iterations: &str| {
        let usage = format!(r#""usage":{{"iterations":[{iterations}],"#);
        let line = claude_line("assistant", "msg_1", "claude-opus-5-6", 20, "");
        let line = line.replacen(r#""usage":{"#, &usage, 1);
        let path = folder.write("projects/shop/c1.jsonl", line);
        let given = read(UsageAgent::ClaudeCode, &path, &mut Reading::default());
        let answers = given.into_iter();
        let answers = answers.map(|answer| (answer.model, answer.tokens.total()));
        answers.collect::<Vec<_>>()
    };
    let own = ("claude-opus-5-6".to_owned(), 5_123);
    let other = |model: &str, total| (model.to_owned(), total);

    let usual = r#"{"type":"message","input_tokens":3,"output_tokens":20}"#;
    let advisor = r#"{"type":"advisor_message","model":"claude-fable-5-2","input_tokens":70,"output_tokens":5}"#;
    let advised = given(&[usual, advisor].join(","));
    assert_eq!(advised, [own.clone(), other("claude-fable-5-2", 75)]);

    let stopped =
        r#"{"type":"message","model":"claude-fable-5-2","input_tokens":535,"output_tokens":8}"#;
    let took_over = r#"{"type":"fallback_message","model":"claude-opus-5-6","input_tokens":3,"output_tokens":20}"#;
    let fell_back = given(&[stopped, took_over].join(","));
    assert_eq!(fell_back, [own.clone(), other("claude-fable-5-2", 543)]);
    assert_eq!(given(usual), [own]);
}

#[test]
fn a_record_is_read_on_from_its_last_whole_line_and_anew_once_it_is_rewritten() {
    let folder = Folder::new();
    let line = |id: &str, output| claude_line("assistant", id, "claude-opus-5-6", output, "");
    let [first, second] = [line("msg_1", 20), line("msg_2", 30)];
    let half = second.len() / 2;
    let name = "projects/shop/c1.jsonl";
    let path = folder.write(name, format!("{first}{}", &second[..half]));
    let mut reading = Reading::default();
    let outputs = |reading: &mut Reading| -> Vec<u64> {
        let given = read(UsageAgent::ClaudeCode, &path, reading);
        given.iter().map(|answer| answer.tokens.output).collect()
    };
    assert_eq!(outputs(&mut reading), [20]);
    assert_eq!(reading.place.offset, u64::try_from(first.len()).unwrap());
    folder.write(name, format!("{first}{second}"));
    assert_eq!(outputs(&mut reading), [30]);
    assert!(outputs(&mut reading).is_empty());
    let longer = line("msg_3", 7_000);
    folder.write(name, format!("{longer}{second}{first}"));
    assert_eq!(outputs(&mut reading), [7_000, 30, 20]);
}

#[test]
fn a_codex_answer_counts_by_its_record_and_the_event_beside_it_says_the_limits() {
    let folder = Folder::new();
    let meta = thread("t2", "0.179.0", r#","thread_source":"subagent""#);
    // The second event tells of an answer no record holds, which this release always writes.
    let copied = COUNTED.replace("1050", "2100");
    let path = folder.write(
        "sessions/rollout-1.jsonl",
        [&meta, TURN, FAST, RECORDED, COUNTED, COUNTED, &copied, ""].join("\n"),
    );
    let mut reading = Reading::default();
    let (given, told) = found(UsageAgent::Codex, &path, &mut reading);
    assert_eq!(given.len(), 1);
    assert_eq!(given[0].model, "gpt-6.2-sol");
    assert_eq!(given[0].speed, Speed::Fast);
    let tokens = Tokens {
        input: 100,
        cache_read: 900,
        output: 50,
        reasoning: 20,
        ..Tokens::default()
    };
    assert_eq!(given[0].tokens, tokens);
    assert_eq!(reading.conversation.as_deref(), Some("t1"));
    assert!(reading.subagent);
    let window = Window {
        minutes: Some(300),
        used: 1_250,
        resets_at: Some(1_796_000_000_000),
    };
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].windows, [window]);
    assert_eq!(told[0].plan.as_deref(), Some("plus"));
}

/// What is asked now and what stood beside an answer must be one allowance to who keeps them.
#[test]
fn claude_code_is_believed_only_what_its_provider_says_now() {
    let command = UsageAgent::ClaudeCode.own_command().unwrap();
    let said = |usage: &str| {
        let answer = format!(r#"{{"request_id":"limits","subtype":"success","response":{usage}}}"#);
        let printed = format!(r#"{{"type":"control_response","response":{answer}}}"#);
        command.answer(&printed, "", 7)
    };
    let week = r#""percent":97,"resets_at":"2026-12-31T00:00:00+00:00""#;
    let now = format!(
        r#"{{"subscription_type":"max","rate_limits_available":true,"rate_limits":{{"seven_day":{{"utilization":97}},"limits":[
        {{"kind":"weekly_all",{week},"scope":null}},
        {{"kind":"weekly_scoped",{week},"scope":{{"model":{{"display_name":"Fable"}}}}}}]}}}}"#
    );
    let Said::Limits(limits) = said(&now.replace('\n', "")) else {
        panic!("the provider's rows are the limits");
    };
    let told: Vec<_> = limits
        .iter()
        .map(|limits| (limits.models.as_deref(), limits.plan.as_deref()))
        .collect();
    assert_eq!(told, [(None, Some("max")), (Some("Fable"), Some("max"))]);
    // The provider was not reached or refused: numbers of up to an hour ago, or none.
    let stored = r#"{"rate_limits_available":true,"rate_limits":{"seven_day":{"utilization":42}}}"#;
    let none = r#"{"rate_limits_available":true,"rate_limits":null}"#;
    assert_eq!([said(stored), said(none)], [Said::Nothing, Said::Nothing]);
    let by_use = r#"{"rate_limits_available":false,"rate_limits":null}"#;
    assert_eq!(said(by_use), Said::NoPlan);
}

#[test]
fn codex_names_the_limits_it_is_asked_for_as_its_records_do() {
    let folder = Folder::new();
    let meta = thread("t1", "0.179.0", "");
    let path = folder.write(
        "sessions/rollout-1.jsonl",
        [&meta, TURN, COUNTED, ""].join("\n"),
    );
    let (_, recorded) = found(UsageAgent::Codex, &path, &mut Reading::default());

    let command = UsageAgent::Codex.own_command().unwrap();
    let main = r#"{"limitId":"codex","limitName":null,"primary":{"usedPercent":12.5,"windowDurationMins":300,"resetsAt":1796000000},"secondary":null,"planType":"plus"}"#;
    let own = main.replace(r#""codex""#, r#""codex_spark""#);
    let lines = [
        r#"{"id":1,"result":{"userAgent":"orchbee/0.179.0"}}"#.to_owned(),
        r#"{"method":"remoteControl/status/changed","params":{}}"#.to_owned(),
        format!(
            r#"{{"id":2,"result":{{"rateLimits":{main},"rateLimitsByLimitId":{{"codex":{main},"codex_spark":{own}}}}}}}"#
        ),
    ];
    let answered = command.questions.unwrap().answered;
    assert!(!answered(&lines[..2].join("\n")) && answered(&lines.join("\n")));
    let Said::Limits(told) = command.answer(&lines.join("\n"), "", recorded[0].at) else {
        panic!("Codex told its limits");
    };
    assert_eq!(told[0], recorded[0]);
    assert_eq!(told[1].id, "codex_spark");

    let answered = |version: &str, message: &str| {
        let greeting =
            format!(r#"{{"id":1,"result":{{"userAgent":"orchbee/{version} (Mac OS 26.1.0)"}}}}"#);
        let line = format!(r#"{{"id":2,"error":{{"code":-32600,"message":"{message}"}}}}"#);
        command.answer(&format!("{greeting}\n{line}"), "", 0)
    };
    let refused = |message: &str| answered("0.179.0", message);
    let unknown = "Invalid request: invalid type: map, expected unit";
    let failed =
        "failed to fetch codex rate limits: GET https://chatgpt.com/backend-api/wham/usage";
    assert_eq!(
        [
            refused("codex account authentication required to read rate limits"),
            refused("chatgpt authentication required to read rate limits"),
            refused(&format!("{failed} failed: 429 Too Many Requests")),
            refused(&format!("{failed} failed: 503 Service Unavailable")),
            answered("0.153.0", unknown),
        ],
        [
            Said::SignedOut,
            Said::NoPlan,
            Said::TooOften,
            Said::Nothing,
            Said::Outdated
        ]
    );
}

/// Such a question starts programs of the person's each time, so the clock must not be the one to put it.
#[test]
fn a_question_in_antigravitys_own_folder_starts_what_the_person_set_up_there() {
    let starts = |file: &str, text: &str| {
        let folder = Folder::new();
        folder.write(file, text);
        apart::starts_programs(&folder.0.join(".gemini").join("antigravity-cli"))
    };
    let servers = ".gemini/config/mcp_config.json";
    let off = r#"{"mcpServers":{"mine":{"command":"mine","disabled":true}}}"#;
    assert!(!starts(servers, ""), "as Antigravity makes it");
    assert!(!starts(servers, r#"{"mcpServers":{}}"#));
    assert!(starts(servers, off));
    assert!(starts(servers, &off[1..]), "a file that cannot be read");
    assert!(!starts(".gemini/config/config.json", "{}"));
    assert!(starts(".gemini/config/plugins/mine/plugin.json", "{}"));
    assert!(starts(".agents/plugins.json", "{}"));
}

/// Codex says beside an answer what was used when it began, and many threads answer at once.
#[test]
fn an_answer_that_took_long_takes_back_nothing_that_was_used() {
    let said = |minute: u64, used: u32, resets_at: u64| Limits {
        id: "codex".to_owned(),
        models: None,
        plan: Some("pro".to_owned()),
        at: minute * 60_000,
        refused: false,
        windows: vec![Window {
            minutes: Some(10_080),
            used,
            resets_at: Some(resets_at),
        }],
    };
    let end = 1_796_000_000_000;
    let (known, late) = (said(10, 9_200, end), said(11, 5_700, end + 1_000));
    let joined = known.clone().joined(late.clone());
    assert_eq!((joined.at, joined.windows[0].used), (known.at, 9_200));
    assert_eq!(late.joined(known.clone()), joined);
    // What is said for longer was given back, and another end is that of the next window.
    for later in [said(30, 5_700, end), said(11, 100, end + 7 * 86_400_000)] {
        assert_eq!(known.clone().joined(later.clone()), later);
    }
}

#[test]
fn a_codex_branch_leaves_out_the_answers_of_the_thread_it_left() {
    let folder = Folder::new();
    let meta = thread("t2", "0.179.0", r#","forked_from_id":"t1""#);
    let own = RECORDED.replace("t1", "t2").replace("resp_1", "resp_2");
    let path = folder.write(
        "sessions/rollout-2.jsonl",
        [&meta, TURN, RECORDED, COUNTED, &own, ""].join("\n"),
    );
    let given = read(UsageAgent::Codex, &path, &mut Reading::default());
    let alone = folder.write("sessions/rollout-3.jsonl", [&own, ""].join("\n"));
    let alone = read(UsageAgent::Codex, &alone, &mut Reading::default());
    assert_eq!(given.len(), 1);
    assert_eq!(given[0].key, alone[0].key);
}

#[test]
fn a_codex_event_counts_only_where_no_record_stands_for_it() {
    let folder = Folder::new();
    // Rollouts of a release without records; the second branched off the first.
    let old = [&thread("t1", "0.120.0", ""), TURN, COUNTED, COUNTED, ""].join("\n");
    let old = folder.write("sessions/rollout-1.jsonl", old);
    let branch = COUNTED.replace("10:00:04", "11:30:00");
    let branch = [&thread("t2", "0.120.0", ""), TURN, &branch, ""].join("\n");
    let branch = folder.write("sessions/rollout-2.jsonl", branch);
    let old = read(UsageAgent::Codex, &old, &mut Reading::default());
    assert_eq!(old.len(), 1);
    assert_eq!(old[0].tokens.output, 50);
    assert_eq!(
        read(UsageAgent::Codex, &branch, &mut Reading::default()),
        old
    );
}

#[test]
fn a_rollout_goes_on_where_it_stopped_after_codex_packed_it() {
    let folder = Folder::new();
    let start = [TURN, RECORDED, ""].join("\n");
    let path = folder.write("sessions/rollout-1.jsonl", &start);
    let mut reading = Reading::default();
    assert_eq!(read(UsageAgent::Codex, &path, &mut reading).len(), 1);
    let later = RECORDED.replace("resp_1", "resp_2");
    let packed = ruzstd::encoding::compress_to_vec(
        format!("{start}{later}\n").as_bytes(),
        ruzstd::encoding::CompressionLevel::Fastest,
    );
    fs::remove_file(&path).unwrap();
    folder.write("sessions/rollout-1.jsonl.zst", packed);
    let places = vec![folder.0.join("sessions"), folder.0.join("missing")];
    let found = records_in(UsageAgent::Codex, Layout::below(places, codex::holds));
    assert_eq!(found.len(), 1);
    assert!(found[0].name().ends_with("rollout-1.jsonl"));
    let given = read(UsageAgent::Codex, &found[0].path, &mut reading);
    assert_eq!(given.len(), 1);
    // The model is still the one the turn named before the rollout was packed.
    assert_eq!(given[0].model, "gpt-6.2-sol");
}

#[test]
fn a_folder_of_records_that_two_homes_share_counts_once() {
    let folder = Folder::new();
    let line = claude_line("assistant", "msg_1", "claude-opus-5-6", 20, "");
    folder.write(".claude/projects/shop/c1.jsonl", line);
    let real = folder.0.join(".claude").join("projects");
    // A place that names the same folder another way stands for the link a person makes.
    let other = folder.0.join(".claude").join("projects").join(".");
    let places = vec![real, other, folder.0.join(".claude-work").join("projects")];
    let layout = Layout {
        places,
        ..claude::layout()
    };
    let found = records_in(UsageAgent::ClaudeCode, layout);
    assert_eq!(found.len(), 1);
    assert!(found[0].home.ends_with(".claude"));
    assert!(!found[0].shared);
}

/// Windows lets not everybody make a link.
#[cfg(unix)]
#[test]
fn accounts_that_share_their_records_are_told_apart_by_what_each_keeps_of_a_conversation() {
    let folder = Folder::new();
    for path in ["c1.jsonl", "c2/subagents/agent-a.jsonl", "c3.jsonl"] {
        folder.write(&format!(".claude/projects/shop/{path}"), "");
    }
    folder.write(".claude/session-env/c1/env", "");
    folder.write(".claude-work/file-history/c2/a", "");
    let [real, linked] = [".claude", ".claude-work"].map(|home| folder.0.join(home));
    std::os::unix::fs::symlink(real.join("projects"), linked.join("projects")).unwrap();
    let layout = Layout {
        places: vec![real.join("projects"), linked.join("projects")],
        ..claude::layout()
    };
    let records = records_in(UsageAgent::ClaudeCode, layout);
    let home = |name: &str| {
        let record = records.iter().find(|record| record.path.ends_with(name));
        let record = record.unwrap();
        (!record.shared).then(|| record.home.file_name().unwrap().to_owned())
    };
    assert_eq!(home("c1.jsonl"), Some(".claude".into()));
    assert_eq!(home("agent-a.jsonl"), Some(".claude-work".into()));
    assert_eq!(home("c3.jsonl"), None);
}

#[test]
fn a_codex_review_counts_once_and_settings_without_a_service_end_the_fast_one() {
    let folder = Folder::new();
    let review = r#"{"timestamp":"2026-12-01T10:00:02.000Z","type":"event_msg","payload":{"type":"raw_response_completed","response_id":"resp_r","guardian":{"parent_turn_id":"u1","model":"codex-auto-review"},"token_usage":{"input_tokens":70,"cached_input_tokens":60,"output_tokens":3,"total_tokens":73}}}"#;
    let settled = FAST.replace(r#""service_tier":"priority""#, r#""model":"gpt-6.2-sol""#);
    let first = thread("t1", "0.176.0", "");
    let second = RECORDED.replace("resp_1", "resp_2");
    let rollout = [&first, TURN, FAST, review, RECORDED, &settled, &second, ""].join("\n");
    let path = folder.write("sessions/rollout-1.jsonl", rollout);
    let given = read(UsageAgent::Codex, &path, &mut Reading::default());
    let answers: Vec<_> = given
        .iter()
        .map(|answer| (answer.model.as_str(), answer.speed, answer.tokens.total()))
        .collect();
    assert_eq!(
        answers,
        [
            ("codex-auto-review", Speed::Standard, 73),
            ("gpt-6.2-sol", Speed::Fast, 1_050),
            ("gpt-6.2-sol", Speed::Standard, 1_050),
        ]
    );
}

/// `usage/tests/opencode.db` is a database SQLite made with pages of 512 bytes, so that a long row
/// goes on in pages of its own and the table has pages that lead to others. What came last lies in
/// the log beside it, after which a transaction was taken back.
#[test]
fn an_opencode_answer_counts_once_it_is_whole_in_the_session_that_had_it_asked() {
    let folder = Folder::new();
    let path = folder.write("opencode.db", include_bytes!("tests/opencode.db"));
    let mut reading = Reading::default();
    let given = read(UsageAgent::OpenCode, &path, &mut reading);
    let session = |id: &str, subagent| {
        Some(Conversation {
            id: id.to_owned(),
            directory: Some("/code/shop".to_owned()),
            subagent,
        })
    };
    let first = Tokens {
        input: 10,
        cache_write: 30,
        cache_read: 100,
        output: 25,
        reasoning: 5,
        ..Tokens::default()
    };
    let summary = |given: &[Given]| -> Vec<(u64, Option<u64>, Option<Conversation>)> {
        let answers = given.iter();
        let answers =
            answers.map(|answer| (answer.tokens.total(), answer.cost, answer.within.clone()));
        answers.collect()
    };
    // The copy in the branch, what Claude Code answered and what is not whole yet are left out.
    assert_eq!(given[0].tokens, first);
    assert_eq!(
        summary(&given),
        [
            (165, Some(250_000), session("ses_root", false)),
            (15, None, session("ses_root", true)),
            (7, None, session("ses_branch", false)),
        ]
    );
    let of = [("ses_branch", &*path), ("ses_none", &*path)];
    let named = titles(UsageAgent::OpenCode, &folder.0, &of);
    assert_eq!(named, [Some("Prices again".to_owned()), None]);

    folder.write("opencode.db-wal", include_bytes!("tests/opencode.db-wal"));
    let more = read(UsageAgent::OpenCode, &path, &mut reading);
    let root = session("ses_root", false);
    let expected = [(23, None, root.clone()), (11, None, root)];
    assert_eq!(summary(&more), expected);
    assert!(read(UsageAgent::OpenCode, &path, &mut reading).is_empty());
}

#[test]
fn a_compaction_of_antigravity_is_a_request_to_the_model_before_it() {
    let folder = Folder::new();
    let step = |index: u64, kind: &str, model: &str| {
        let counts = r#""input_tokens":10,"cache_read_tokens":100,"output_tokens":25"#;
        let at = format!("2026-12-01T10:00:0{index}Z");
        format!(r#"{{"step_index":{index},"type":"{kind}","created_at":"{at}",{model}{counts}}}"#)
            + "\n"
    };
    let answer = step(1, "PLANNER_RESPONSE", r#""model":"gemini-4-argon-high","#);
    let path = "brain/c1/.system_generated/logs/transcript.jsonl";
    let transcript = folder.write(path, &answer);
    let mut reading = Reading::default();
    read(UsageAgent::Antigravity, &transcript, &mut reading);
    // It is written long after the answer before it was read.
    folder.write(path, answer + &step(2, "CHECKPOINT", ""));
    let given = read(UsageAgent::Antigravity, &transcript, &mut reading);
    let given: Vec<_> = given
        .iter()
        .map(|answer| (answer.model.as_str(), answer.tokens.total()))
        .collect();
    assert_eq!(given, [("gemini-4-argon-high", 135)]);
}

/// A run of Antigravity that stands still says its last numbers again, and a new one begins with those
/// it kept. After an answer it asks for them.
#[test]
fn what_antigravity_says_is_news_where_it_is_new_or_ends_an_answer() {
    let folder = Folder::new();
    let home = folder.0.canonicalize().unwrap();
    let ends = r#""reset_time":"2026-12-30T12:00:00Z""#;
    let input = |session: &str, state: &str, tokens: Option<u64>, left: f64| {
        let tokens = serde_json::json!(tokens);
        format!(
            r#"{{"session_id":"{session}","email":"one@example.com","plan_tier":"Pro","conversation_title":"Mine","agent_state":"{state}","context_window":{{"total_input_tokens":{tokens},"total_output_tokens":0}},"quota":{{"gemini-5h":{{"remaining_fraction":{left},{ends},"reset_in_seconds":60}},"gemini-weekly":{{"remaining_fraction":1,"disabled":true}},"3p-weekly":{{"remaining_fraction":0.5,{ends}}}}}}}"#
        )
    };
    let mut file: Option<Vec<u8>> = None;
    let mut read = |input: &str, at: u64| {
        let told = antigravity_told(file.as_deref(), input.as_bytes(), &home, at);
        file = told.or_else(|| file.take());
        folder.write("told/antigravity-1.json", file.as_deref().unwrap());
        let mut news = HandedOver::default().news(&folder.0.join("told"), 100);
        let mut limits = news.remove(0).limits;
        for limits in &mut limits {
            assert_eq!(limits.plan.take().as_deref(), Some("Pro"));
        }
        limits
    };
    // Which run says in what state, after how many tokens and at what time how much is left, and
    // since when that is known.
    for (session, state, tokens, left, at, known) in [
        // Without the tokens, as the file was before they were counted.
        ("a", "idle", None, 0.75, 1, (0.75, 1)),
        ("a", "idle", Some(5), 0.75, 2, (0.75, 1)),
        ("b", "idle", Some(0), 0.75, 3, (0.75, 1)),
        ("a", "working", Some(6), 0.5, 4, (0.5, 4)),
        ("b", "idle", Some(0), 0.75, 5, (0.5, 4)),
        ("a", "idle", Some(7), 0.5, 6, (0.5, 6)),
        ("a", "idle", Some(7), 0.5, 7, (0.5, 6)),
        // The end of an answer, before and after it asked for the numbers that `a` knows already.
        ("b", "idle", Some(2), 0.75, 8, (0.5, 6)),
        ("b", "idle", Some(2), 0.5, 9, (0.5, 9)),
        ("c", "working", Some(0), 0.5, 10, (0.5, 9)),
        ("b", "working", Some(3), 0.25, 11, (0.25, 11)),
    ] {
        // The answer to a question names the same limits, but no plan.
        let answer = format!(
            r#"{{"command":{{"data":{{"groups":[{{"name":"Gemini Models","buckets":[{{"id":"gemini-5h","window":"5h","remaining_fraction":{},{ends}}}]}},{{"name":"Claude and GPT Models","buckets":[{{"id":"3p-weekly","window":"weekly","remaining_fraction":0.5,{ends}}}]}}]}}}}}}"#,
            known.0
        );
        let command = UsageAgent::Antigravity.own_command().unwrap();
        assert_eq!(
            Said::Limits(read(&input(session, state, tokens, left), at)),
            command.answer(&answer, "", known.1),
            "{session} at {at}"
        );
    }
    let file = String::from_utf8(file.unwrap()).unwrap();
    assert!(!file.contains("example.com") && !file.contains("Mine"));
}

/// Settings for one run take the place of the person's status line, so they must know it.
#[test]
fn antigravity_gets_a_status_line_beside_the_one_that_is_known() {
    let folder = Folder::new();
    let own = Cell::new(None);
    let run = |settings: Option<&str>| {
        let release = || own.get().and_then(Version::parse);
        let (beside, line) = antigravity_status_line(&folder.0, settings, release)?;
        Some((beside.len(), line.get("command").cloned()))
    };
    let settings = |text: &str| {
        folder.write(".gemini/antigravity-cli/settings.json", text);
        run(None).map(|(_, command)| command)
    };
    let release = |version: &str| {
        let log =
            format!("I1217 01:50:16.506986 27 server.go:1] Language server version: {version}\n");
        let log = format!(
            "I1217 01:50:16.506986 27 server.go:1] Starting language server process with pid 9\n{log}"
        );
        folder.write(".gemini/antigravity-cli/log/cli-20261217_015016.log", log);
    };
    assert_eq!(settings("{}"), None, "a release that is not known");
    own.set(Some("1.6.2"));
    assert_eq!(settings("{}"), Some(None), "the first run");
    release("1.6.1");
    assert_eq!(
        settings("{}"),
        None,
        "a release that shows the command's window"
    );
    release("1.6.2");
    assert_eq!(settings("{}"), Some(None));
    let own = r#"{"statusLine":{"type":"command","command":"mine.cmd"}}"#;
    assert_eq!(settings(own), Some(Some("mine.cmd".into())));
    let off = own.replace(r#""type""#, r#""enabled":false,"type""#);
    assert_eq!(settings(&off), Some(None), "one that is turned off");
    assert_eq!(settings(&own[1..]), None, "settings that cannot be read");
    let key = r#"{"modelProvider":"gemini"}"#;
    assert_eq!(settings(key), None, "an API key, which has no limits");

    // What the run names itself replaces the same key of the file, the whole of it.
    settings(own);
    let named = folder.write("named.json", r#"{"model":"flash"}"#);
    for (named, line) in [
        (named.to_str().unwrap(), Some((1, Some("mine.cmd".into())))),
        (
            r#"{"statusLine":{"command":"its.cmd"}}"#,
            Some((0, Some("its.cmd".into()))),
        ),
        (r#"{"statusLine":{"padding":4}}"#, Some((0, None))),
        (key, None),
        ("{", None),
        ("gone.json", None),
    ] {
        assert_eq!(run(Some(named)), line, "{named}");
    }
}

#[test]
fn every_agents_counts_become_the_same_kinds_of_tokens() {
    let folder = Folder::new();
    let given = |agent, path: &str, lines: &[&str]| {
        let path = folder.write(path, [lines, &[""]].concat().join("\n"));
        let mut reading = Reading::default();
        let given = read(agent, &path, &mut reading);
        let [answer] = given.as_slice() else {
            panic!("{agent:?}: {given:?}");
        };
        let whose = (reading.conversation, reading.directory, reading.subagent);
        (answer.tokens, answer.cost, whose)
    };
    let tokens = |cache_write, cache_write_hour, reasoning| Tokens {
        input: 10,
        cache_write,
        cache_write_hour,
        cache_read: 100,
        output: 25,
        reasoning,
    };
    let whose = |id: &str, subagent| (Some(id.to_owned()), Some("/shop".to_owned()), subagent);

    let antigravity = [
        r#"{"step_index":1,"type":"PLANNER_RESPONSE","created_at":"2026-12-01T10:00:01Z","model":"gemini-4-argon-high","input_tokens":10,"cache_read_tokens":100,"output_tokens":25}"#,
    ];
    let path = "brain/c1/.system_generated/logs/transcript.jsonl";
    let answer = given(UsageAgent::Antigravity, path, &antigravity);
    assert_eq!(answer.0, tokens(0, 0, 0));
    assert_eq!(answer.2.0.as_deref(), Some("c1"));

    let session =
        r#"{"type":"session","id":"s1","timestamp":"2026-12-01T10:00:00Z","cwd":"/shop"}"#;
    let omp = r#"{"type":"message","id":"a1","timestamp":"2026-12-01T10:00:01Z","message":{"role":"assistant","model":"claude-opus-5-6","usage":{"input":10,"output":25,"cacheRead":100,"cacheWrite":30,"cttl":{"ephemeral1h":20},"reasoningTokens":5,"cost":{"total":0.0125}}}}"#;
    let path = "omp/sessions/-shop/2026-12-01_s1/Reader.jsonl";
    let answer = given(UsageAgent::Omp, path, &[session, omp]);
    assert_eq!(answer, (tokens(10, 20, 5), Some(12_500), whose("s1", true)));

    let pi = r#"{"type":"compaction","id":"a2","timestamp":"2026-12-01T10:00:01Z","summary":"","usage":{"input":10,"output":25,"cacheRead":100,"cacheWrite":30,"cacheWrite1h":20,"reasoning":5,"cost":{"total":0}}}"#;
    let path = "pi/sessions/--shop--/2026-12-01_s1.jsonl";
    let answer = given(UsageAgent::Pi, path, &[session, pi]);
    assert_eq!(answer, (tokens(10, 20, 5), None, whose("s1", false)));

    let header = r#"{"sessionId":"g1","kind":"main"}"#;
    let gemini = r#"{"id":"m1","timestamp":"2026-12-01T10:00:01.000Z","type":"gemini","model":"gemini-4-argon","tokens":{"input":108,"output":20,"cached":100,"thoughts":5,"tool":2,"total":135}}"#;
    folder.write("tmp/shop/.project_root", "/shop\n");
    let path = "tmp/shop/chats/session-1.jsonl";
    let answer = given(UsageAgent::Gemini, path, &[header, gemini]);
    assert_eq!(answer, (tokens(0, 0, 5), None, whose("g1", false)));

    let qwen = r#"{"uuid":"u1","sessionId":"q1","timestamp":"2026-12-01T10:00:01.000Z","type":"assistant","cwd":"/shop","model":"qwen3.7-max","usageMetadata":{"promptTokenCount":110,"candidatesTokenCount":25,"thoughtsTokenCount":5,"totalTokenCount":135,"cachedContentTokenCount":100}}"#;
    let path = "projects/shop/chats/q1.jsonl";
    let answer = given(UsageAgent::Qwen, path, &[qwen]);
    assert_eq!(answer, (tokens(0, 0, 5), None, whose("q1", false)));

    let kimi = r#"{"type":"usage.record","agentId":"agent-1","model":"kimi-k3","usage":{"inputOther":10,"output":25,"inputCacheRead":100,"inputCacheCreation":30},"time":1796119201000}"#;
    folder.write(
        "kimi/sessions/shop/k1/state.json",
        r#"{"cwd":"/shop","title":"Prices"}"#,
    );
    let path = "kimi/sessions/shop/k1/agents/agent-1/wire.jsonl";
    let answer = given(UsageAgent::Kimi, path, &[kimi]);
    assert_eq!(answer, (tokens(30, 0, 0), None, whose("k1", true)));

    let start = r#"{"type":"session.start","id":"e1","timestamp":"2026-12-01T10:00:00.000Z","data":{"sessionId":"p1","context":{"cwd":"/shop"}}}"#;
    let copilot = r#"{"type":"session.usage_record","id":"e2","timestamp":"2026-12-01T10:00:01.000Z","data":{"usage":{"model":"gpt-6.2-sol","inputTokens":140,"outputTokens":25,"cacheReadTokens":100,"cacheWriteTokens":30,"reasoningTokens":5,"cost":1.0,"apiCallId":"call_1"}}}"#;
    let path = "session-state/p1/events.jsonl";
    let answer = given(UsageAgent::Copilot, path, &[start, copilot]);
    assert_eq!(answer, (tokens(30, 0, 5), None, whose("p1", false)));

    let grok = r#"{"turns":[{"turnNumber":1,"endedAt":"2026-12-01T10:00:01.123456+00:00","modelUsage":{"grok-4.7":{"inputTokens":140,"outputTokens":25,"cachedReadTokens":100,"cacheCreationTokens":30,"reasoningTokens":5,"modelCalls":3,"costUsdTicks":390640000}}}]}"#;
    folder.write("grok/r1/summary.json", r#"{"info":{"cwd":"/shop"}}"#);
    let answer = given(UsageAgent::Grok, "grok/r1/usage.json", &[grok]);
    assert_eq!(answer, (tokens(30, 0, 5), Some(39_064), whose("r1", false)));

    let cline = r#"{"messages":[{"id":"m1","ts":1796119201000,"modelInfo":{"id":"claude-opus-5-6"},"metrics":{"inputTokens":140,"outputTokens":20,"cacheReadTokens":100,"cacheWriteTokens":30,"reasoningTokenCount":5}}]}"#;
    folder.write("cline/l1/l1.json", r#"{"cwd":"/shop"}"#);
    let answer = given(UsageAgent::Cline, "cline/l1/l1.messages.json", &[cline]);
    assert_eq!(answer, (tokens(30, 0, 5), None, whose("l1", false)));
}
