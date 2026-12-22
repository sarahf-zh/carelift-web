## CareLift AI
<div align="center">
  <img src="images/applogo.png" alt="CareLift AI Logo" width="120">
  <br>
  <h3><b>Unlock care. Lighten the burden.</b></h3>
  <p><b>Turn a family caregiver's everyday words into a clear, prioritized plan for affordable care.</b></p>
  <p>
    <a href="#-demo">Watch Demo</a> •
    <a href="#tech-stack">Tech Stack</a> •
    <a href="#-key-features">Features</a>
  </p>
</div>

---

### 📖 Overview
**CareLift AI** is a mobile-first web app that helps unpaid family caregivers (and older adults
navigating their own care) find affordable care programs in **5 states: California, Nevada, Iowa,
New York and Pennsylvania** (the 20 most populous counties in each; all 17 in Nevada). A caregiver describes
the situation in plain language, answers **at most three** targeted questions, and gets **up to
three** relevant programs, each with a plain-language reason, the factors still to confirm, and
one verified next step. The plan can be copied or printed for a social worker. No account is
needed and nothing is saved.

The app uses **Google's Gemini API** in two guarded steps: first to *read* the description into a
strict, validated profile, then, after the family confirms the facts, to *choose, order and explain*
up to three programs from candidates that a **deterministic rule engine** selects from a curated
catalog of official programs. The AI never adds programs, links, phone numbers or eligibility
promises, and if it isn't available the rule engine ranks the plan on its own.

<div align="center">
  <img src="images/Main_UI1.png" alt="CareLift AI Main UI" width="280">
</div>

### 💡 The Inspiration & The Problem
Families caring for an aging parent often don't know which public programs exist, which ones
might fit, or who to call first, especially when they can't afford to pay for care. The
information is spread across state, county, and health-plan websites, and much of it is written
in program jargon.

CareLift focuses on four gaps:
* **The Discovery Gap:** caregivers don't know programs like IHSS, CBAS, or Medicare Savings Programs exist.
* **The Jargon Gap:** eligibility pages are hard to read; CareLift explains each match in plain language.
* **The First-Step Gap:** each result ends with one concrete, official next action (who to contact and how).
* **The Trust Gap:** results never guarantee eligibility; every link and phone number comes from a reviewed catalog, not the AI.

### ✨ Key Features
Three short screens, designed to reach a useful plan in under two minutes:

#### 1. Tell Us What You Need (Plain-Language Intake)
Describe the situation in your own words, and optionally tap concern chips (Help at home,
Daytime care, Medical rides, Food costs, Care coordination, Health costs).
* **Privacy first:** a clear notice and explicit consent come before any AI call. There's also a
  **"Use quick questions instead"** path that never calls the AI, plus a labeled **fictional example**.

#### 2. Confirm Your Situation (Adaptive Questions)
Review and correct what was understood: needs, age group, county, coverage, and living setting.
* **At most three questions:** chosen deterministically, only for unknown facts that a relevant program depends on. "Not sure" is always an option.

#### 3. Your Personalized Care Plan (Explainable Matches)
Up to three program cards, with the first marked **"Start here"**.
* **Each card shows:** match status (e.g. *Assessment required*), why it may fit, what's still to confirm, one official next step, and the source link with its verification date.
* **Human help:** local referrals (e.g. Area Agency on Aging; Avenidas in Santa Clara County).
* **Share safely:** "Copy care plan" and "Print / save PDF" leave out the original story.

#### 4. Five States, 97 Counties
A state picker and a county list cover the 20 most populous counties in **California, Nevada, Iowa,
New York and Pennsylvania** (all 17 in Nevada). Each state has its own official programs (32 in total: in-home care, adult day
health, care coordination, Medicaid rides, food assistance, Medicare Savings Programs, and more),
its own Medicaid name, county social services and aging-office phone numbers, and its Medicaid
health plans with member services numbers. Users elsewhere get a clear notice plus the national
Eldercare Locator.

