# Eval Gym

A training app that teaches product managers what AI evals are, and coaches them as they write and run evals across many kinds of AI products.

## Foundations (8 lessons)
| # | Lesson | You practice |
|---|--------|--------------|
| 1 | Why evals? | Telling evals apart from vibe checks; the eval loop |
| 2 | The three kinds of graders | Choosing between code checks, LLM judges, and human review |
| 3 | Error analysis | Labeling 11 real-looking support-bot replies and tallying the failures |
| 4 | Writing criteria | Rewriting vague criteria; writing your own with live feedback |
| 5 | Building your test set | A coverage challenge; synthetic data; held-out sets |
| 6 | LLM-as-judge | Checking a judge with a confusion matrix (TPR/TNR); writing a judge prompt |
| 7 | Metrics & small-sample math | An error-bar lab; precision and recall; comparing versions |
| 8 | Evals across the lifecycle | CI gates, online monitoring, guardrails, A/B tests, model upgrades |

## Use-case workshops (9)
Customer support bot · RAG knowledge assistant · Meeting summarizer · Extraction & classification · Text-to-SQL · AI agent with tools · Marketing copy · Safety & red-teaming · Lending adverse-action explanations (regulated).

Each workshop: label real-looking outputs, assign a grader to each criterion, write a criterion or judge prompt with feedback, and make a ship / don't-ship call.

## Tools
- **Eval Studio**: draft an eval plan for your own feature (failure modes, criteria, dataset, judge checks, lifecycle). The coach gives tips as you type. Export a Markdown spec, judge prompts, and a runnable Python harness (`eval_harness.py`) that can serve as a CI gate. Start from a blank plan or from any workshop.
- **Daily Drill**: 5 quick questions a day, with a streak.
- **Cheat sheet** (printable) and a **Glossary** (43 terms).
- **AI coach (optional)**: add an Anthropic API key in Settings for detailed written feedback on your criteria and judge prompts. The key is stored only on your device. Everything else works offline, with no key.

## Install on iPhone or iPad
1. Open `https://bogar45.github.io/winter-training-camp/evals/` in **Safari**.
2. Tap **Share → Add to Home Screen**.

Progress is saved on the device (Settings → Export backup to keep a copy). It works offline after the first load.
