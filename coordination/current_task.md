# Task brief

Status — Active

Task ID — TASK-20261229-001

## Goal

Create a new folder `test/` under the repository root and add a clean, standard-library Python script (`test/primes_under_100.py`) that prints all prime numbers strictly smaller than 100.

## Files in scope and exclusions

- **In scope:**
  - `test/primes_under_100.py` (new folder `test/` and script)
  - `coordination/implementation_report.md` (record implementation report using the same Task ID)
- **Exclusions:**
  - Leave `others/`, `gemini_feedback/`, `codex_feedback/`, `AGENTS.md`, `GEMINI.md`, `README.md`, `Gemini-Codex.md`, `.gitignore`, `coordination/current_task.md`, and `coordination/review.md` untouched.
  - Do **not** install Python or any packages.
  - Do **not** run `git commit`, `git push`, or change repository/global settings.
  - Do **not** include credentials or private data in the report.

## Acceptance criteria and verification steps

1. **File placement and dependencies:** `test/primes_under_100.py` exists under the repo root and uses only built-in / standard-library Python (no third-party imports).
2. **Correctness:** Running the script as main (`if __name__ == "__main__":`) prints all 25 prime numbers strictly less than 100 (`2` through `97`, excluding `0`, `1`, composites, and `>= 100`).
3. **Runtime check (or documented limitation):** Run `test/primes_under_100.py` if a working Python interpreter is already installed locally. If no Python interpreter is available (do not install one), record the exact check attempted and state that runtime verification could not be completed locally.
4. **Scope cleanliness:** `git status --short` shows only `coordination/current_task.md` (from Gemini), `coordination/implementation_report.md`, and `test/` (`test/primes_under_100.py`).
5. **Implementation report:** `coordination/implementation_report.md` includes `Task ID — TASK-20261229-001`, changes by file, check commands/results/evidence, and limitations.
