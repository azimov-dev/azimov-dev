# Dark Editorial Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current template-like developer portfolio with the approved dark editorial, project-led design.

**Architecture:** Keep the existing static-site architecture and rewrite the three production files by responsibility: semantic content in `index.html`, responsive visual system in `styles.css`, and progressive interaction in `script.js`. Existing local images remain the only media dependencies.

**Tech Stack:** HTML5, CSS3, vanilla JavaScript

**Spec:** `docs/superpowers/specs/2026-09-30-dark-editorial-portfolio-design.md`

## Global Constraints

- Use `#0B0D10`, `#13161B`, `#F2F0EA`, `#A6A8AE`, `#2A2E35`, and `#5C7CFA` as the core palette.
- Use Manrope for display/interface text and Source Serif 4 selectively for editorial copy.
- Do not invent employment, clients, testimonials, metrics, or project outcomes.
- Keep Second Smile links exactly `https://second-smile.uz` and `https://github.com/azimov-dev/second-smile-project`.
- Private/CRM projects show screenshots but no external links.
- Respect keyboard navigation and `prefers-reduced-motion`.
- Keep English and Uzbek language switching functional.

## Review Focus

- JavaScript disabled: anchor navigation and all essential contact/project information remain usable.
- Missing project image: image container retains stable dimensions and useful alternative text.
- Narrow mobile viewport: no horizontal overflow, clipped text, or inaccessible menu action.
- Reduced motion: load and menu animations become effectively instant.
- Repeated language switching: every translated string and document language update consistently.

---

### Task 1: Semantic editorial content

**Files:**
- Modify: `index.html`

**Interfaces:**
- Consumes: local images in `images/`
- Produces: stable section IDs, `data-i18n` keys, menu controls, and project/contact links used by CSS and JavaScript

- [ ] **Step 1: Replace the current document structure**

Build semantic header, main, work, profile/capabilities, education, and contact sections using the approved copy and content constraints.

- [ ] **Step 2: Encode public and private project behavior**

Give Second Smile live/GitHub actions and ensure any private showcase has screenshots and a “Private product” note without an anchor.

- [ ] **Step 3: Verify document semantics**

Run: `python3 -m http.server 8080`

Expected: the page loads; heading order is logical; all target IDs and local images resolve.

### Task 2: Dark editorial visual system

**Files:**
- Modify: `styles.css`

**Interfaces:**
- Consumes: semantic classes from Task 1
- Produces: desktop twelve-column composition, tablet layouts, mobile stack, focus styles, and reduced-motion behavior

- [ ] **Step 1: Implement tokens and typography**

Define the approved color, type, spacing, rule, and focus tokens with readable fallbacks.

- [ ] **Step 2: Implement editorial layouts**

Create the asymmetric hero, alternating project rows, typographic capability list, education entry, and minimal contact composition without generic card grids.

- [ ] **Step 3: Implement responsive and accessibility states**

Cover desktop, tablet, 375px mobile, keyboard focus, hover-capable devices, image fallback, and `prefers-reduced-motion`.

- [ ] **Step 4: Visually inspect all breakpoints**

Expected: no horizontal overflow; stable images; at least 44px interactive targets; readable line lengths and contrast.

### Task 3: Progressive interaction

**Files:**
- Modify: `script.js`

**Interfaces:**
- Consumes: `[data-menu-toggle]`, `[data-menu]`, `[data-lang]`, `[data-i18n]`, and navigation section IDs
- Produces: `setLanguage(language)`, mobile-menu state, active navigation state, and one restrained initial entrance

- [ ] **Step 1: Implement menu state**

Toggle `aria-expanded`, close on navigation/Escape, and lock body scrolling while open.

- [ ] **Step 2: Implement bilingual content**

Provide complete `en` and `uz` dictionaries for every `data-i18n` key; update `document.documentElement.lang` and persist the selection.

- [ ] **Step 3: Implement restrained navigation feedback**

Use IntersectionObserver for the active section and add only the approved first-load entrance when reduced motion is not requested.

- [ ] **Step 4: Check browser console**

Expected: zero errors during load, menu use, language switching, and section navigation.

### Task 4: End-to-end verification

**Files:**
- Verify: `index.html`
- Verify: `styles.css`
- Verify: `script.js`

**Interfaces:**
- Consumes: completed static site
- Produces: verified release candidate

- [ ] **Step 1: Verify desktop and mobile behavior**

Test desktop, tablet, and 375x812 mobile views, including menu opening/closing and orientation-safe layout.

- [ ] **Step 2: Verify links and content**

Confirm email, GitHub, LinkedIn, Telegram, Instagram, Second Smile live, and Second Smile repository targets.

- [ ] **Step 3: Verify accessibility preferences**

Keyboard-test all controls and emulate reduced motion.

- [ ] **Step 4: Review the complete diff**

Run: `git diff --check && git diff --stat`

Expected: no whitespace errors and changes limited to the redesign files plus approved documentation.

- [ ] **Step 5: Commit implementation**

```bash
git add index.html styles.css script.js docs/superpowers/plans/2026-09-30-dark-editorial-portfolio.md
git commit -m "feat: redesign portfolio with dark editorial direction"
```
