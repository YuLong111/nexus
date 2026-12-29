# Gemini and Codex collaboration

This repository supports a manual handoff between Gemini in Antigravity and Codex. Both tools should open the same checkout. Git records the changes. Saving a file does not start an agent.

## Run one task

1. Ask Gemini to fill in [the task brief](coordination/current_task.md) with a unique ID, scope and testable acceptance criteria.
2. Ask Codex to implement that task and record the same ID, changes and test evidence in [the implementation report](coordination/implementation_report.md).
3. Ask Gemini to inspect the changes and verify each criterion in [the review](coordination/review.md). Return any failed checks to Codex with steps to reproduce them.
4. Review the files in GitHub Desktop and commit the completed task before reusing the templates. Check that all three IDs match.

## First trial

Try a read-only task first. Ask Codex to list the tracked coordination files and identify who writes each one. Compare its answer with `git ls-files coordination` and the steps above.

Gemini reported that its Windows sandbox blocked access to the local Codex configuration. If that happens, use the manual handoff. Keep credentials and local configuration outside Git.

## References

- [Original collaboration guide](Gemini-Codex.md)
- [Gemini's verification report](gemini_feedback/verification_report.md) records the environment before repository setup. It includes local paths. Review both documents before public sharing.
- [Gemini instructions](GEMINI.md) and [Codex instructions](AGENTS.md) apply to their named roles only.

The unrelated Pawbeat project in `others/` stays local.
