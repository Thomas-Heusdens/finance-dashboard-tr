---
name: Finance dashboard
description: Follow your prices and what your investments have made since you bought them. Calm, dark, one soft glow.
colors:
  night: "#09080f"
  surface: "#15131f"
  raised: "#232032"
  bar: "#2b2740"
  grip: "#45405c"
  ink: "#f5f4fa"
  grey: "#aeaabd"
  grey-quiet: "#918da3"
  violet: "#9c98ff"
  violet-bright: "#b0adff"
  on-violet: "#0b0920"
  gain: "#74d6a6"
  loss: "#ff9ba4"
  day: "#efeef6"
  day-surface: "#ffffff"
  day-raised: "#eceaf5"
  day-bar: "#dddaee"
  day-grip: "#c2bed8"
  day-ink: "#16132a"
  day-grey: "#544f6b"
  day-grey-quiet: "#676280"
  day-violet: "#5546d6"
  day-violet-dark: "#4436c0"
  on-day-violet: "#ffffff"
  day-gain: "#0a7148"
  day-loss: "#c02440"
typography:
  number:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "60px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.035em"
  figure:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "19px"
    fontWeight: 550
  title:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.35
  small:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  initials:
    fontFamily: "Red Hat Display Variable, sans-serif"
    fontSize: "13px"
    fontWeight: 600
rounded:
  part: "12px"
  field: "18px"
  sheet: "28px"
  pill: "999px"
spacing:
  tight: "8px"
  gap: "14px"
  side-phone: "20px"
  side-wide: "28px"
components:
  button-primary:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.on-violet}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 20px"
  period-selected:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.violet}"
    rounded: "{rounded.pill}"
    height: "34px"
  navigation:
    backgroundColor: "{colors.bar}"
    textColor: "{colors.grey}"
    rounded: "{rounded.pill}"
    height: "56px"
  navigation-selected:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.on-violet}"
    rounded: "{rounded.pill}"
    height: "44px"
  list-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.sheet}"
  bottom-sheet:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.sheet}"
    padding: "0 20px 24px"
  field:
    backgroundColor: "{colors.night}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    height: "48px"
---

# Design System: Finance dashboard

The values live in `src/app/look/look.css`. Chosen by the owner on 30 December 2026: the direction "Depth", with a rounded line as
chart and every corner rounded.

## Overview

**What it is for: follow the prices and my investments since I bought them.** Every screen serves that. The design may change how a
number is shown, never which numbers exist or how they are calculated.

It is evening, the phone is in one hand, and one number stands alone in the dark. A line under it glows softly. The list is a sheet
that you pull over it. Everything else waits one tap deeper.

- One question, one main number, at most one chart, one list per screen.
- **Every tab has its own picture**, so nobody has to read which page this is (asked by the owner). The table is below. Never use one twice.
- Dark by default. Light is a choice in Settings, and just as complete.
- Few things on the screen, and nothing that only decorates.

## Colors

Near-black with a hint of violet, two lighter layers, white text, two greys and one accent.

- **Night**: the page. **Surface**: the list. **Raised**: sheets, a selected row or period. **Bar**: only the floating navigation. **Grip**: the handle
  of the list and the scrollbar.
- **Ink**: numbers, names, and the line of the chart. **Grey**: second text. **Quiet grey**: labels and dates, only on Night and
  Surface. On Raised, use Grey.
- **Violet**: what you can press, what is selected, and the glow of the chart. Never a gain, never a decoration.
  **Violet bright** is a button under the mouse.
- **Gain** and **loss**: only for gain and loss, always with + or -. Costs are not red: they are plain numbers with a minus.
- Text has a contrast of at least 4.5:1, in both themes.

### Light

Not the dark theme turned around: a cool, light violet page with white sheets on it. The same names, each with its own light value
(`day-…` above). In `look.css` every colour stands once, as `light-dark(light, dark)`. Never write a colour outside those lines.

- The list and the sheets are white, the page is light violet. What was lighter than the page in the dark is white here.
- Shades run the other way: the largest part is the darkest, from `#1d1938` to `#8f89b1`.
- The violet is darker, so it can be read. Shadows are soft and violet, never black.
- The glow stays, as a violet haze under the same charts.
- `src/app/theme.ts` puts the theme on the page before the first drawing, and gives the bar of the phone the same colour.

## Typography

One font, Red Hat Display, hosted by the app itself. Digits line up in lists (`tabular-nums`), not in the big number.

- **Number**: the one main number. 60 px on a phone, up to 72 on a tablet and 100 on a computer. It shrinks with the number of
  characters (`--n`), so a million fits at 360 px.
