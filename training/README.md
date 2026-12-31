# How the built-in AI was trained

It starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0), a small open model, and learns to give a post a score for each of 33 categories. Strong swearing and “other opinions” are left to the word lists and Chrome's AI.

## What it learned from

| Source | Examples |
|---|---|
| [GoEmotions](https://github.com/google-research/google-research/tree/master/goemotions), Google Research, CC BY 4.0. Mostly ordinary Reddit comments | 36,453 |
| More GoEmotions comments, run together to sound like speech in a video, some garbled like text read off a picture | 11,000 |
| [Dynamically Generated Hate Speech Dataset](https://github.com/bvidgen/Dynamically-Generated-Hate-Speech-Dataset), Vidgen and others, CC BY 4.0 | 30,228 |
| [HateXplain](https://github.com/hate-alert/HateXplain), Mathew and others, MIT | 13,893 |
| Written for Backscroll with a language model's help, then varied with typos, capitals, hashtags and disguised spellings | 87,674 |
| Total | 179,248 |

The written ones come from about 13,500 different lines, each repeated a few times with changes. They and the test posts aren't in this repository, because they're full of slurs and threats.

## How well it does

The limits were chosen on 528 made-up posts. Another 795 posts and 240 comments were kept out of training and marked through the real extension. “First” is the first version of the AI, “last” is the one before this:

| | First | Last | Now |
|---|---|---|---|
| Bad posts flagged for the right reason (396) | 210 (53%) | 316 (80%) | 331 (84%) |
| Harmless posts flagged (399) | 73 (18%) | 68 (17%) | 71 (18%) |
| Harmless posts selected for removal | 25 (6%) | 23 (6%) | 24 (6%) |
| Bad comments flagged for the right reason (120) | | 75 (63%) | 90 (75%) |
| Harmless comments flagged (120) | | 22 (18%) | 26 (22%) |
| Harmless comments selected | | 10 (8%) | 8 (7%) |
| Ordinary Reddit comments flagged (600) | 8 | 17 | 19 |

The word lists alone found the right reason for 59 of the 396 posts and 24 of the 120 comments.

It was also run on 30 real public reposts, watched in full. The last version raised 85 separate flags on them, many of them on harmless speech or garbled captions. This one raises 36. Nobody marked those posts beforehand, so that's a count, not a score.

- **These sets have been used more than once.** The posts were marked several times and the comments for two candidates, so the numbers are a little flattering. One candidate was dropped because it did worse on the real reposts.
- **Real posts may go worse.** The test posts and many of the training examples were written by language models, so they may resemble each other more than real posts do. The Reddit comments were also used to choose the limits.
- **It's weakest** at jokes that only hint at something, prejudice that avoids the usual words, and garbled words read off a busy picture. That's why the AI alone never selects a post over words in a picture or in speech.

## Running it

`data.py` builds the examples, `train.py 2 out.pt` trains for two rounds (about 30 minutes on 4 processor cores), and `train.py 1.2 new.pt out.pt` carries on from there with new examples, as the shipped one did, `export.py out.pt model.onnx` makes the small file, and `exam.py model.onnx` marks it. They expect the base model in `base/onnx`, the datasets in `data`, and the written examples in `seeds.txt`, `more.txt`, `w/*.txt`, `data/test.jsonl`, `../exam2/test2.jsonl` and `../exam3/comments.jsonl`.
