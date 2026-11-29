@AGENTS.md
@docs/WORKFLOW_RULES.md
@docs/YOUTUBE_API_RULES.md

## Other AIs (Codex, Antigravity)

Claude Code owns the working tree; Codex (GPT) and Antigravity (Gemini) are
second opinions, called through `scripts/ai/ask.sh` on a throwaway clone —
never in this tree. Use each model the way its vendor describes it:
Claude Opus 5.5 by default, Fable 5.2 for the hardest work, Sonnet 5.5 for
well-scoped subtasks, Haiku 5.5 for narrow high-volume work; Codex astra for
complex review, sol for everyday coding, terra for visual checks, luna only
for easy questions; Gemini 4 Hydrogen by default, Neon for whole-repo reading,
Carbon/Argon only for the final check before a release.

- **Budget.** Claude runs on a Max plan; Codex and Gemini on Plus plans that
  stop quickly. Volume goes to Claude. Codex and Gemini are for checkpoints
  only, at effort `medium` (the `ask.sh` default); `high` only before an
  adoption or release decision; `xhigh` and above only when the owner asks.
- **Before reporting a result**: a Claude Fable subagent audits the code behind it.
- **Before adopting or releasing**: add Codex gpt-6.2-astra (high) and
  Gemini 4 Neon (high; Carbon for the heaviest calls), once each.
- **Before merging**: `REV=<branch> BASE=<base> ask.sh codex`, gpt-6.2-sol low
  for a small diff, astra medium for one that changes behaviour or a conclusion.
- **Whole-repo reading**: Gemini 4 Neon in the background, at most weekly.
- What they report is a hypothesis: check it in the code before acting. If one
  hits its plan limit, hand the task to Claude and say so.
