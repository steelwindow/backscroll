# How the built-in AI was trained

It starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0), a small open model, and learns to give a post a score for each of 33 categories. Strong swearing and “other opinions” are left to the word lists and Chrome's AI.

## What it learned from

| Source | Examples |
|---|---|
| [GoEmotions](https://github.com/google-research/google-research/tree/master/goemotions), Google Research, CC BY 4.0. Mostly ordinary Reddit comments | 36,453 |
| [Dynamically Generated Hate Speech Dataset](https://github.com/bvidgen/Dynamically-Generated-Hate-Speech-Dataset), Vidgen and others, CC BY 4.0 | 30,228 |
| [HateXplain](https://github.com/hate-alert/HateXplain), Mathew and others, MIT | 13,893 |
| Written for Backscroll with a language model's help, then varied with typos, capitals and hashtags | 76,390 |
| Total | 156,964 |

The written ones come from about 12,000 different lines, each repeated a few times with changes. They and the test posts aren't in this repository, because they're full of slurs and threats.

## How well it does

The limits were chosen on 528 made-up posts. Another 795 were kept for the end, written without seeing the training examples, and marked through the real extension. The version before this one was marked on the same posts:

| | Before | Now |
|---|---|---|
| Bad posts flagged (396) | 238 | 336 |
| Flagged for the right reason | 210 (53%) | 316 (80%) |
| Bad posts selected for removal | 177 | 274 |
| Harmless posts flagged (399) | 73 (18%) | 68 (17%) |
| Harmless posts selected for removal | 25 (6%) | 23 (6%) |
| Ordinary Reddit comments flagged (600) | 8 | 17 |

The word lists alone found the right reason for 59 of the 396.

- **The last test wasn't completely one-time.** It first showed 36 harmless posts selected. The certainty needed to select a post was then raised from 85% to 95%, using the other 528 posts, and it was marked again. What gets flagged didn't change.
- **Real posts may go worse.** The test posts and many of the training examples were written by language models, so they may resemble each other more than real posts do. The Reddit comments were also used to choose the limits.
- **It's weakest** at jokes that only hint at something, prejudice that avoids the usual words, and garbled words read off a busy picture. That's why the AI alone never selects a post over words in a picture.

## Running it

`data.py` builds the examples, `train.py 2 out.pt` trains for two rounds (about 30 minutes on 4 processor cores; the shipped one had 2.5), `export.py out.pt model.onnx` makes the small file, and `exam.py model.onnx` marks it. They expect the base model in `base/onnx`, the datasets in `data`, and the written examples in `seeds.txt`, `more.txt`, `w/*.txt`, `data/test.jsonl` and `../exam2/test2.jsonl`.
