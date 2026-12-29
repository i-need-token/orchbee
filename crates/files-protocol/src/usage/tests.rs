use super::*;
use serde_json::json;

fn question(offsets: &[(i64, i16)]) -> UsageQuestion {
    UsageQuestion::Report {
        offsets: offsets
            .iter()
            .map(|&(from, minutes)| UsageOffset { from, minutes })
            .collect(),
        known: None,
    }
}

/// One conversation of one model with two rows.
fn report() -> serde_json::Value {
    json!({
        "version": "a-1",
        "unread": 0,
        "missing": [],
        "priced": "2026-12-23",
        "models": [{
            "id": "claude-opus-5-6",
            "price": {
                "kind": "listed",
                "input": 4.0,
                "cacheWrite": 5.0,
                "cacheWriteHour": 8.0,
                "cacheRead": 0.2,
                "output": 20.0,
            },
        }],
        "projects": [{ "name": "orchbee", "path": "/code/orchbee" }],
        "accounts": [{ "agent": "claude-code", "id": "5b2f", "name": ".claude" }],
        "conversations": [{
            "agent": "claude-code",
            "account": 0,
            "project": 0,
            "worktree": "fix-login",
            "id": "c",
        }],
        "fineFrom": 29_700_060,
        "rows": {
            "minute": [29_700_000, 29_700_065],
            "conversation": [0, 0],
            "model": [0, 0],
            "subagent": [0, 1],
            "answers": [3, 1],
            "input": [10, 1],
            "cacheWrite": [0, 0],
            "cacheWriteHour": [500, 0],
            "cacheRead": [9_000, 100],
            "output": [70, 7],
            "reasoning": [20, 0],
            "cost": [0, 0],
        },
        "limits": [{
            "account": 0,
            "at": 1_782_000_000_000_u64,
            "windows": [{ "minutes": 10_080, "reached": [] }],
        }],
    })
}

fn admitted(report: serde_json::Value) -> bool {
    let answer = json!({ "kind": "report", "report": report });
    serde_json::from_value::<UsageAnswer>(answer)
        .is_ok_and(|answer| answer.answers(&question(&[(0, 0)])))
}

#[test]
fn a_report_whose_columns_or_indexes_do_not_fit_is_refused() {
    assert!(admitted(report()));
    let broken = |column: &str, value: serde_json::Value| {
        let mut report = report();
        report["rows"][column] = value;
        admitted(report)
    };
    assert!(!broken("output", json!([70])));
    assert!(!broken("conversation", json!([0, 1])));
    assert!(!broken("model", json!([1, 0])));
    assert!(!broken("subagent", json!([0, 2])));
    assert!(!broken("minute", json!([29_700_065, 29_700_000])));
    assert!(!broken("cacheRead", json!([MAXIMUM_SAFE_INTEGER + 1, 0])));
    for (table, index) in [
        ("conversations", "project"),
        ("conversations", "account"),
        ("limits", "account"),
    ] {
        let mut astray = report();
        astray[table][0][index] = json!(1);
        assert!(!admitted(astray), "{table}.{index}");
    }
}

#[test]
fn an_odd_name_or_count_in_the_records_does_not_cost_the_report() {
    let mut odd = report();
    odd["models"][0]["id"] = json!("");
    odd["accounts"][0]["name"] = json!("");
    odd["projects"][0]["name"] = json!("a\nb".repeat(100));
    odd["conversations"][0]["worktree"] = json!("\u{e9}".repeat(200));
    odd["rows"]["output"] = json!([u64::MAX, 7]);
    let mut odd: UsageReport = serde_json::from_value(odd).unwrap();
    assert!(!odd.valid());
    odd.fit();
    assert!(odd.valid());
}

#[test]
fn only_a_question_that_knows_a_report_is_answered_as_unchanged() {
    let unchanged = UsageAnswer::Unchanged {};
    assert!(!unchanged.answers(&question(&[(0, 0)])));
    assert!(unchanged.answers(&UsageQuestion::Report {
        offsets: vec![UsageOffset {
            from: 0,
            minutes: 0,
        }],
        known: Some("a-1".to_owned()),
    }));
}

#[test]
fn the_clock_of_a_question_moves_forward_only() {
    assert!(question(&[(0, 60), (1_000, 120)]).valid());
    assert!(!question(&[]).valid());
    assert!(!question(&[(1_000, 120), (0, 60)]).valid());
    assert!(!question(&[(0, 60), (0, 120)]).valid());
    assert!(!question(&[(0, 24 * 60)]).valid());
}
