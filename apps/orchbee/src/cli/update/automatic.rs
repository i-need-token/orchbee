//! The automatic helper `--automatic-update`, which the Session Server runs on its schedule and for
//! About's Check for updates. It is `update` of the selected channel with three differences: it
//! only stages, downloading, verifying and publishing the offered version and its window part and
//! naming them in the ready record, `ready.json`, without activating anything or reading or
//! writing the user `Path` and the launcher, so only a person's `install <version>` makes the
//! version active; it writes only its progress records on standard error ([`super::progress`]);
//! and it prints only the `orchbee.update` document, whose `ready` names the staged version. Where
//! the offered version is active already and only its window is older, the window follows it. A
//! build that does not run automatic updates does not know the helper. Its grammar never changes;
//! help, completion and the Agent guide leave it out.
use super::{
    Output, Report, Settled, answer, document, engine, output, settle, start, update_release,
};
use crate::{invocation::OutputFormat, localization::Locale};

/// Runs one automatic update. Platform admission ran before dispatch.
pub(crate) fn run(locale: Locale) -> Output {
    let mut context = match start(
        super::super::execution::Capability::ReleaseUpdate,
        OutputFormat::Json,
        locale,
    ) {
        Ok(context) => context,
        Err(output) => return *output,
    };
    context.progress.report_to(Box::new(std::io::stderr()));
    let mut report = Report::new();
    let result = update_release(
        None,
        engine::RunMode::Stage,
        &|_, _, _| {},
        &mut context,
        &mut report,
    );
    let settled = settle(context, &report, result);
    answer_document(&report, settled, locale)
}

/// The helper's whole answer for a settled run, whatever its outcome: one `orchbee.update` document
/// on standard output and nothing more on standard error.
pub(super) fn answer_document(report: &Report, settled: Settled, locale: Locale) -> Output {
    let encoded =
        output::encode_document(&document(None, report, settled.error, settled.interrupted));
    answer(encoded, String::new(), settled, OutputFormat::Json, locale)
}
