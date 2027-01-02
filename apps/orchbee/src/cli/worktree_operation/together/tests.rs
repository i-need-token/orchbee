use super::*;
use crate::cli_text::CliText;
use crate::localization::Locale;
use serde_json::Value;

fn surveyed(roots: &[&str]) -> Vec<SurveyedRepository> {
    let one = |root: &&str| {
        serde_json::from_value(json!({
            "name": root.rsplit('/').next(),
            "root": root,
            "commonDirectory": format!("{root}/.git"),
            "base": "main",
            "checkouts": [{"path": root, "branch": "main", "linked": false, "missing": false, "workspaces": []}],
            "branches": [],
            "moreBranches": false,
        }))
        .unwrap()
    };
    roots.iter().map(one).collect()
}

#[test]
fn a_name_takes_the_one_repository_that_has_it_and_a_refusal_names_what_there_is() {
    let surveyed = surveyed(&["C:/code/shop", "C:/code/api", "D:/fork/api"]);
    assert_eq!(named("shop", &surveyed).unwrap(), 0);
    let schema: Value = serde_json::from_str(include_str!(
        "../../schemas/orchbee.cli.failure.repositories.json"
    ))
    .unwrap();
    let schema = jsonschema::draft202012::new(&schema).unwrap();
    // A name is taken exactly: another case may be another repository.
    for (name, kind, shown) in [
        ("Shop", FailureKind::NotFound, &["shop", "api"][..]),
        (
            "api",
            FailureKind::Ambiguous,
            &["C:/code/api", "D:/fork/api"],
        ),
    ] {
        let failure = named(name, &surveyed).unwrap_err();
        assert_eq!(failure.kind, kind);
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let text = CliText::new(locale).cli_failure(&failure);
            for shown in shown {
                let shown = crate::native_path::display(shown);
                assert!(text.contains(&shown), "{text}");
            }
        }
        let document = serde_json::from_slice(
            &crate::cli::failure_output(
                failure,
                Some(crate::invocation::OutputFormat::Json),
                Locale::EnUs,
            )
            .stdout,
        )
        .unwrap();
        schema.validate(&document).unwrap();
    }
}
