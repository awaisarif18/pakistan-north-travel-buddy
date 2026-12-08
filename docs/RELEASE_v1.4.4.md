# v1.4.4 - Planner output limit and regrouped planner prompt

Live A/B on the production configuration: DeepSeek V4.1 Flash Fast via Coral Bricks, with the Gemini
fallback and recommendations on. There was a 5 s pause between real API calls. Every plan was also read by hand
against the guide.

## 1. Planner output cap: 2,400 → 5,000 tokens

| Cap | Planner attempts | Cut off (`LengthFinishReasonError`) |
|---|---|---|
| 2,400 | 31 | 8 (26%) |
| 5,000 | 24 | 0 |

Each cut-off reached users as "the plan could not be completed". Every cut-off was a long, near-complete plan;
DeepSeek writes more than Gemini did. The cap is configurable with `PLANNER_MAX_OUTPUT_TOKENS`.

## 2. Planner prompt regrouped

The rules are the same, regrouped into sections: STATUS, SCHEDULE, TRANSPORT, DESTINATION OPTIONS, EVIDENCE and
OUTPUT. On top of that:

- the status rules sit together;
- the duplicated "don't invent" and limitations rules are merged;
- the Rakaposhi rule is kept;
- the "complete" definition says a trek counts only with all its documented days, otherwise it's left out;
- a new rule keeps the guide's qualifiers ("likely", "about", "usually"…).

| Case | Previous prompt | New prompt |
|---|---|---|
| Kathmandu (not in the guide) | "partial" plan padded with Pakistan facts, **4 of 4 runs** | "not supported", **5 of 5** (incl. the regrouped draft) |
| Islamabad → Skardu by car, 6 days | all days withheld, **4 of 4 runs** | complete 6-day plan |
| Taobat fuel wording | "Fuel **is available** at Muzaffarabad, Athmuqam and Kel" in 2 of 4 runs | "basic bazaars and **likely** fuel" (the guide's wording) |
| Gilgit → Hunza, 5 days: Rakaposhi trek | never compressed (4 runs) | never compressed (3 of 3); the trek is offered as an unscheduled option when it doesn't fit |
| Gilgit → Rakaposhi Base Camp, 5 days | 2 days up, 1 down | 2 days up, 1 down |
| Islamabad → Swat by motorbike | days withheld (model routes via the motorway; code check) | same |

The first regrouped draft compressed the Rakaposhi trek on the Hunza trip in 2 of 3 runs. The trek clause
in the "complete" definition fixed that, so the draft was not shipped.

Taobat (7 days by motorbike) now gets a full suggested schedule along the documented Neelum road, where it
previously withheld every day. The limitations state that riding times past Muzaffarabad are not in the guide.

## Not adopted
A qualifier rule for the chat prompts made no measurable difference on 12 chat cases. DeepSeek already kept
"likely", "often", "usually" and "generally" in chat answers, so it was left out.

## Limits of this evidence
Runs are few: 1–4 per case and variant. One chat call fell back to Gemini and was excluded from the comparison.
