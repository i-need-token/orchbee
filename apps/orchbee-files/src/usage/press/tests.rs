//! By which way a question is put again.

use orchbee_agent_records::usage::Said;
use orchbee_local_runtime::{CommandFailure, TypedOutput};

use super::Way;

fn ran(kind: &str, failure: Option<CommandFailure>, complained: &str) -> TypedOutput {
    TypedOutput {
        kind: kind.into(),
        printed: String::new(),
        complained: complained.into(),
        exit_code: failure.map(|_| 2),
        failure,
    }
}

/// To ask a provider twice costs people their sign-ins, and to ask in the person's own folder may
/// leave servers running. So only a run that did not get as far as the provider is followed by another.
#[test]
fn a_question_is_put_again_only_where_the_run_did_not_take_it() {
    let first = Way::default();
    let itself = Way {
        itself: true,
        own: false,
    };
    let own = Way {
        itself: false,
        own: true,
    };
    let both = Way {
        itself: true,
        own: true,
    };
    let failed = Some(CommandFailure::ExitFailure);
    let late = Some(CommandFailure::Timeout);

    // The person's wrapper adds an option that does not go with the question.
    let behind = ran(
        "Function",
        failed,
        "error: unexpected argument '--yolo' found",
    );
    assert_eq!(first.other(&Said::Nothing, &behind, false), Some(itself));
    assert_eq!(own.other(&Said::Nothing, &behind, false), Some(both));
    let explained = ran("Alias", None, "Usage: agy.exe usage [flags]");
    assert_eq!(first.other(&Said::Nothing, &explained, true), Some(itself));

    // The Agent answered, may have asked, or failed by itself.
    for (said, ran) in [
        (Said::Nothing, ran("Function", None, "")),
        (Said::Nothing, ran("Function", late, "")),
        (Said::Nothing, ran("Application", failed, "")),
        (Said::TooOften, ran("Function", failed, "")),
        (Said::SignedOut, ran("Function", failed, "")),
    ] {
        assert_eq!(first.other(&said, &ran, false), None, "{said:?} {ran:?}");
    }

    // Antigravity cannot be told to work in our folder, or finds no sign-in there.
    let unknown = ran(
        "Function",
        failed,
        "flags provided but not defined: -gemini_dir",
    );
    assert_eq!(first.other(&Said::Nothing, &unknown, true), Some(own));
    let nobody = ran("Application", failed, "");
    assert_eq!(itself.other(&Said::SignedOut, &nobody, true), Some(both));
    assert_eq!(first.other(&Said::NoPlan, &nobody, true), None);
}