- **Figure** 19 px: the second pair of numbers, such as the price and the average price.
- **Title** 17 px, **text** 16 px, **small** 14 px. Only initials in a circle are 13 px. No other sizes. Fields are never under 16 px, or a phone zooms in.
- No capitals for whole words, no small label above a title.

## Layout

- **Phone, below 768 px.** Number and chart on top, centred. The list is a sheet that slides over them. The navigation floats at
  the bottom, within reach of the thumb. A holding is a page of its own that slides in, without the navigation.
- **Tablet, 768 to 1279 px.** The navigation is a slim bar on the left, with the name under each icon. One centred column of at most 680 px.
- **Computer, from 1280 px.** Number and chart on the left, the list in a panel of 456 px on the right. Opening a holding replaces
  the left side: the list stays and the row is marked. Extra space stays empty.
- Side space 20 px on a phone, 28 px on a tablet. Rows are 64 px high, 72 on a computer. Everything you can press is at least
  44 x 44 px. Safe areas of the phone are respected. Never scroll sideways.
- Separate with space first, then a thin line, a surface last. Never a box inside a box.

## Elevation & Depth

Depth comes from lighter layers, not from borders. The list throws one soft shadow on the number behind it. The only glow belongs
to the chart: under its line, under a bar, around the streams, or inside the ring and the arch. On the Watchlist it belongs to what needs a look. On the first page it belongs to the sign. No glass, no other gradients.

## Shapes

**Every corner is rounded.** Sheets and panels 28 px, fields and marked rows 18 px, the parts of a bar 12 px (18 on a computer), buttons and navigation are pills, initials and
icon buttons are circles. The line of a chart, its ends, dots, the dotted line and the focus ring are round too. Sheets float 8 px off
the edges, so all four corners show. The part of a list that runs off the screen has no corner there.

## Components

- **Top.** Eye (hide amounts) and settings on the right. On the left the way back, or the label of the sample.
- **Warnings.** One small grey line above the number. It opens the thing itself, or a list when there are several.
- **Gain line.** Gain in euros, percentage and the period, under the number. Tapping it explains the calculation.
- **Periods.** 1W, 1M, 1Y, Max, and a calendar for the rest. Max is since the first purchase, and is the default.
- **Row.** Initials, name on at most two lines, value, and under it gain and percentage. Nothing else. No logos: they are trademarks,
  and downloading one tells another server what is owned.
- **Bottom sheet.** For anything short. Slides up in 220 ms, closes with the cross, a tap beside it or Escape. In the middle on a
  tablet and a computer.
- **Search sheet.** Always the same height, so nothing jumps while typing. The field is at the top and has the keyboard at once. A plus
  follows, an arrow opens what is already followed.
- **Row with a reason.** Only for what needs a look: the reason in words under the name, then the change and what it is measured
  from. Never a colour: a fall on the watchlist is not the user's loss.
- **Heading with a pencil.** The text or the list under it can be changed in a sheet. The page shows only what is filled in.
- **Switch.** 52 x 32 px with a round knob, violet when on. The touch area is 44 px high.
- **Steps.** Numbers in small dark circles, only for something to set up once.
- **Views.** Two or three views of one page: a pill with one selected part.
- **Number you can change.** The number and the line under it are one button, with a small violet pencil. It opens a sheet.
- **Small choice.** A dark pill under a chart with what is chosen and an arrow, such as "20 years". It opens a sheet.
- **Sum in the list.** Names on the left, amounts on the right, a thin line above each result. The result is bold.
- **Row that opens something.** Name, sometimes the current state in quiet grey ("Opt-in"), and an arrow.
- **Last step.** The button of something that cannot be undone, such as deleting everything, is white in its sheet. Never red: red is for a loss.
- **Question.** One at a time in a sheet: what is asked, what it is about, the answers as rows. After an answer the next one comes.
- **First page.** No navigation: the sign, one sentence, one violet button. On a computer the words stand left and the sign right. The
  page for when something went wrong looks the same, without the sign.
- **Page behind a page**, such as the yearly summary: a way back at the top, and no floating navigation on a phone.
- **Table.** Only for the yearly summary, on a wide screen and on paper. On a phone each row is a short list under its name. On a computer that
  page is one column of 1040 px. On paper: black on white, no buttons.
- **Icons.** One set, line of 1.5 px, round ends, 24 px (16 to 20 next to text). Never emoji.
- **Motion.** 150 to 250 ms, one curve (`--ease`). Numbers and line move together to a new period. Buttons give a little under a
  finger. Nothing moves when reduced motion is on, and nothing moves by itself.

### Chart of a line

`src/app/look/chart.tsx`, the same one for all investments and for one holding.

- One white line of 2.25 px with round corners, a violet glow and a soft violet area that fades out below and at both ends.
- **The line goes through every close it uses. Between two closes it stays between their two values** (`curve.ts`, with a test). It
  never shows a high or low that did not exist, and closes on a straight line are drawn as a straight line.
