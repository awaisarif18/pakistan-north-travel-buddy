"""What the old Streamlit address shows now. Streamlit's frame does not let an app send visitors on by itself, so they click once, and
it opens beside the old tab: the frame only allows new tabs."""

import streamlit as st

NEW = "https://north.awaisarif.tech"
PAGE = f"""
<style>
  [data-testid="stHeader"], [data-testid="stToolbar"], footer {{ display: none; }}
  [data-testid="stMainBlockContainer"] {{ max-width: none; padding: 0; }}
  .moved {{ position: fixed; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 1.1rem;
    padding: 8vw; color: #fff; font-family: system-ui, sans-serif;
    background: linear-gradient(100deg, rgb(12 26 51 / .82), rgb(12 26 51 / .3) 60%, transparent), #14284a url("{NEW}/views/hero.webp") 60% 100% / cover; }}
  .moved h1 {{ margin: 0; padding: 0; max-width: 13ch; color: #fff; font-size: clamp(2.4rem, 7vw, 5rem); font-weight: 850; line-height: 1; letter-spacing: -.03em; }}
  .moved p {{ margin: 0; max-width: 32em; color: #fff; font-size: clamp(1.05rem, 2vw, 1.3rem); line-height: 1.5; }}
  .moved a.go {{ margin-top: .6rem; padding: 1rem 1.8rem; border-radius: .9rem; background: #f39a64; color: #0c1a33; font-size: 1.25rem; font-weight: 750; text-decoration: none; }}
  .moved a.go:hover {{ background: #ffb184; }}
  .moved a.go:focus-visible {{ outline: 3px solid #fff; outline-offset: 3px; }}
</style>
<div class="moved">
  <h1>North Tours has a new home</h1>
  <p>Ask about Pakistan’s north, plan trips day by day and explore 193 places, now with real photos, 3D maps and your own account.</p>
  <a class="go" href="{NEW}" target="_blank" rel="noopener">Go to north.awaisarif.tech</a>
</div>
"""


def show():
    st.set_page_config(page_title="North Tours has moved", page_icon="🏔️", layout="wide")
    st.html(PAGE)
