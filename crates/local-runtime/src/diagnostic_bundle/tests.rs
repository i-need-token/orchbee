// A bundle leaves the machine, so each class of private text a settings file or a Host record can
// hold gets a refusal here; the archive test proves a standard reader can open the result.
use super::archive::crc32;
use super::host_records::closed_lines;
use super::{DiagnosticRedactor, diagnostic_archive, redact_settings};

fn redactor() -> DiagnosticRedactor {
    DiagnosticRedactor::new(
        Some(r"C:\Users\Person"),
        [
            ("ORCHBEE_RUNTIME_BASE", r"D:\runtime-base\"),
            ("TEMP", r"C:\Users\Person\AppData\Local\Temp"),
            ("LOCALAPPDATA", "x"),
        ],
    )
}

const SETTINGS: &str = r#"
# My password is hunter2 and the build server is at C:\Users\Person\ci
api_key = "sk-live-unrecognized"

[terminal]
new_cwd = 'c:/users/person/work'

[appearance]
window_title = "https://deploy:pa55@updates.example.com/manifest.json?token=abc123#latest"

[worktrees]
directory = 'D:\runtime-base\trees'

[[worktrees.repositories]]
root = 'C:\Users\Person\repo'
after_create = ["private-setup", "private-check"]

[agents.quota_resume]
enabled = true
prompt = 'Continue the private research draft'

[[keys.command]]
type = "shell"
key = "g"
command = "git push --force https://user:tok@example.com/repo"
description = "Push from C:\\Users\\Person\\src"

[secrets]
token = "ghp_unrecognized_table"
"#;

#[test]
fn settings_keep_their_keys_without_any_private_value() {
    let redacted = redact_settings(SETTINGS, &redactor()).expect("valid TOML");
    for (class, private) in [
        ("file contents in a comment", "hunter2"),
        ("comment path", "ci"),
        ("unrecognized key", "sk-live-unrecognized"),
        ("unrecognized table", "ghp_unrecognized_table"),
        ("command", "git push"),
        ("worktree setup", "private-setup"),
        ("worktree check", "private-check"),
        ("URL credential", "pa55"),
        ("URL query", "abc123"),
        ("home path", "users/person"),
        ("home path", r"Users\\Person"),
        ("environment value", "runtime-base"),
        ("custom resume prompt", "private research draft"),
    ] {
        assert!(
            !redacted
                .to_ascii_lowercase()
                .contains(&private.to_ascii_lowercase()),
            "{class} reached the bundle:\n{redacted}"
        );
    }
    let parsed: toml::Table = redacted.parse().expect("the bundle's settings stay TOML");
    assert_eq!(parsed["api_key"].as_str(), Some("<unrecognized>"));
    assert_eq!(
        parsed["agents"]["quota_resume"]["prompt"].as_str(),
        Some("<prompt>")
    );
    assert_eq!(parsed["terminal"]["new_cwd"].as_str(), Some("<home>/work"));
    assert_eq!(
        parsed["appearance"]["window_title"].as_str(),
        Some("https://<credential>@updates.example.com/manifest.json?<query>#latest")
    );
    assert_eq!(
        parsed["worktrees"]["directory"].as_str(),
        Some(r"<env:ORCHBEE_RUNTIME_BASE>\trees")
    );
    let command = &parsed["keys"]["command"][0];
    assert_eq!(command["command"].as_str(), Some("<command>"));
    assert_eq!(command["key"].as_str(), Some("g"));
    assert_eq!(
        command["description"].as_str(),
        Some(r"Push from <home>\src")
    );
    assert!(
        parsed["secrets"]["token"]
            .as_str()
            .is_some_and(|value| value.starts_with('<') && value.ends_with('>'))
    );
    assert_eq!(redact_settings("not = [valid", &redactor()), None);
}

#[test]
fn launch_profiles_lose_their_commands_arguments_and_environment() {
    let settings = r#"
[[terminal.profiles.windows]]
id = "tool"
name = 'Tool in C:\Users\Person'
kind = "custom-executable"
executable = 'C:\Users\Person\bin\tool.exe'
arguments = ["--api-token", "s3cret-value"]
environment = { OPENAI_API_KEY = "sk-proj-value" }

[terminal]
scrollback_bytes = 10000000
"#;
    let redacted = redact_settings(settings, &redactor()).expect("valid TOML");
    for (class, private) in [
        ("command", "tool.exe"),
        ("argument", "--api-token"),
        ("argument", "s3cret-value"),
        ("environment value", "sk-proj-value"),
        ("home path", "Person"),
    ] {
        assert!(
            !redacted.contains(private),
            "{class} reached the bundle:\n{redacted}"
        );
    }
    let parsed: toml::Table = redacted.parse().expect("the bundle's settings stay TOML");
    let profile = &parsed["terminal"]["profiles"]["windows"][0];
    assert_eq!(profile["kind"].as_str(), Some("custom-executable"));
    assert_eq!(profile["executable"].as_str(), Some("<command>"));
    assert_eq!(
        profile["arguments"],
        toml::Value::Array(vec!["<argument>".into(), "<argument>".into()])
    );
    assert_eq!(
        parsed["terminal"]["scrollback_bytes"].as_integer(),
        Some(10_000_000)
    );
}

#[test]
fn every_carried_document_loses_home_folder_and_url_secrets() {
    let mut document = serde_json::json!({
        "runtimeDirectory": {"path": "\\\\?\\C:\\USERS\\PERSON\\AppData\\Local\\Temp\\orchbee"},
        "C:\\Users\\Person\\key": ["https://a:b@host/x?q=1", "plain"],
    });
    redactor().scrub_json(&mut document);
    assert_eq!(
        document,
        serde_json::json!({
            "runtimeDirectory": {"path": "\\\\?\\<env:TEMP>\\orchbee"},
            "<home>\\key": ["https://<credential>@host/x?<query>", "plain"],
        })
    );
}

#[test]
fn archives_open_as_standard_stored_zip_files() {
    assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
    let entries = vec![
        ("manifest.json".to_owned(), b"{}".to_vec()),
        ("logs/2026-11-08.jsonl".to_owned(), b"line\n".to_vec()),
    ];
    let archive = diagnostic_archive(&entries, 1_762_570_245).expect("archive");
    let u16_at = |offset: usize| u16::from_le_bytes([archive[offset], archive[offset + 1]]);
    let u32_at = |offset: usize| {
        u32::from_le_bytes([
            archive[offset],
            archive[offset + 1],
            archive[offset + 2],
            archive[offset + 3],
        ])
    };
    let end = archive.len() - 22;
    assert_eq!(u32_at(end), 0x0605_4b50);
    assert_eq!(u16_at(end + 10), 2);
    let mut central = u32_at(end + 16) as usize;
    for (name, data) in &entries {
        assert_eq!(u32_at(central), 0x0201_4b50);
        assert_eq!(u16_at(central + 10), 0, "stored");
        assert_eq!(u32_at(central + 16), crc32(data));
        let name_length = u16_at(central + 28) as usize;
        assert_eq!(
            &archive[central + 46..central + 46 + name_length],
            name.as_bytes()
        );
        let local = u32_at(central + 42) as usize;
        assert_eq!(u32_at(local), 0x0403_4b50);
        let start = local + 30 + u16_at(local + 26) as usize;
        assert_eq!(&archive[start..start + data.len()], data.as_slice());
        central += 46 + name_length;
    }
}

#[test]
fn host_records_carry_only_closed_lines() {
    let written = concat!(
        r#"{"time_unix_ms":1765000000000,"event":"move-failed","step":"restore","code":"move-failed","reason":"invalid-record","error":"InvalidRowCount","suppressed":0}"#,
        "\n",
        r#"{"format":1,"role":"terminal-host","kind":"exit","error":null,"module_offset":null}"#,
        "\n",
        r#"{"event":"move-failed","error":"C:\\Users\\Person\\secret.txt"}"#,
        "\n",
        r#"{"event":"move-failed","error":"two words"}"#,
        "\n",
        r#"{"event":"slow-turn","turn":{"title":"vim notes.md"}}"#,
        "\n",
        r#"{"Event":"slow-turn"}"#,
        "\n",
        "program output that reached the file\n",
        r#"{"event":"slow-turn","elapsed_ms":-1}"#,
    );
    let (kept, omitted) = closed_lines(written.as_bytes(), &redactor());
    assert_eq!(
        String::from_utf8(kept).expect("UTF-8"),
        concat!(
            r#"{"code":"move-failed","error":"InvalidRowCount","event":"move-failed","reason":"invalid-record","step":"restore","suppressed":0,"time_unix_ms":1765000000000}"#,
            "\n",
            r#"{"error":null,"format":1,"kind":"exit","module_offset":null,"role":"terminal-host"}"#,
            "\n",
        )
    );
    assert_eq!(omitted, 6);
}
