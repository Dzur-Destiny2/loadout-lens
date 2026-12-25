# Journeys

Guided walkthroughs with a checklist. One JSON file per journey; the file name is its `id`. The fields are in
`src/journey-format.ts`.

- **Only confirmed steps go in this folder.** The owner tries each step in the game and says yes. `npm run check`
  refuses anything else.
- **Every fact has a source and a date.** `url` is `null` only when the owner confirmed it in the game.
- **Ids never change.** Players' ticks are saved in their browser under `journeys.<journey id>.<step id>`.
- **Numbers that change with the game** (Power, ranks) live here, never in code.
- A section's `gate` says when it is done: `{"type": "guardianRank", "value": 3}`, `{"type": "power", "value": 100}`,
  or `{"type": "steps"}` when only ticks can tell.
- `after` names the journey that opens this one.
- Clip titles and community names must match `src/howto.ts`.
- Don't write this app's name in the text.
