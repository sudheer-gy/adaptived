# AdaptivED — An AI-Based Adaptive User Interface

AdaptivED is a self-contained, single-page learning dashboard that adapts to
the user **at runtime** based on how they interact with it. It was built for
the MSAI-631-M92 Adaptive UI using AI/HCI Project (University of the
Cumberlands).

No build step, no server, no external calls — open `index.html` in any modern
browser and start clicking.

## What adapts, and how

| # | Adaptation | Technique | Where |
|---|------------|-----------|-------|
| 1 | **Card order** — frequently used tools rise to the top | Usage-frequency score with recency weighting (recommender-style) | `app.js` → `usageScore`, `rankedTools` |
| 2 | **Predicted goal** — the interface guesses what you're trying to do | **Multinomial Naive Bayes** classifier with Laplace smoothing + online learning | `classifier.js` |
| 3 | **Expertise density** — layout shifts novice → intermediate → expert | Behavioral heuristic (action count, click speed, advanced-tool use) | `app.js` → `inferExpertise` |
| 4 | **Context theme** — day/night surface | Time-of-day inference | `app.js` → `inferContext` |

As you use the app, the predicted goal emphasizes the relevant tools
("Suggested"), and once your behavior signals fluency, the whole grid becomes
denser and hides beginner hints (recognition over recall).

Adaptation state persists to `localStorage`, so the interface remembers what it
learned across reloads. Use **Reset learning** to clear it.

## Files

```
index.html      Structure + inline documentation
styles.css      Design system; adaptive density via [data-mode], theme via [data-theme]
classifier.js   Naive Bayes intent classifier (the AI component)
app.js          Adaptation engine: observes interactions, re-renders the UI
test.js         jsdom integration tests for all four adaptations
```

## Running the tests

```bash
npm install jsdom
node test.js
```

Expected: `4 passed, 0 failed`.

## Accessibility

Keyboard operable (cards are focusable and Enter/Space activate them), visible
focus outlines, a skip link, `aria-live` status regions, and
`prefers-reduced-motion` support.

## Disclosure of AI tools

Portions of the JavaScript (the classifier scaffold and parts of the
adaptation engine) were drafted with the assistance of an AI coding assistant
(Anthropic's Claude) and then reviewed, corrected, and tested by the author.
See the project report, "Disclosure of AI Tools," for details.

## Author

Sudheer Godugu — MSAI-631-M92, University of the Cumberlands, Summer 2026.
