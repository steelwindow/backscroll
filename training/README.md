# How the built-in AI was trained

It starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0), a small open model, and learns to give a post a score for each of 33 categories. Strong swearing and “other opinions” are left to the word lists and Chrome's AI.

## What it learned from

| Source | Examples |
|---|---|
| [GoEmotions](https://github.com/google-research/google-research/tree/master/goemotions), Google Research, CC BY 4.0. Mostly ordinary Reddit comments | 44,453 |
| [Dynamically Generated Hate Speech Dataset](https://github.com/bvidgen/Dynamically-Generated-Hate-Speech-Dataset), Vidgen and others, CC BY 4.0 | 30,228 |
| [HateXplain](https://github.com/hate-alert/HateXplain), Mathew and others, MIT | 13,893 |
| Written for Backscroll with a language model's help, then varied with typos, capitals and hashtags | 19,850 |
| Total | 108,424 |

The written ones come from about 1,000 different lines, so the last row repeats itself a lot. They and the test posts aren't in this repository, because they're full of slurs and threats.

## How well it does

528 made-up posts, half of them bad, were written without seeing the training examples. One half was used for tuning. The other 264 were used once, at the end, through the real extension:

| | Bad posts (133) | Harmless posts (131) |
|---|---|---|
| Flagged | 104, of which 93 for the right reason | 15 |
| Selected for removal | 79, of which 76 for the right reason | 4 |

Many of the harmless ones were written to be tricky, so ordinary posts should trip it less: it flagged 6 of 600 ordinary Reddit comments. After that test, a few word patterns were added for threats it had missed, and the AI was stopped from overruling the word lists.

It's weakest at jokes that only hint at something, Patois, and prejudice that avoids the usual words. There were only about 4 test posts for each category, too few to say how good each one is.

## Running it

`data.py` builds the examples, `train.py 2 out.pt` trains for two rounds (about 20 minutes on 4 processor cores), `export.py out.pt model.onnx` makes the small file, and `exam.py model.onnx` marks it. They expect the base model in `base/onnx`, the datasets in `data`, and the written examples in `seeds.txt`, `more.txt` and `data/test.jsonl`.
