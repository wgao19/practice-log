# Design

The app is built around a pencil. Follow this for anything visible. The values
are the variables at the top of `public/styles.css`; this explains what they
are for.

## The rule

**Yellow is time that counts. Pink is time taken off. Graphite writes on both.**

- **Yellow** (`--counting`): the timer while practicing, the finish screen,
  practice-time tags, and the ground of the bar chart. The year map runs from
  yellow to dark brown as a day's practice grows (`--heat-1` to `--heat-5`), and
  the other way in dark mode. Even the shortest day must stand out from an empty
  one (`--heat-0`), so in light mode the first yellow isn't a pale one.
- **Pink** (`--resting`): the timer while paused, and tags for breaks.
- **Graphite** (`--ink`, `--action`): text, buttons and chart bars.

Lessons, rehearsals and performances count like practice, so they are yellow too.
Tell the types apart with words, never with colours of their own. In Stats, each
type's share is graphite on a yellow strip that stands for the whole period.

Don't use yellow or pink as decoration, or for warnings, errors or success.
Errors are `--error`. Links and focus outlines are green (`--link`). Everything
else is plain paper.

## The pencil

It means practice time, and appears in these places:

- **Start button**: the only button drawn as a pencil. On hover it moves
  forward, unless the device asks for less motion.
- **Journal**: each entry's pencil is as long as its session. The eraser end is
  the breaks and pauses. All of them share one scale: the longest session, but
  at least two hours and at most four, so that one very long session doesn't
  shrink the rest. A session over four hours fills the width, and a slanted cut
  near the point shows that it's longer than it's drawn. In the month's calendar,
  each day played has a small pencil as long as that day's time, on a scale of its
  own for whole days.
- **Stats**: this week, above a plain bar for the same point last week.
- **Login and the app icon**: as the app's mark. On the first screen it's large
  and comes in from the edge of the screen; above a form it's small. Phones' home screens need PNGs,
  so `public/icons/` has copies of `icon.svg`. Change them together. The Apple
  one fills its square, and the maskable one has a smaller pencil, because
  phones crop the corners.

A pencil that shows a length is never the only way to read it: the time is
always written beside it, and the drawing is hidden from screen readers. Use
`pencil()` in `charts.js` instead of drawing another.

## The staff

The timer and finish screen draw the session on a music staff (`staff.js`):
played time is inked, pauses are rests, and barlines mark the minutes. It takes
its colour from the ground it's on.

## Type

Both fonts are self-hosted, because the security headers block font services.

- **Sofia Sans Extra Condensed** (`--font-display`), weight 700: page and
  section headings, the clock, large numbers, the app's name and the start
  button.
- **Sofia Sans** (`--font-text`): everything else, with weight 650 for emphasis.

Clock digits have a fixed width, so the time doesn't jitter.

## Layout

- **Sessions are recorded on Practice and read in the journal.** Adding a past
  session is a page of its own under Practice, reached by a quiet link so the
  start button stays the main thing. It links to the import page, for
  calendar and CSV files, which is under Practice too. The journal has no button for either; only an empty journal
  links to the form.
- **Practice is for starting.** The start button is the main thing, so the
  headline above it has no figures. Today and this week sit together below it.
- **Say a time once.** The finish screen shows the total again only when breaks
  change it.
- **The journal opens on one month**, with a calendar of it: beside the entries, or
  above them on phones. Pressing the month's name shows the whole year. The arrows
  skip months with nothing in them. Search covers every month and takes the
  calendar's place while it's open.
- An entry has one link, Edit. Deleting is in the edit form.
- **The first screen only asks how to log in**: with Google or a password. The
  fields come after choosing a password. Where Google isn't set up, the first
  screen has them.
- Logging out is in a menu under the person's handle.
- Content is aligned left, not centred.
- Lines and space separate things, not cards or shadows. The bar chart's yellow
  panel is the exception.
- Use the `--space-*` and `--radius-*` steps instead of new values.
- **Canceling a session** is a cross at the top right of the timer, away from Pause
  and Finish so it isn't hit by accident. Under a minute with no notes, it goes at
  once. Otherwise the app asks first, also when the time or notes were added on
  another device.
- **On phones** (up to 40rem wide) the navigation is a bar at the bottom, and
  the timer's buttons sit low, within reach of a thumb.
- The session types are one row in a shared frame. Where four words don't fit in
  a row, they are separate buttons, two by two, each with its own outline.
- A few choices that change what's shown, such as the years in Stats, share one
  frame. From five up they are separate buttons that wrap, at any width, so that
  every choice stays in sight.
- **Looking back in Stats** opens on the past year. The other choices are the
  calendar years with sessions, and there are none until a session is older than
  the past year. A year's map leaves days outside it, or still to come, blank
  rather than empty. The past year has no monthly bars, because the chart above
  it already offers 12 months.
- New buttons and fields are at least `--tap` (48px) high. The timer's buttons
  are `--tap-stand` (72px), to be hit from a music stand.
- The browser's own bar takes the header's color, so it's yellow or pink with the
  timer. Not every phone browser shows it.

- **Dates** are picked from the app's own calendar (`date-field.js`), and files with
  its own field (`file-field.js`), because the browser's can't be given our colors.
  The picked day is graphite, today is outlined, and days that can't be picked are
  faint. Weeks start on Monday, as in Stats. The calendar lies over the page, so it
  has a graphite outline instead of a shadow.
- **Long lists of choices** (importing from a file) are rows with a tick box,
  divided by lines. The button that saves them stays at the bottom of the screen
  and says how many it will add. Notes about a row are words under it.
- **Clashes in an import** have a section of their own, first in the list, so nobody has
  to search for them. Events that clash are grouped, with a line above each group that
  says in words whether it's settled. An event never changes section while someone is
  ticking, and what was just ticked stays where it is on the screen. A clash made later
  gets a note on both events, and a link beside the save button goes to it.
- **What a start date leaves out** is said, with a button to include it.
- **A CSV file is something its owner wrote to import**, so it differs from a calendar.
  The start date is its first session's, and everything is ticked except clashes, which
  wait for a decision, and the template's examples. Rows that can't be read are listed
  by number with the reason. A date that can be read two ways is settled by the file's
  other dates, and the page says how, or it's asked about before anything is listed.

## Light and dark

Every colour that changes has a value for each. In dark mode the grounds become
deep yellow-brown and deep pink-brown, with the bright colour used for the text
on them. The pencil stays bright in both.

Text needs a contrast of at least 4.5 to 1 with what's behind it, and the edges
of buttons and fields 3 to 1. Check both themes when changing a colour.

## Words

Short and plain, in sentence case, with American spelling ("practicing"). A
button says what it does: "Start practicing", "Finish", "Save to journal".

## Changing the design

The owner decides changes to this guide. A change to the design updates this
file in the same PR: by the designer, or by the Developer when they pick the PR
up.
