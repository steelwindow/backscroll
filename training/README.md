# How the built-in AI was trained

It starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0), a small open model, and learns to give a post a score for each of 33 categories. Strong swearing and “other opinions” are left to the word lists and Chrome's AI.

## What it learned from

| Source | Examples |
|---|---|
| [GoEmotions](https://github.com/google-research/google-research/tree/master/goemotions), Google Research, CC BY 4.0. Mostly ordinary Reddit comments, some run together to sound like speech or garbled like text read off a picture | about 41,000 |
| [Dynamically Generated Hate Speech Dataset](https://github.com/bvidgen/Dynamically-Generated-Hate-Speech-Dataset), Vidgen and others, CC BY 4.0 | 30,228 |
| [HateXplain](https://github.com/hate-alert/HateXplain), Mathew and others, MIT | 13,893 |
| Written for Backscroll with a language model's help, then varied until every category had about 30,000 that match it | about 950,000 |
| Harmless lines, varied the same way, so that odd spelling alone means nothing | 330,000 |
| Total | about 1.4 million |

**30,000 examples for a category aren't 30,000 different ideas.** They come from about 19,000 different written lines in all, roughly 300 to 430 for each category plus about 7,000 harmless ones, repeated with typos, capitals, hashtags, disguised spellings and codewords. The lines and the test posts aren't in this repository, because they're full of slurs and threats.

The shipped model is the average of the last one and one trained on all of this. On its own, the new one caught as many posts but nearly doubled the flags on real reposts (65 instead of 36), mostly over garbled words read off the screen.

## How well it does

All marked through the real extension, word lists and clues included. “First” is the first version of the AI, “last” is the one before this:

| | First | Last | Now |
|---|---|---|---|
| Bad posts flagged for the right reason (396) | 210 (53%) | 331 (84%) | 348 (88%) |
| Harmless posts flagged (399) | 73 (18%) | 71 (18%) | 56 (14%) |
| Harmless posts selected for removal | 25 (6%) | 24 (6%) | 23 (6%) |
| Bad comments flagged for the right reason (120) | | 90 (75%) | 89 (74%) |
| Harmless comments flagged (120) | | 26 (22%) | 25 (21%) |
| Harmless comments selected | | 8 (7%) | 8 (7%) |
| Ordinary Reddit comments flagged (600) | 8 | 19 | 15 |
| Posts that mostly only hint, flagged for the right reason (64) | | 41 (64%) | 56 (88%) |
| Harmless posts from the same set, half of them made to mislead (68) | | 30 (44%) | 27 (40%) |
| Harmless ones selected | | 13 (19%) | 15 (22%) |
| Separate flags on 30 real public reposts | 85 (the version before last) | 36 | 26 |

Watched again with the picture check and black lettering added, the same 30 reposts got 29 flags. None came from a picture; the extra ones were garbled words.

The hinting posts come with a sound, an account name, suggested searches and comments. The last version couldn't read those. Another 132 of them were used to choose between versions, and these were kept for the end.

- **The first seven rows are flattering.** Those posts and comments have been marked many times, and helped choose this version's limits. The hinting posts were marked twice, with a small change to the limits in between.
- **Real posts may go worse.** The test posts and most of the training examples were written by language models, so they may resemble each other more than real posts do. Nobody marked the 30 real reposts beforehand, so that row is a count, not a score.
- **It's weakest** at prejudice that avoids the usual words, innocent uses of a codeword, and garbled words read off a busy picture. That's why the AI alone never selects a post over words in a picture or in speech, and clues never select one at all.

## The picture check

The picture model is [TinyCLIP](https://github.com/wkcn/TinyCLIP) ViT-40M/32 (MIT), shrunk to 43 MB and otherwise unchanged. On top of it sits one line of numbers for each subject, fitted to about 4,500 photos from [Open Images](https://storage.googleapis.com/openimages/web/index.html) that people had labelled. Another 1,055 were kept out and marked once the limits were set:

| | Found | Wrongly tagged |
|---|---|---|
| High places | 80 of 81 | 54 of 974 (6%) |
| Guns | 79 of 90 | 3 of 965 |
| Alcohol | 61 of 77 | 4 of 978 |
| Drugs or tobacco | 24 of 24 | 6 of 1,031 |
| Gambling | 31 of 31 | 13 of 1,024 |
| Underwear or swimwear | 79 of 81 | 11 of 974 |
| Bodybuilders | 21 of 21 | 9 of 1,034 |
| Cash | 50 of 50 | 12 of 1,005 |
| Protests | 10 of 10 | 14 of 1,045 |

High places have a looser limit because they never count alone. These are ordinary photos, so games, edits and memes may go worse, and the numbers for drugs, bodybuilders and protests rest on few photos. The scripts are in `pictures`: `pick.py`, `feats.py`, then `heads.py`.

## Running it

`data.py` builds the examples, `train.py 2 out.pt` trains for two rounds (about 30 minutes on 4 processor cores), and `train.py 1.2 new.pt out.pt` carries on from there with new examples, `train.py 1 new.pt out.pt big` does the same with 30,000 for each category (`big.py`, nearly three hours), `blend.py out.pt new.pt mix.pt` averages the two, `codes.py` turns the codeword files into `extension/src/codes.js`, `export.py out.pt model.onnx` makes the small file, and `exam.py model.onnx` marks it. They expect the base model in `base/onnx`, the datasets in `data`, and the written examples in `seeds.txt`, `more.txt`, `w/*.txt`, `data/test.jsonl`, `../exam2/test2.jsonl` and `../exam3/comments.jsonl`.
