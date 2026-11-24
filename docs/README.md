# Campus Crush documentation

This is the map of every document in the repository. Campus Crush is a social and dating app for one college in India: a FastAPI backend, a React app shipped on Android through Capacitor, and a deployment on one Oracle Cloud server.

Documents are grouped by what you need them for, and the folders are numbered in reading order.

## Status legend

Every entry in the indexes carries one of three labels.

| Label | Meaning |
|---|---|
| **Current** | Describes how things are, or what to do, now. Keep it up to date. |
| **Reference** | Accurate when written and still useful to look things up in, but a dated record (a phase write-up, a decision log, a spec of something built). Check the code if the detail matters. |
| **Historical** | A snapshot or a superseded plan. Kept for the record; it does not describe the app as it is today. Most carry a "Status: historical" line at the top. |

Phase documents say "complete" about their own phase on the day they were written. Treat that as a claim to re-test, not as proof.

## New to the team? Read these first

1. [`../frontend/PRODUCT.md`](../frontend/PRODUCT.md): what the product is and who it is for.
2. [`../frontend/README.md`](../frontend/README.md) and [`../backend/README.md`](../backend/README.md): how to run each app locally.
3. [`../frontend/ARCHITECTURE.md`](../frontend/ARCHITECTURE.md): how the app is built.
4. [`03-engineering/build-phases/PHASE_NUMBERING.md`](03-engineering/build-phases/PHASE_NUMBERING.md), then the [build phases index](03-engineering/build-phases/README.md): how the backend was built, phase by phase.
5. [`06-ideas-and-backlog/OPEN_ITEMS.md`](06-ideas-and-backlog/OPEN_ITEMS.md): known problems that are not fixed yet.
6. [`01-start-here/MANUAL_STEPS_START_HERE.md`](01-start-here/MANUAL_STEPS_START_HERE.md): everything that needs a human in a console.

## Current work

| Item | What it is | Status |
|---|---|---|
| [`03-engineering/plans/duo-wave2/`](03-engineering/plans/duo-wave2/README.md) | The Wave 2 implementation handoff package for "The Last Page" (Tic-tac-toe, Dots & Boxes, Drop Four, Petals, Rough Sketch): rules, architecture, guides, tests and the task checklist. Start with its README. | Current |

## The categories

| Folder | What it is for |
|---|---|
| [`01-start-here/`](01-start-here/README.md) | The one document to open before you do anything by hand: the manual steps. |
| [`02-product-and-design/`](02-product-and-design/README.md) | What we are building and why: feature descriptions, design specifications, the Duo redesign. |
| [`03-engineering/`](03-engineering/README.md) | How it was built: the 20 backend build phases and the implementation plans. |
| [`04-operations/`](04-operations/README.md) | Running it: deploying to Oracle, security, and payment-provider access. |
| [`05-audits-and-qa/`](05-audits-and-qa/README.md) | Audits of the repository, taken at points in time. |
| [`06-ideas-and-backlog/`](06-ideas-and-backlog/README.md) | What is not done yet: open items and growth ideas. |

Why this shape: a specification lives with product, its implementation plan lives with engineering, and the steps to run the result live with operations. Whole folders were moved as they were, so the build-phase folders and the audit folders keep their internal structure.

## Who should read what

| You are | Start with |
|---|---|
| Product owner or designer | `02-product-and-design/`, then `06-ideas-and-backlog/` |
| Frontend developer | `../frontend/AGENTS.md`, `../frontend/ARCHITECTURE.md`, `../frontend/DESIGN.md`, then the plans in `03-engineering/plans/` |
| Backend developer | `../backend/README.md`, then `03-engineering/build-phases/` (each phase has API, security and testing notes) |
| Operations / deploy | `01-start-here/MANUAL_STEPS_START_HERE.md`, then `04-operations/` |
| Reviewer (payments, security) | `04-operations/SECURITY.md`, `04-operations/RAZORPAY_REVIEWER_ACCESS.md` |

## The apps' own guides

These stay beside the code they describe, because tools and the code rely on their locations. They are not moved.

| File | What it is | Status |
|---|---|---|
| [`../frontend/README.md`](../frontend/README.md) | Running, building and testing the app | Current |
| [`../frontend/AGENTS.md`](../frontend/AGENTS.md) | Rules for anyone (human or AI agent) changing the app | Current |
| [`../frontend/CLAUDE.md`](../frontend/CLAUDE.md) | Entry point for Claude Code | Current |
| [`../frontend/ARCHITECTURE.md`](../frontend/ARCHITECTURE.md) | How the app is structured | Current |
| [`../frontend/DESIGN.md`](../frontend/DESIGN.md) | The visual design system | Current |
| [`../frontend/PRODUCT.md`](../frontend/PRODUCT.md) | What the product is, who it is for, its voice | Current |
| [`../frontend/src/landing/DESIGN_NOTES.md`](../frontend/src/landing/DESIGN_NOTES.md) | Design notes for the landing page | Reference |
| [`../backend/README.md`](../backend/README.md) | Running, migrating and testing the API | Current |