- No grid, no axis, no box. A dotted grey line from edge to edge is what to compare with:
  - all investments: break-even. The gap at the end is the gain.
  - one holding: the average price paid. Above it, the holding wins, before costs.
  - one security on the watchlist: the price at which the next message comes. Not drawn when it is too far away.
- The last close is a dot with a halo. A purchase is a dot on the line, a sale is a ring.
- Every close gets at least 6 px. A longer period shows the last close of each week, then of each month. The days of purchases and
  sales always stay.
- With 10 closes or fewer, each one is a dot. A change under 2% never fills the whole height: a quiet week looks quiet.
- A missing price is a gap, never a guess.
- Dragging, the mouse or the arrow keys pick a close. The numbers above change to that day, the rest of the line dims. Up and down
  still scrolls the page. A price of a day that is not over shows its time.

### A picture for every page

| Page | Picture | What it says |
|---|---|---|
| Home | A line that glows | How the value moved |
| Insights: Gain, Paid in | A bar in parts | What it is made of |
| Insights: Allocation | A ring | What I own |
| Plan: Next | An amount that pours down into the funds | Where the next money goes |
| Plan: Look ahead | A band that opens | What it could become |
| Plan: Tax | An arch that fills up | How much of the exemption is used |
| Watchlist | Circles on threads | What comes close to a message |

The icon in the navigation is a small version of it where possible: a split bar for Insights, the streams for Plan.

### Other charts (built with their page)

`src/app/look/shapes.tsx`, and `threads.tsx` for the Watchlist.

- **Shades** run from white (`#f5f4fa`) to dark grey (`#605a77`) in six steps, `tone-1` to `tone-6`. In a bar a line always keeps its own shade, whatever
  its size. In the ring the largest holding is white. The list repeats the shade: a dot before a line, or the circle with the initials.
- **Violet** is only the part that is picked, with its row. A tap keeps it until the next tap, a mouse shows it while it is there, the
  arrow keys walk along the parts.
- **Bar.** Rounded parts with 3 px between them. What brought money in stands right of the mark at zero, what cost money left of it, so a loss on the
  market moves to the left. Under it the sum of each side, or the part that is picked. The heavier side is the first list.
- **Ring.** 14 px thick, round ends, six parts at most: with more than six holdings, the five largest and "Other". The total stands in the middle.
- A tiny part stays at least 8 px wide in a bar and one dot in a ring, so it can be seen and tapped. The list has the exact number.
- **Streams.** The amount stands at the top, and one stream runs to the circle of each fund. The width is exactly its part of the amount
  (`flow.ts`, with a test), at least 2 px. The order is the one of the list, so streams never cross. A fund that gets nothing keeps a grey
  circle without a stream. The amounts stand under the circles when there is room for all of them, else only in the list.
- **Arch.** Half a ring of 18 px, 24 on a computer. White is used, grey is what is left, and above the exemption the grey part is what is
  taxed. The main number stands under it.
- **Threads.** Everything followed or owned with a price rule. The height is the distance between the price and the next message, on a fixed
  scale: at the top 25% of the price or more. Below the dotted line it needs a look, white and with the glow. When not all fit, the
  closest ones are shown. The list says the same in words, so a screen reader skips the drawing.
- One soft violet glow under the bar, around the streams, or inside the ring and the arch.
- Without every price there is no bar and no ring: the page says why.

### Look ahead

`src/app/look/band.tsx`.

- A soft violet band from the lowest to the highest outcome, stronger towards the end, with round corners. A white line for the
  return that is selected, a dotted grey line for the money of today plus what is added.
- One point per year. The bottom is zero, so growth never looks larger than it is.
- The main number is always a range, rounded to three digits: the band, never the line. The line and the dotted line have their numbers
  above the chart, which is also the legend.
- Dragging, the mouse or the arrow keys pick a year. The numbers above follow.

## App icon

`public/icon.svg`, and the same drawing as `Mark` on the first page. A white line leaves a dotted line and ends in a dot: the chart of this
app, with break-even and the gap that is the gain. On dark violet with one soft light behind the dot. The PNG files are made from the SVG.
The one for round masks is full to the edges, with the drawing at 84%.

## Do's and Don'ts

- Do show "not available" with the reason. Don't leave a gap or a zero.
- Do keep "Market data by Sparcero", the date of the prices and of the import at the end of a page with prices.
- Do check every screen in both themes and in three languages at 320 px, with hidden amounts, and with an amount above a million.
- Don't put an explanation on the page: use the info icon or a sheet.
- Don't add a second accent colour, a border around a block, a gradient or an illustration.
- Don't use the logo, icons or font of Trade Republic, and don't copy its screens.
