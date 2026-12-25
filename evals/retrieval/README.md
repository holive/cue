# Project notes · Step 6

## Decision

Keep the local bilingual matcher on this branch. It found both target facts in isolation and among distractors, retained the literal controls and reduced irrelevant excerpts without another inference call or model installation. General still sends no excerpts. The search index lives in one session and is replaced when a source changes. Both stages receive original text in the existing data field. Only the automatic Conversation writer with matches gets extra guidance about authority, relevance and uncertainty.

At Step 5 (`0db3ef6`), both paraphrases returned nothing with just the target line. Each control scored 3. With distractors the old search preferred lunch and an internet signal, or DNS and air freight. The new search finds only the target for each paraphrase. The order note establishes a missing database constraint. It cannot establish processor behavior or a completed charge.

## Offline comparison

Four synthetic projects each contain eight one-line facts and three fixed pins. [Development](projects.json) has 30 questions, including 12 unsupported. [Transfer](transfer.json) has 16 further questions on the same projects, including four unsupported. These include cross-language questions and paraphrases written by the implementer after the initial matcher, before scoring the final version. Treat both as small diagnostics. Neither is a blind product benchmark. No conversation holdout was used.

Count gold **lines** recovered, including both lines in a conflict. Extras count every non-gold excerpt. Empty errors count unsupported questions receiving any excerpt. Pairs give monitor / writer values at limits 2 and 3. Tokens estimate just the serialized excerpts property across the split using o200k_base. They exclude instructions, schema and framing.

| Development | Found of 20 | Extras | Empty errors of 12 | Tokens |
|---|---:|---:|---:|---:|
| Step 5 overlap | 18 / 18 | 22 / 27 | 6 / 6 | 523 / 568 |
| Lexical | 18 / 18 | 3 / 4 | 0 / 0 | 306 / 315 |
| Pinned | 10 / 12 | 50 / 78 | 12 / 12 | 805 / 1,114 |
| MiniLM + lexical | 18 / 18 | 5 / 6 | 1 / 1 | 330 / 339 |
| Bilingual | 20 / 20 | 1 / 2 | 0 / 0 | 307 / 316 |

| Transfer | Found of 14 | Extras | Empty errors of 4 | Tokens |
|---|---:|---:|---:|---:|
| Step 5 overlap | 6 / 6 | 6 / 8 | 2 / 2 | 158 / 173 |
| Lexical | 4 / 4 | 0 / 0 | 0 / 0 | 60 / 60 |
| Pinned | 8 / 12 | 24 / 36 | 4 / 4 | 432 / 596 |
| MiniLM + lexical | 10 / 10 | 3 / 3 | 0 / 0 | 170 / 170 |
| Bilingual | 9 / 9 | 1 / 1 | 1 / 1 | 151 / 151 |

Lexical folds accents, retains codes and uses a support threshold. Pinned always sends the same first two or three hand-picked facts per project, including both target facts in their respective projects. MiniLM uses CPU cosine similarity with a 0.45 admission floor for semantic-only hits and adds 0.5 divided by lexical rank for lexical hits. Codes and dates use lexical matching. This is one configuration. It led the transfer comparison among methods that can abstain, yet neither target made its first three results.

Bilingual adds a small concept vocabulary and a shared-domain bonus after requiring evidence. Exact matches break ties at equal support and domain. Weaker out-of-domain tails are suppressed. That last adjustment removed one extra on deposit, retry and a Portuguese transfer question, costing no gold lines in these fixtures. It can still hide a relevant second domain. Narrow vocabulary missed wiring, both freight revisions and two backup questions. In particular, “When do backup copies expire?” regressed from a correct match on “expire” to none. An accessibility audit question retrieved a related but unhelpful compatibility note. Invoice and Pine remain secondary distractors on development. Dates, identifiers, acronyms and cross-language matches remain heuristic. Negation is retained in evidence, not interpreted by the ranker. Explicitly mark the effective version on the same line. Revisit on fresh independent projects before expanding the vocabulary or adopting a local model.

## Cost

Linux, Node 24.24.0. The JS run measured 4,554 lookups per method after one warm-up pass. Setup and incremental heap are averages over 800 retained tiny search functions, excluding fixture strings. Small deltas are noisy. Pinning needs ongoing human curation.

