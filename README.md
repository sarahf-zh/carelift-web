## CareLift AI
<div align="center">
  <img src="carelift/images/applogo.png" alt="CareLift AI Logo" width="120">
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
**CareLift AI** is a mobile-first web app that helps family caregivers and older adults managing their own care, especially those who can't afford support, find care programs they can afford and build a plan to reach them. It currently supports **5 states: California, Nevada, Iowa, New York and Pennsylvania** (the 20 most populous counties in each; all 17 in Nevada), and is built to expand nationwide. 

A caregiver describes
the situation in plain language, answers **at most three** targeted questions, and gets **up to
three** relevant programs, each with a plain-language reason, the factors still to confirm, and
one verified next step. The plan can be copied or printed for a social worker. No account is
needed and nothing is saved.

The app uses AI in two guarded steps: first to *read* the description into a
strict, validated profile, then, after the family confirms the facts, to *choose, order and explain*
up to three programs from candidates that a **deterministic rule engine** selects from a curated
catalog of official programs. The AI never adds programs, links, phone numbers or eligibility
promises, and if it isn't available the rule engine ranks the plan on its own.

<div align="center">
  <img src="carelift/images/Main_UI1.png" alt="CareLift AI Main UI" width="280">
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
New York and Pennsylvania** (all 17 in Nevada). Each state has its own official programs (37 in total: in-home care, adult day
health, care coordination, Medicaid rides, food assistance, Medicare Savings Programs, and more),
its own Medicaid name, county social services and aging-office phone numbers, and its Medicaid
health plans with member services numbers. Users elsewhere get a clear notice plus the national
Eldercare Locator.

#### 5. Safety & Accessibility
* **Not an emergency service:** explicit danger keywords interrupt the flow with a "call 911" notice.
* **Accessible by design:** native form controls, keyboard focus, `aria-live` updates, 320px / 200% zoom support, and a print stylesheet.

### ⚙️ Technical Challenges & Architecture
<div align="center">
  <img src="carelift/images/TechStack.png" alt="CareLift AI architecture diagram" width="420">
</div>

#### The Challenge: Using AI Without Letting It Make Things Up
Benefits guidance has to be trustworthy. A chatbot that invents a program, a phone number, or an
eligibility promise could do real harm. The AI also has to cope with messy, emotional,
real-world descriptions.

#### The Solution: Narrow AI + Deterministic Rules
1. **Extraction only:** AI returns a strict JSON profile (age group, county, coverage, needs, …) using **structured output** with a JSON schema generated from shared **Zod** schemas. Missing facts stay `unknown`; the story is treated as untrusted data (prompt-injection resistant).
2. **Server-side validation:** a single Next.js route enforces consent, JSON-only input, an 8 KB body limit, origin checks, SSN rejection, and `no-store`. It then re-validates the model output, and anything invalid becomes a friendly fallback.
3. **Explainable rule engine:** matching, screening gates, and ranking run in the browser as pure TypeScript (`Score = 0.5·Needs + 0.3·Support + 0.2·Action`, never shown to users). Text comes from fixed templates and catalog strings only.

#### Tech Stack
* **Frontend:** **Next.js 16 (App Router)**, **React 19**, and **TypeScript**.
* **Styling:** **Tailwind CSS 4** with **Lucide** icons.
* **AI Core:** **An LLM with RAG** connected to specially curated and verified program catalogs.
* **Validation:** **Zod** schemas shared by browser and server.
* **Data:** versioned JSON catalogs (`data/regions.json`, `data/programs.json`, `data/plans.json`, `data/contacts.json`).
* **Testing:** **Vitest** (126 unit tests) and **Playwright** (20 end-to-end journeys).


### 📺 Demo
▶ **[Watch the demo on YouTube](https://youtu.be/9dxRaTzuEAk)**. You can also try it locally with
**"Try a fictional example"**, which needs no API key.