"""Which results count as "answered" or "planned" in the public totals. No Streamlit here, so the API can use it too."""


def usable_chat(state):
    answer, payload = state.get("answer", {}), state.get("payload", {})
    if answer.get("technical_failure"):
        return False
    if not isinstance(answer.get("text"), str) or not answer["text"].strip():
        return False
    if answer.get("answerable") is True:
        return bool(answer.get("cited_ids") or answer.get("live_cited"))  # A live-weather answer counts too.
    # Do not count validation failures that the citation layer turned into refusals.
    return (answer.get("answerable") is False and payload.get("answerable") is False
            and payload.get("paragraphs") == [])


def usable_plan(plan):
    content = [plan.get("overview"), plan.get("transport_alternatives"),
               *plan.get("guidance", {}).values(),
               *[item.get("text") for item in plan.get("days", [])],
               *[item.get("text") for item in plan.get("destination_options", [])]]
    return (plan.get("status") in {"complete", "partial"} and bool(plan.get("cited_ids"))
            and any(isinstance(text, str) and text.strip() for text in content))