| Method | Setup per eight notes | Incremental heap | Query median / p95 |
|---|---:|---:|---:|
| Overlap | <0.001 ms | ~0.1 kB | 5.8 / 17.8 µs |
| Lexical | 0.059 ms | 4.8 kB | 3.8 / 29.1 µs |
| Pinned | <0.001 ms | ~0.1 kB | 0.06 / 0.10 µs |
| MiniLM merge with cached cosines | 0.038 ms | 4.5 kB | 6.6 / 19.9 µs |
| Bilingual | 0.044 ms | 5.0 kB | 4.1 / 8.6 µs |

The MiniLM row excludes the required encoder. In a separate one-thread Python run, loading imports and the model took 3.33 s. Encoding eight lines took 37–45 ms. Query encoding and cosine search across 46 questions took 4.31 / 6.20 ms median / p95. Peak process RSS was 471 MiB, including runtime. Model and tokenizer files total about 130 MiB. Nothing in Cue requires these packages.

A separate 993,963-byte synthetic folder stress test with 13,800 repeated filler lines and eight facts took 112 ms and ~8 MB additional heap to index synchronously. Across 64 queries, median / p95 fell from 14.75 / 26.71 ms to 1.78 / 3.59 ms. Selection can briefly block on large folders. This repetitive sample is not a worst-case bound.

## Answer checks

Live subscription calls used Sol Medium with a fixed automatic Conversation first-line context, decision checks off, one synthetic text segment, no audio, monitoring, browser or detail. The 22 calls used 37,556 reported tokens. All passed validation. Read [initial](initial.jsonl), [follow-up](followup.jsonl) and [confirmation](confirm.jsonl) in order. Each line records the exact excerpt positions in projects.json. The two cases ending in `-alone` used only line 1.

- The first six pairs used the original writer prompt in both arms. The deposit went from a question about payment confirmation to the approval trigger. DNS still distracted the retry answer. Both versions assumed B governed the Cedar launch.
- The next run added the note-only guidance and adjusted ranking. It repeated four changed answers and added two pairs with isolated notes. The Cedar answer now identifies the disagreement and asks which revision applies. The scope answer preserves the exclusion. Unsupported order and phone-plan questions got no invented project answer, though the order clarification was vague. DNS still distracted the writer.
- After pruning weak cross-domain matches, the two confirmed answers cite approval and order uniqueness. The retry answer explicitly conditions the risk on both application and processor behavior. It says the note does not establish what the processor does.

Taking the last result per case and arm gives eight paired inputs, including the repeated single-line contexts. The two unsupported after rows had unchanged empty contexts. The original / final arms used 13,261 / 13,804 tokens. Median writer time was 3.45 / 3.65 s and nearest-rank p95 was 3.71 / 4.98 s. The new guidance adds an estimated 34 tokens per note-backed primary request. These iterative calls cannot separate prompt, retrieval or sampling effects. They do not measure user-visible latency, meeting quality or general grounding reliability.

## Reproduction

Run from the repository root. The first commands use only synthetic fixtures and cached local encoder scores.

```sh
npm test
node evals/retrieval/compare.mjs
node evals/retrieval/compare.mjs --rows
node --expose-gc evals/retrieval/compare.mjs --time
node --expose-gc evals/retrieval/size.mjs
node evals/retrieval/writer.mjs
```

Optional Python checks use tiktoken 0.14.0, numpy 2.5.5, onnxruntime 1.32.0 and tokenizers 0.22.1. Use the local tokenizer.json and onnx/model_quantized.onnx from Xenova/paraphrase-multilingual-MiniLM-L12-v2 in one directory, with both files at its top level. The script mean-pools the encoder's hidden states. The archived cosine matrix is in semantic.json.

```sh
node evals/retrieval/compare.mjs --tokens | python3 evals/retrieval/tokens.py
python3 evals/retrieval/embed.py /path/to/model
```

The optional `node evals/retrieval/writer.mjs --live` uses the signed-in subscription for up to 16 new calls comparing the original and final configurations. Model text and timing vary. The archive retains earlier failed attempts for inspection.
