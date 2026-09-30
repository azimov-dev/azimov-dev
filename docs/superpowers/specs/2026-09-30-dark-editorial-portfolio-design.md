# Dark Editorial Portfolio Redesign

## Goal

Redesign Abdulg'affor Azimov's portfolio so it feels authored by a professional designer rather than assembled from common developer-portfolio patterns. The page must serve two audiences equally: hiring managers assessing technical capability and prospective clients assessing trust, taste, and delivery quality.

## Design direction

The site will use a dark editorial language: quiet, typographic, asymmetric, and project-led. It will avoid neon “developer” styling, decorative code windows, fake metrics, glowing cursors, marquees, and grids of identical cards.

### Visual tokens

- Ink: `#0B0D10` — primary background
- Raised ink: `#13161B` — occasional elevated surfaces
- Paper: `#F2F0EA` — primary text
- Fog: `#A6A8AE` — supporting text
- Rule: `#2A2E35` — structural dividers
- Cobalt: `#5C7CFA` — the sole accent, reserved for links, focus, and selected states

Typography will pair **Manrope** for display and interface text with **Source Serif 4** for selected descriptive passages. Headlines will be sentence case and left aligned. Type, spacing, and image scale will provide hierarchy; labels and decorative badges will be minimized.

## Page structure

### Navigation

A slim, fixed navigation uses the `azymv` wordmark, four section links, an EN/UZ language switch, and a direct email action. On mobile it becomes a full-height menu with visible focus states and body-scroll locking.

### Hero

The opening is a two-column editorial composition. The left contains a concise positioning statement: Abdulg'affor builds dependable digital products across frontend, backend, and AI-oriented work. The right uses the existing portrait as the primary visual, cropped naturally with a small availability note.

There are two direct actions: view selected work and contact Abdulg'affor. No counters, code mockups, ticker text, or decorative status animation will appear.

### Selected work

Projects are the visual center of the page.

- **Second Smile** is presented as the lead case study with its screenshot, concise context, contribution, technology, live link, and GitHub link.
- Future public projects use the same case-study structure with links only when supplied.
- Private and CRM work uses screenshots without external links. A plain “Private product” note explains why access is unavailable without making the card appear disabled.
- The three existing `imagetopdf` images will be treated as a small private-product gallery if they depict one coherent project; otherwise they remain unused until their project identity is known.

Desktop project rows alternate image and copy alignment to create rhythm. Mobile rows stack image first, then description and actions.

### Profile and capabilities

The about section uses a compact narrative rather than generic claims. Education appears as a single structured entry for Tashkent University of Information Technology, including Web Development and Artificial Intelligence.

Capabilities are grouped by how work is delivered:

- Interfaces: React, HTML, CSS, Tailwind CSS
- Applications: Node.js, APIs, databases
- Applied computing: Python and artificial intelligence
- Practice: Git, responsive development, deployment, performance

This will be a typographic list with dividers, not a card grid or proficiency bars.

### Contact

The closing section is concise and action-oriented: a short invitation, email link, and a clean list of GitHub, LinkedIn, Telegram, and Instagram. It will not use five identical contact cards.

## Interaction and motion

Motion is limited to one orchestrated entrance on first load, navigation state changes, project-image hover feedback, and the mobile menu transition. All effects will honor `prefers-reduced-motion`. There will be no cursor-following effect, infinite animation, counting animation, or reveal on every section.

## Responsive behavior

The desktop layout uses a twelve-column grid with intentional asymmetry. Tablet layouts simplify to two balanced columns. Mobile uses one column, comfortable 20px gutters, readable type scaling, and minimum 44px interaction targets. Images retain stable aspect ratios to prevent layout shift.

## Accessibility and quality

- Semantic landmarks and heading order
- Descriptive link and image text
- Keyboard-visible focus treatment
- WCAG AA text contrast
- Functional navigation with JavaScript unavailable where possible
- Reduced-motion support
- No fabricated experience, project counts, or results
- External links open safely with `rel="noopener noreferrer"`

## Content constraints

The redesign preserves the confirmed identity, education, skills, portrait, and contact details. It will not invent employment history, clients, testimonials, metrics, or project outcomes. “Second Smile” links to `https://second-smile.uz` and `https://github.com/azimov-dev/second-smile-project`.

## Verification

The finished page will be checked at desktop, tablet, and mobile widths. Navigation, language switching, external links, mobile-menu behavior, keyboard focus, image loading, and reduced-motion behavior will be verified. Browser console errors will be treated as release blockers.