#### 5. Safety & Accessibility
* **Not an emergency service:** explicit danger keywords interrupt the flow with a "call 911" notice.
* **Accessible by design:** native form controls, keyboard focus, `aria-live` updates, 320px / 200% zoom support, and a print stylesheet.

### 🗺️ Coverage & Path to Expansion
CareLift covers **5 states and 97 counties**, the 20 most populous counties in each state (all 17
in Nevada), ranked by U.S. Census 2025 population estimates.

| State | Counties | Medicaid program |
| --- | --- | --- |
| California | 20 | Medi-Cal |
| Nevada | 17 (all) | Nevada Medicaid |
| Iowa | 20 | Iowa Medicaid |
| New York | 20 | New York State Medicaid |
| Pennsylvania | 20 | Medical Assistance (Medicaid) |

**How expansion works today:** the matching engine is data-driven. Rules are written per
*program kind* (home care, adult day, rides, food help, …), not per state, so adding a state or
county means adding verified data (programs, county contacts, Medicaid plans), not new code.

**Path to national coverage:**
1. **Every county gets useful help:** a ZIP-to-county lookup plus a national baseline (state Medicaid
   application, food assistance, Medicare cost help, and the local Area Agency on Aging), with
   state and county detail layered on where verified.
2. **A verified data pipeline:** official sources, then human review, then a structured store, plus
   scheduled checks that flag stale links and phone numbers.
3. **AI retrieval at scale:** a retrieval (RAG) index over approved program information. AI proposes
   candidates only from verified records in the person's region, and the matching engine keeps its
   guardrails (hard eligibility gates, phone and link lookup by id, rule fallback).

### ⚙️ Technical Challenges & Architecture
<div align="center">
  <img src="images/TechStack.png" alt="CareLift AI architecture diagram" width="420">
</div>

#### The Challenge: Using AI Without Letting It Make Things Up
Benefits guidance has to be trustworthy. A chatbot that invents a program, a phone number, or an
eligibility promise could do real harm. The AI also has to cope with messy, emotional,
real-world descriptions.

#### The Solution: Two Guarded AI Steps + Deterministic Rules
1. **AI step 1, extraction:** Gemini returns a strict JSON profile (age group, county, coverage, needs, …) using **structured output** with a JSON schema generated from shared **Zod** schemas. Missing facts stay `unknown`; the story is treated as untrusted data (prompt-injection resistant).
2. **Server-side validation:** a single Next.js route enforces consent, JSON-only input, an 8 KB body limit, origin checks, SSN rejection, and `no-store`. It then re-validates the model output, and anything invalid becomes a friendly fallback.
3. **Rule engine (candidates + safety gates):** pure TypeScript picks candidate programs for the person's state and county from the reviewed catalog, by need overlap, and removes programs a known "no" rules out (e.g. no Medicaid, lives in a facility).
4. **AI step 2, planning:** a second route (`POST /api/plan`) recomputes the candidates on the server and asks Gemini to choose up to three, order them, set each status and write a personal "why" and first-call tip. The server rejects any program outside the candidates, URLs, phone numbers, dollar amounts and eligibility promises, and won't call a program a "potential match" while a required fact is unknown. Links and phone numbers always come from the data files. If the call fails (or in quick-questions and demo mode), the rule engine's own ranking is used.

#### Tech Stack
* **Frontend:** **Next.js 16 (App Router)**, **React 19**, and **TypeScript**.
* **Styling:** **Tailwind CSS 4** with **Lucide** icons.
* **AI Core:** **Google Gemini API** via `@google/genai` (structured JSON output, `v1beta`).
* **Validation:** **Zod** schemas shared by browser and server.
* **Data:** versioned JSON catalogs (`data/regions.json`, `data/programs.json`, `data/plans.json`, `data/contacts.json`).
* **Testing:** **Vitest** (130 unit tests) and **Playwright** (20 end-to-end journeys).

### 📺 Demo
A video walkthrough link will go here. Meanwhile, try it locally with **"Try a fictional
example"**, which needs no API key.
