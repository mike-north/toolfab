<!-- BEGIN ECOSYSTEM RESPONSIBILITIES -->
## Responsibilities across the ecosystem

This repository is one layer of a five-layer system. Each layer owns one concern; work that belongs to another layer goes there, even when it would be quicker to do it here.

| Layer | Owns | Must not do |
|---|---|---|
| **sh-ast** | Shell syntax: a faithful TypeScript binding, via WASM, of the maintained Go fork of mvdan/sh (mike-north/sh). The grammar itself lives in that fork; sh-ast owns the binding, the AST and its types, positions, traversal, printing. Grammar or lexer changes go to the fork and arrive here through the binding. | Interpret words, resolve commands, track working directories, or express any policy. Reimplement any part of the grammar in TypeScript. |
| **sh-analysis** | Observations over sh-ast syntax: word resolution, command sites and argv0, wrapper chains (sudo, env, command, xargs and the like), interpreter invocations, working-directory and path facts, each with explicit uncertainty. Facts only. | Parse shell itself, decide what is allowed, format diagnostics, or know about ESLint, hosts, or agents. |
| **eslint-sh** | Lint policy for shell files on disk: the ESLint language, rules, presets, fixes, and the projection of sh-analysis facts into diagnostics. | Intercept commands at run time, reimplement word or command resolution, or approve tools. |
| **command-steering** | Invocation-time steering of an agent's shell commands: the rule schema (matcher and action), the engine, host adapters, the daemon and shell shim, decision logs. Consumes sh-ast and sh-analysis for canonicalization. Owns the rule format that other layers register into. | Build, vet, or approve tools; act as a sandbox or permission system; reimplement parsing or analysis. |
| **toolsmith** | The lifecycle of agent-proposed narrow tools: proposal, feedback during proposal, staging, human approval, the registry, revocation. Registers rule instances into command-steering's format and consumes eslint-sh for proposal analysis. | Match or steer commands at invocation time; define its own rule or matcher format. |

Signs an implementation has strayed, each a reason to stop and move the work:

- A shell lexer, tokenizer, or heredoc handling written in TypeScript anywhere (grammar changes belong in the Go fork that sh-ast binds).
- sh-analysis code that returns a verdict, a severity, or advice instead of a fact.
- eslint-sh code that reads hook payloads, sockets, or live commands.
- command-steering code that stages, hashes, or approves a tool, or that inspects words by regex instead of asking sh-analysis.
- toolsmith code that decides what to do with a command an agent is about to run.

When a needed capability sits in another layer and does not exist yet, add it there (or record the gap in that repository) rather than approximating it here.

## Clarification (2026-11-06, lead of leads)

The prohibition on TypeScript lexing, tokenizing and heredoc handling targets reimplementing
grammar: scanning source text to decide where tokens, words or heredoc bodies begin and end.
A guard that derives every position from sh-ast nodes (for example, checking that the text at
the end of a `Redirect.Hdoc` range is the redirect's delimiter before shortening an edit) is
consumption of the binding, not reimplementation, and is allowed. When such a guard exists
only because the binding's positions are imprecise, that imprecision is a sh-ast (or Go fork)
defect to report and fix upstream, so the guard can eventually be deleted.

Command and dependency harvesting (enumerating command sites, argv0, wrappers, what a script
invokes) is sh-analysis's responsibility. Design documents in eslint-sh that assign it to
`ast-services` predate the split; they describe extraction debt, not a competing boundary.

## Addendum (2026-11-06): toolprep, a sixth layer

| Layer | Owns | Must not do |
|---|---|---|
| **toolprep** | One semantic reach policy for agent-authored executables (what they execute, reach over the network, read, write, and whether they touch credentials), compiled into per-language lint presets; exceptions with required reasons; coverage reporting; provenance on findings; merging SARIF from any evaluator. Produces findings for the author and the reviewer. | Decide anything: no verdicts, gates or approvals (the human judges; consumers such as toolsmith write their own rules over findings). Implement a language's analysis itself (eslint-sh owns the shell evaluator; ESLint and typescript-eslint own TypeScript). Run or schedule jobs. Know about tool lifecycle or registries. |

Straying signs: a verdict, threshold or "approved" state computed inside toolprep; a lint rule implemented inside toolprep rather than in the language's lint plugin; command-steering wanting to know what a command *means* (secrets, network) rather than what it *looks like*, which is a rule toolprep should emit downward, never understanding steering should grow.

## Rename (2026-11-06): toolsmith is now toolfab

Mike renamed the tool-lifecycle layer from toolsmith to toolfab (fabricate, and fabulous). Every "toolsmith" above reads as toolfab. The rename of the ai-plugins plugin and package, the dotfiles steering hook that points at it, and the "propose a narrow tool" wording in command-steering docs is a hard rename with no alias, per the no-backward-compat rule, and is a separate piece of work to be briefed through the ai-plugins lead when Mike says so.
<!-- END ECOSYSTEM RESPONSIBILITIES -->

## Founding toolfab facts

toolfab is proposal/review/approval/curation lifecycle only: proposal path, staging, human review handshake, registry pins/capability summaries, toolbox scaffold, curation (existing tool, native command, extension, consolidation, new tool, retirement), command-history mining. Hard rename from toolsmith with NO alias, including home registry and user commands; Mike owns chezmoi dotfiles hook and agents leave it untouched. A toolbox is scaffolded lint/typecheck/test project with default language and allowed set; first usable version supports shell AND TypeScript. Feedback is the project's own check command. Proposal = branch/PR on toolbox repo; approval = merge; registry pin = commit; revocation = revert. toolprep supplies assessment findings/readiness at proposal and reassessment; toolfab never grows its own checker. Existing bash -n/shellcheck gate only temporary until toolprep exists. Submission rules (e.g. cannot submit error-level deterministic findings) belong to toolfab and are rules over findings, not assessment. toolfab registers ordinary command-steering external rules and never owns invocation matching/schema. Tool-to-tool calls compose capability summaries at process boundaries; summaries come from toolprep readiness. Existing extraction behavior is inherited debt, not implementation proof of target contracts. No compatibility shims before first usable version. All releases stay 0.x until owner removes gate.

## Engineering and delivery constraints

- Write tests FIRST from specifications or intended outcomes; record actual red-before-green evidence in work records. Do not derive expectations from implementation output.
- Preserve durable semantic intent throughout modules, constants, types, functions and classes: what values mean, why an abstraction exists, its responsibilities, boundaries and invariants. Keep comments useful as implementation details evolve. Update comments when contracts change. Let types express structure; avoid narrating declarations or implementation steps. Temporary progress and completion notes belong in work records. Consider composition or a new abstraction when a change substantially expands existing responsibilities.
- All maintained software is strict TypeScript; generated distributable JavaScript has source provenance. No explicit or implicit any, or unsafe operations. Every lint suppression needs a substantive explanation and unused suppressions fail checks.
- New commits author Mike North <michael.l.north@gmail.com>. Plain outcome-focused commit messages, no AI attribution or internal milestone names.
- All packages stay 0.x until Mike removes the release gate; no override or compatibility shims before the first usable version.
- GitHub writes are allowed only under mike-north, never through raw API writes. No merge or publication without owner authorization. Keep work in the assigned worktree and branch. Never write ai-plugins or Mike's chezmoi hook.
- GitHub Copilot reviews on Mike's pull requests are always authorized, including private repositories.
- Enable Remote Control for every managed Claude session with /remote-control and verify it is active; preserve the conversation on supported interactive resume.
