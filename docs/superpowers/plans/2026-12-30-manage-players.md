# Manage Players Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The game in progress shows only names above the columns; "Gerir jogadores" brings up the player controls and "Concluído" puts them away.

**Architecture:** `Game` holds one local `managing` flag. `ScoreGrid` already shows plain names without `seating`, and plain boxes without `onPick`/`onCorrect`, so `Game` only chooses which of them to pass. No change to `ScoreGrid`, `SeatHead`, the server or the offline engine.

**Tech Stack:** React, TypeScript, Vitest, Testing Library (`frontend/`).

**Spec:** `docs/superpowers/specs/2026-12-30-manage-players-design.md`

## Global Constraints

- Texts: "Gerir jogadores" / "Concluído"; English "Manage players" / "Done".
- "falta 1" / "faltam 2" stays under the name in both modes.
- While managing, boxes are plain text, and Anular and Yams extra are disabled.
- The waiting room and the offline setup do not change.
- Width 375px, touch targets at least 44px high, no new dependency.
- `npm test`, `npm run lint`, `npm run build` (in `frontend/`) and `sbt check` pass with no warnings.

## Review Focus

Each is pinned by a test in Task 1.

1. A score from another phone arrives while managing: it shows, and the mode stays on.
2. The game finishes while managing and is then reopened by a correction: the screen is back to playing.
3. A command is pending: Concluído still works.
4. A player who owes boxes: the note shows in both modes, and their boxes are locked while managing.
5. A long last-move text beside the button at 375px: it is cut short, and the button keeps its full text (checked in the browser; jsdom has no layout).

---

### Task 1: Manage mode on the game screen

**Files:**
- Modify: `frontend/src/screens/Game.tsx`, `frontend/src/components/MoveList.tsx`, `frontend/src/theme.css`, `frontend/src/i18n/pt.ts`, `frontend/src/i18n/en.ts`
- Test: create `frontend/src/screens/Game.manage.test.tsx`; modify `frontend/src/screens/Game.seats.test.tsx`, and `frontend/src/App.test.tsx` where it uses the controls
- Docs: `docs/superpowers/specs/2026-12-12-yams-frontend-design.md` (lines 157-160), `docs/superpowers/specs/2026-12-29-table-fixes-design.md` (the names-row section)

**Interfaces:**
- Produces: texts `game.manage` and `game.manageDone`; `MoveList` prop `disabled?: boolean`.

- [ ] **Step 1: Write the failing tests** in `Game.manage.test.tsx`, with the `setup`, `button` and `click` helpers in the style of `Game.seats.test.tsx`. `CONTROLS` is `/Mover|Remover|Juntar|^Ana$/`; `owing` is `patchSheet(brunoWithoutPhone(inProgressView()), 'p-bruno', { owed: 1 })`.

```tsx
it('shows only names while playing, with what is owed', () => {
  setup(owing)
  expect(screen.queryByRole('button', { name: CONTROLS })).toBeNull()
  expect(screen.getByRole('columnheader', { name: 'Bruno' })).toHaveTextContent(/^Brunofalta 1$/)
  expect(button('Marcar Quadrado — Bruno')).toBeInTheDocument()
})

it('shows the controls and locks the scores until Concluído', () => {
  setup(withMoveAndYams) // a view with one move, a filled box and an extra Yams available
  expect(button('Anular')).toBeEnabled()
  expect(button('Yams extra')).toBeEnabled()
  click('Gerir jogadores')
  for (const name of ['Mover Ana para a direita', 'Remover Bruno', 'Juntar jogador sem telemóvel', 'Ana'])
    expect(button(name)).toBeEnabled()
  expect(screen.queryByRole('button', { name: /^(Marcar|Corrigir)/ })).toBeNull()
  expect(button('Anular')).toBeDisabled()
  expect(button('Yams extra')).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Gerir jogadores' })).toBeNull()
  click('Concluído')
  expect(screen.queryByRole('button', { name: CONTROLS })).toBeNull()
  expect(screen.getAllByRole('button', { name: /^(Marcar|Corrigir)/ }).length).toBeGreaterThan(0)
  expect(button('Anular')).toBeEnabled()
})

it('keeps showing what is owed while managing', () => {
  setup(owing)
  click('Gerir jogadores')
  expect(screen.getByRole('columnheader', { name: 'Bruno' })).toHaveAccessibleDescription('falta 1')
})

it('stays in the mode when a score arrives from another phone', () => {
  const { view, update } = setup(owing)
  click('Gerir jogadores')
  update(patchSheet(view, 'p-ana', { boxes: { CHANCE: 23 } }))
  expect(screen.getByText('23')).toBeInTheDocument()
  expect(button('Concluído')).toBeInTheDocument()
})

it('is back to playing when a finished game is reopened', () => {
  const { view, update } = setup(owing)
  click('Gerir jogadores')
  update({ ...view, status: 'FINISHED', currentPlayerId: null, round: null })
  expect(screen.queryByRole('button', { name: /Gerir jogadores|Concluído/ })).toBeNull()
  update(view)
  expect(button('Gerir jogadores')).toBeInTheDocument()
})

it('can be left while a command is pending', () => {
  setup(owing, fakeActions({ pending: true }))
  click('Gerir jogadores')
  click('Concluído')
  expect(button('Gerir jogadores')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/screens/Game.manage.test.tsx`
Expected: FAIL, no button named "Gerir jogadores", and controls found while playing.

- [ ] **Step 3: Implement**
  - Add the two texts to `pt.ts` and `en.ts`.
  - `Game.tsx`: `const [manage, setManage] = useState(false)`; `playing = view.status === 'IN_PROGRESS'`; `managing = manage && playing`. If `manage && !playing`, call `setManage(false)` during render, as `useExpiring` does.
  - Pass `seating` only while managing, and `onPick`/`onCorrect` only while not managing.
  - Pass `disabled={managing}` to `MoveList` (added to its existing conditions) and add `managing` to the Yams extra button's.
  - Put the last-move text and one `type="button"` with class `manage-btn` in a `div.last-row`. The button shows only while `playing`, and only its text changes, so focus stays on it.
  - `theme.css`: `.last-row` is a flex row, 44px high at least; the text shrinks (`flex: 1; min-width: 0`) and ends in an ellipsis; the button never shrinks or wraps and looks like `.game-exit`. Raise both `--grid-offset` values by the height added (about 1.25rem).

- [ ] **Step 4: Update the older tests.** Those that use arrows, ✕, ＋ or a name press "Gerir jogadores" first; none is deleted or weakened. The two "offers none of this" tests stay as they are.

- [ ] **Step 5: Bring the two older specs in line** with this one: when the controls show, what is locked, and a link to the new spec.

- [ ] **Step 6: Run every check at the same time**

Run, in `frontend/`: `npm test`, `npm run lint`, `npm run build`; at the root: `sbt check`.
Expected: all pass, no warnings.

- [ ] **Step 7: Check in the browser at 375x812**, with four players in the game on one phone, in Portuguese and English: names only; every control in the mode; scores locked; Concluído; a long last-move text; the bottom bar still on screen without scrolling the page.

- [ ] **Step 8: Commit**

```bash
git add frontend/src docs/superpowers/specs
git commit -m "Show the player controls only after Gerir jogadores"
```
