# Field notes: adding new place knowledge without disturbing the guide

Field notes are verified notes on places the PDF guide covers thinly or not at all. The assistant reads them as part
of the guide and cites them as **Field notes · <place>**. No web links or site names appear in the app.

## Pipeline

| Step | Command | Output | Gate |
|---|---|---|---|
| 1. Research | Sonnet agents (brief in the pilot) | `data/research/<batch>/<slug>.json` (local, gitignored, has URLs) | Every fact has a URL and a verbatim quote |
| 2. Verify | `python tools/verify_research.py data/research/<batch>` | `VERIFICATION.md`, `verification.json` | The quote must be on the page and contain the claimed number |
| 3. Fact sheets | `python tools/build_field_notes.py facts` | `knowledge/field_notes/facts/<slug>.json` | Only verified facts; no URLs |
| 4. Passages | `python tools/build_field_notes.py write` | `knowledge/field_notes/<slug>.md` | Drafted by the app's model from facts only; every number, name and month must be in the facts |
| 5. Review | Read the `.md` diff in the PR | — | Human approval; re-check edits with `build_field_notes.py check` |
| 6. Chunks | `python tools/build_field_notes.py chunks` | `data/field_notes/chunks.json` | Same size and overlap as `ingest.py` |
| 7. Index | `python tools/build_field_notes.py embed` | `data/field_notes/chroma` | Same embedding model, prefix and dimensions as the guide |
| 8. Regression | `python tools/retrieval_regression.py snapshot --name after` then `compare` | `evals/field_notes/*.json` | Guide rankings identical; field-notes recall ≥ 90%; no negatives |

Places and areas are curated in `knowledge/field_notes/registry.json`. Aliases decide when a question names a place,
so they stay specific. Areas form a tree: Hunza has Central Hunza and Gojal under it.

## Why passages are model-written, then checked

Two options were weighed: a fixed template, or the app's model writing prose from the facts.

- **Retrieval favours prose.** Template text repeats the same labels in every chunk. Chunks then look alike to the
  embedding model and match questions less sharply. Prose that names the place, its area and its route reads like
  the guide, which is what questions are matched against.
- **The model's risk is contained.**
  - Writing happens once, offline, and only from verified facts.
  - The grounding check rejects any number, name or month that is not in the facts. In the pilot it caught an
    invented year ("as of 2019" for a 2018 source), which came from an example in the prompt; the prompt is fixed.
  - A person reads every passage in the PR before it ships.
- **The template's strength is not unique to it.** A template guarantees no invented numbers or names, and the
  check gives the same guarantee for those.

## How the new knowledge is kept from crowding the guide

1. **Separate store.** Field notes live in their own Chroma store. The guide index, its rankings and the
   recommendation catalogue are untouched.
2. **Appended, never mixed.**
   - **Chat:** the guide's 5 passages stay exactly as before, and at most 2 field notes follow them.
   - **Planner:** the guide's 12 passages stay as before, and at most 3 field notes take their own slots after them.
3. **Gated.** A field note is added only when:
   - the question names its place, or a close spelling of the full name;
   - the question names an area above it in the tree, and the note is close in meaning (cosine distance ≤ 0.29);
   - or, with no names at all, the note is a very close match (≤ 0.24).
4. **No extra API calls.** The query vector comes from the cache the guide retriever has just filled.
5. **Fail-safe.** Any error returns the guide passages unchanged. `FIELD_NOTES=off` turns the layer off.
6. **PDF wins.** The prompts tell the model to follow the PDF passage when a field note disagrees, and to say so.

Thresholds were set on the dev split of `evals/field_notes/questions.json`; the held-out split was checked after.

## Pilot results (11 places)

| Check | Before | After |
|---|---|---|
| Guide eval (75 questions): Hit@1, Hit@5, MRR, complete evidence | 0.95, 1.00, 0.97, 1.00 | identical; every ranking identical |
| Guide questions that also get a field note | — | 3, each naming that place or its trek (e.g. Rush Lake → Rush Peak) |
| Field-notes questions finding the right place, dev + held-out (chat and planner) | — | 23/23 |
| Negative questions given a field note | — | 0/11 |

Two close-spelling bugs were found and fixed during the run: "Rainbow Lake" matched Rainbow Bridge, and "depth"
matched "Death Track". Distinctive-name matching was replaced with whole-alias matching.

Limits:
- The held-out question that described Rush Peak without naming it passed at 0.288, just under the 0.29 limit.
  Re-check the thresholds after the full research run, when there are more chunks.
- Area chunks are built only where two or more places share an area.

## v1.6.1 changes

- **Corrections.** A registry place with `"correction"` (an owner-confirmed fix to the PDF) gets chunks that start with
  "Field notes (correction): ... Correction to the guide: ...". The chat and planner prompts let such notes replace
  the PDF on that point; ordinary field notes still defer to the PDF. First case: Chukail Banda (Mankial Valley).
- **Planner scope.** The planner's searches always name the trip's destination, so every note under that area qualifies
  for its 3 slots (`PLANNER_AREA_MAX_DISTANCE`), ranked by closeness. Chat keeps `AREA_MAX_DISTANCE = 0.29`.
- **Regression (after_v161).** Guide rankings identical on all 75 questions; chat adds notes to the same 3 guide
  questions as v1.6.0; field-notes recall 25/25 in chat and planner (with 2 Chukail Banda questions); 0 of 11 chat
  negatives get a note (4 get planner notes, by design, because they name an area).
