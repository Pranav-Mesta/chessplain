# Product

All facts below are taken from the approved spec (docs/superpowers/specs/2026-11-16-game-review-design.md) and AGENTS.md. No owner interview was possible in the Task 11 session; items marked (inferred) need owner confirmation.

## Platform
web

## Stack
Vite + React + TypeScript, chessground board, chessops, Stockfish WASM in a Web Worker. Static hosting on Cloudflare Pages with COOP/COEP (require-corp), so all fonts and assets are self-hosted.

## Users
Club and online chess players (Chess.com, Lichess) who just finished a game and want to know where it turned. Mostly on phones right after a game, and on laptops when studying properly (inferred split).

## Product Purpose
Free, in-browser game review: load a game, Stockfish grades every move, accuracy and game rating per side, a one-sentence coach line per move, and safe exploration of side lines.

## Positioning
Feature parity with chessitup.com's review, with information architecture and end-to-end flows that work: Back always works, move navigation never desyncs, the main game is never overwritten.

## Operating Context
Repeated, focused study sessions. Keyboard on desktop (arrow keys), thumbs on mobile. Often evening use (inferred).

## Capabilities and Constraints
No accounts, no server, no ads, no upsells. Every screen has a URL. Analysis streams in; the board is never blocked.

## Brand Commitments
Owner is a design student with a high bar: a deliberate design system, not default components. Copy: no taglines, helper text or eyebrow labels.

## Evidence on Hand
Real games (Opera Game, Morphy 1858) as fixtures. No logo or brand assets yet.

## Product Principles
Calm over loud. The board is the hero. Every control reachable by keyboard and thumb. Grade and explanation never contradict.

## Accessibility & Inclusion
WCAG AA contrast. Grades distinct by shape as well as colour (colour-blind safe). Reduced-motion respected. Full keyboard navigation.
