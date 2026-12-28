# Design

BudgetWise is a personal finance app used mostly on a phone, a few seconds at a
time. It should feel calm, solid and clear: one big number, then the detail.

## Colour

- **Green and white are the frame**: the hero, buttons, links and the active
  menu item. Tokens are in `src/frontend/src/index.css`, with a dark set.
- **Other colours mean a category.** Each has one, in
  `src/frontend/src/lib/categoryStyle.ts`, used on its tile, its bar and in
  every chart. Never colour a chart by position or rank.
- The first seven were chosen to stay apart for colour-blind readers. Even so,
  a colour is never the only clue: its name is always written beside it.
- **Red only means over budget, overdue or delete.** Exactly on the limit is
  "used up", not "over".

## Pictures

3D objects in `src/frontend/public/art` (400 x 400 WebP, transparent). They are
decoration, so they have empty alt text and the name is written next to them.
`artFor()` picks one from the budget's name first, then its category.

## Type

The device's system font. 16px is the normal reading size and 14px the
smallest. Sentence case, no all-capitals labels. Amounts use tabular figures.

- `formatCents` for lists and anything being checked: `N$312,00`
- `formatMoney` for headlines and tiles: `N$312`, but `N$312,50` keeps its cents

## Shape and layout

- Cards have large corners (24px), a thin border and almost no shadow.
- Tap targets are at least 40px, main actions 44px or more.
- Everything must work at 320px wide and in dark mode.
- Glass is only used over the hero picture.

## Words

UK English, plain and short. No middle dots or em dashes in the interface.
Errors say what happened and what to do next.
