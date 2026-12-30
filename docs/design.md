# Design

The app is built around a pencil, drawn in blocks. Follow this for anything visible. The values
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
- **Graphite** (`--ink`, `--action`): text, the main button on a page, whatever is
  chosen (but not the current page in the phone's bottom bar), and chart bars.
- **Gray** (`--key`): every other button.

Lessons, rehearsals and performances count like practice, so they are yellow too.
Tell the types apart with words, never with colours of their own. In Stats, each
type's share is graphite on a yellow strip that stands for the whole period.

The timer's Pause and Resume have the color of where they lead: Pause is pink, and Resume
is yellow. No other button is yellow or pink, apart from the start pencil.

Don't use yellow or pink as decoration, or for warnings, errors or success.
Errors are `--error`. Links, focus outlines and the current page in the
phone's bottom bar are green (`--link`). Everything else is plain paper.

## Blocks

**Everything is made of flat, square blocks that touch or are held in a heavy frame.**

- Nothing has rounded corners, a gradient or a shadow around it.
- **Frames and heavy lines** are `--frame` thick, in `--line`: under the header, around today and
  this week, around the figures in Stats, and between days. A frame's parts share one line. On the timer
  the header's line takes the color of its words (`--on-line`). In dark mode `--line` is a muted
  gray, because white frames would stand out more than what's in them.
- Thin lines (`--rule`) are for the rows of a table or a long list. Fields have a 2px outline
  (`--edge`).
- Buttons that belong together, such as the session types, or Pause and Finish, are `--frame` apart.
- Headings and large figures are heavy, to match.

## The pencil

It's five flat blocks: eraser, ferrule, body, wood and point. The wood and the point narrow in
steps, so nothing is slanted except the cut in a long one.

It means practice time, and appears in these places:

- **Start button**: the only button drawn as a pencil. On hover it moves
  forward, unless the device asks for less motion. Its words stay on the yellow, so on a phone
  too narrow for them the whole pencil is thinner.
- **History**: each entry's pencil is as long as its session. The eraser end is
  the breaks and pauses. All of them share one scale: the longest session, but
  at least two hours and at most four, so that one very long session doesn't
  shrink the rest. A session over four hours fills the width, and a slanted cut
  near the point shows that it's longer than it's drawn. In the month's calendar,
  each day played is a yellow tile. A pencil would be too small there, so a graphite bar is as long as
  that day's time, on a scale of its own for whole days. A day too long for the scale has the same cut, in
  the tile's color. Other days are gray tiles, and today is outlined.
- **Stats**: this week, above a plain bar for the same point last week.
- **Login and the app icon**: as the app's mark. On the first screen it's large
  and comes in from the edge of the screen; above a form it's small. Phones' home
  screens need PNGs, so `public/icons/` has copies of `icon.svg`. Change them together. The
  background fills the square on all of them, because phones round the corners themselves. The Apple
  and maskable ones have a smaller pencil, so that nothing is cropped.

A pencil that shows a length is never the only way to read it: the time is
always written beside it, and the drawing is hidden from screen readers. Use
`pencil()` in `charts.js` instead of drawing another.

## Buttons

**A button is flat, with a darker edge along the bottom, inside its own shape**
(`--action-edge`, `--key-edge`). It has no outline and no shadow around it. While it's
pressed, the edge goes and the words sink by as much.

- It's the same for anything pressed to do or choose something: buttons, session types,
  instruments, the month's arrows and the choices in Stats. What's chosen is graphite.
- Fields someone fills in keep their outline, also those that open a list or a calendar, so
  they don't look like buttons. Links stay links.
- Days and months in the calendar for picking a date, the months of History's year view, and the
  lines of a menu or a list that opens, are plain, without a gray ground or an edge. What's chosen
  there is graphite too. The days of History's month are tiles ("The pencil"), also without an edge.
- The start button is a pencil instead, and has no edge.

## The staff

The timer and finish screen draw the session on a music staff (`staff.js`):
played time is inked, pauses are rests, and barlines mark the minutes. It takes
its colour from the ground it's on.

## Type

Both fonts are self-hosted, because the security headers block font services.

- **Sofia Sans Extra Condensed** (`--font-display`), weight 850: page and
  section headings, the clock, large numbers, the app's name and the start
  button.
- **Sofia Sans** (`--font-text`): everything else, with weight 650 for emphasis.

Clock digits have a fixed width, so the time doesn't jitter.

## Layout

- **Sessions are recorded on Practice and read in History.** Adding a past
  session is a page of its own under Practice, reached by a quiet link so the
  start button stays the main thing. It links to the import page, for
  calendar and CSV files, which is under Practice too. History has no button for either; only an empty journal
  links to the form.
- **Practice is for starting.** The start button is the main thing, so the
  headline above it has no figures. Today and this week sit together below it.
- **Say a time once.** The finish screen shows the total again only when breaks
  change it.
- **History opens on one month**, with a calendar of it: beside the entries, or
  above them on phones. Pressing the month's name shows the whole year. The arrows
  skip months with nothing in them. Search covers every month and takes the
  calendar's place while it's open.
- An entry has one link, Edit. Deleting is in the edit form.
- **The first screen only asks how to log in**: with Google or a password. The
  fields come after choosing a password. Where Google isn't set up, the first
  screen has them.
- Logging out is in a menu under the person's handle.
- Content is aligned left, not centred.
- Lines, frames and space separate things, not shadows.
- Use the `--space-*` steps instead of new values.
- **Canceling a session** is a cross at the top right of the timer, away from Pause
  and Finish so it isn't hit by accident. Under a minute with no notes, it goes at
  once. Otherwise the app asks first, also when the time or notes were added on
  another device.
- **On phones** (up to 40rem wide) the navigation is a bar at the bottom: three blocks
  that touch, with lines between them and above (`--line`). The current page's block is
  solid green, the color of links. The bar's own ground stays the page's color, because
  Safari on an iPhone fills the space behind its toolbar with it. The focus outline is inside
  the block, so its neighbors don't hide it, and on the solid one it's the other theme's
  green (`--focus-on-action`). The timer's buttons sit low too, within reach of a thumb.
- The session types are separate buttons in a row. Where four words don't fit in
  a row, they are two by two.
- A few choices that change what's shown, such as the years in Stats, share one
  gray button. From five up they are separate buttons that wrap, at any width, so that
  every choice stays in sight.
- **Looking back in Stats** opens on the past year. The other choices are the
  calendar years with sessions, and there are none until a session is older than
  the past year. A year's map leaves days outside it, or still to come, blank
  rather than empty. The past year has no monthly bars, because the chart above
  it already offers 12 months.
- New buttons and fields are at least `--tap` (48px) high. The timer's buttons
  are `--tap-stand` (96px), to be hit from a music stand. On a short phone they're 72px, so that
  Pause is in sight without scrolling.
- The browser's own bar takes the header's color, so it's yellow or pink with the
  timer. Not every phone browser shows it.

- **Dates** are picked from the app's own calendar (`date-field.js`), and files with
  its own field (`file-field.js`), because the browser's can't be given our colors.
  The picked day is graphite, today is outlined, and days that can't be picked are
  faint. Weeks start on Monday, as in Stats. The calendar lies over the page, so it
  has a heavy frame (`--line`) instead of a shadow.
- **Long lists of choices** (importing from a file) are rows with a tick box,
  divided by lines. The button that saves them stays at the bottom of the screen
  and says how many it will add. An error message goes above that button, never over it,
  so it can be pressed again. Notes about a row are words under it.
- **Clashes in an import** have a section of their own, first in the list, so nobody has
  to search for them. Events that clash are grouped, with a line above each group that
  says in words whether it's settled. An event never changes section while someone is
  ticking, and what was just ticked stays where it is on the screen. A clash made later
  gets a note on both events, and a link beside the save button goes to it.
- **What a start date leaves out** is said, with a button to include it.
- **A CSV file is something its owner wrote to import**, so it differs from a calendar.
  The start date is its first session's, and everything is ticked except clashes, which
  wait for a decision, and the template's examples. Rows that can't be read are listed
  by number with the reason. A date that can be read several ways is settled by the file's
  other dates, and the page says how, or it's asked about before anything is listed. With
  a two-digit year, the year may come first too. The answers are only those that suit
  the whole file, each shown as the day it makes of one of its dates.

## Journals and instruments

The mockups are in `docs/design/books/`: open `index.html`. If they
and this section disagree, this section wins: they still call History "Journal", and
"Manage journals" "Edit journals". The plan is in issue #34, which
says "book" for what the screens call a journal.

**A journal is where sessions are kept. An instrument is what was played.** So a
journal can have one instrument, several or none, and each session records its
own instrument. Someone who wants them apart makes a journal for each. Someone
whose playing belongs together, such as a wind doubler, keeps one journal and can
still see each instrument in Stats.

- **On screen it's always "journal"**, never "book" or "journal book", also in the
  server's messages. The page that lists them is
  "Journals".
- **"Journal" is only for the notebooks**, and for everything someone has logged, as in
  "Save to journal". The page for looking back at sessions is "History", in the navigation, the
  tab's title and any words about it. Its address is still `#/journal`, so saved links work.
- **It stays out of the way.** With one journal and at most one instrument,
  Practice, the timer, the forms, History, the import and Stats look as they do
  without this. The one instrument is recorded without a word. Everything below
  appears with a second journal, or a second instrument in the only one.
- **Words tell journals and instruments apart**, never colors, icons or pictures.

### The Journals page

- It's reached from the menu under the person's handle, above "Log out", and from
  "Manage journals" at the end of the lists on Practice, History and Stats: they're also
  created and seen side by side there, not only edited. It isn't
  in the main navigation, because it's for setting up. None of the three
  navigation links is marked as current on it.
- **A journal looks like a notebook**: a paper cover (`--paper-shade`), a graphite
  spine (`--ink`) and its name on the front. It isn't a card: only this page draws
  it, and it has no shadow or outline. All notebooks look alike.
- Its pencil is this month's time. All of them share one scale, the longest. With
  no time this month there's no pencil, only "Nothing this month".
- Pressing a notebook opens that journal in History. "Edit" is a separate link
  under it.
- They're in the order they were made, oldest first, here and in every list, so
  nothing moves around. Names and instruments are never cut short here.
- Instruments are in the order they were chosen. After the first, the offered ones are
  in lower case, except French horn. Typed ones stay as typed: some have a proper name
  in them.
- The introduction shows only while there's one journal.

### The form

- Instruments are tick boxes drawn like the session types, all in sight, grouped by
  family. There's no search and no list to open, because 24 choices can be scanned
  and a phone's keyboard would cover them.
- "Other" adds what's typed as a ticked box above the field. Enter does the same,
  and doesn't save the form. Something typed but not yet added is added when
  saving. An instrument already in the list, in any capitals, is ticked instead.
  Unticking a typed one leaves it there until the form is saved, in case it was a
  slip. A line under the field says what was added or ticked, because the box may be off
  the screen.
- What's typed is still there after a failed save, or after going to another page and back.
- After creating a journal, its owner is back on Journals, and Practice will start
  on the new one. After editing, only the page changes back.
- Unticking an instrument leaves it on the sessions that have it.
- **Marking older sessions**: with exactly one
  instrument ticked, a journal that has sessions with none offers to mark them with
  it. The box starts unticked, because this can't be undone in one go. A tick is for the
  instrument it names, so it goes when another is chosen. Sessions that have an instrument
  are never touched. If saving adds a second instrument that was typed but not yet added,
  the ticked box goes too, so nothing is saved yet: a line in its place says why, and gets the
  focus. Saving again goes ahead without marking them.
- **Adding existing sessions** is a page of its own, for what was logged before the
  journal existed. It's reached from the end of this form and from an empty journal.
  Changes to the form that aren't saved are still there on the way back.
  - A session is in one journal, so adding it moves it. The button says so, and how
    many: "Move 3 sessions".
  - It lists one other journal, or all others, newest first, as rows with a tick box
    like the import. It starts on the first journal with none ticked. "Tick all"
    covers what the search and type now show, and becomes "Untick all" once they're
    all ticked. Ticks last while those change, and the button counts every tick. With
    all others shown, each row says its journal.
  - "Instrument" says what they become. It starts on the journal's instrument if it
    has one, and on "Leave as they are" if it has several. Left as they are, sessions
    keep whatever they have, also an instrument this journal doesn't have. With no
    instrument in the journal, the field isn't there and they're left as they are.
  - Notes, times and types don't change. A running session isn't listed.
  - Either all of them move or none do. If it fails, or after going to another page and
    back, the ticks stay. Afterward this
    journal opens in History, with "Moved 3 sessions here" above the month.
  - With only one journal there's nothing to move, so neither link shows.
- **Deleting** is at the end, below a line. An empty journal has a "Delete journal"
  link, which turns into the question in place. One with sessions, or the only one,
  has a sentence saying why it can't be deleted, instead of a disabled button. For
  the only one: "This is your only journal, so it can't be deleted."
- The focus goes to the name when it's missing, and to "Keep it" when asking about
  deleting.

### Choosing where to record

- **One button for both.** It reads "Early music · Baroque violin". Its list has
  each journal, with its instruments under it if there are several, so one press
  picks both. Two separate choices would cost more presses, and could disagree.
- In a journal with one instrument the button has only the journal's name. With one
  journal and several instruments, the button has only the instrument, and the list
  is just the instruments.
- On Practice it's a line of text above the headline, so the start button stays the
  main thing. It starts on whichever came last: a choice on any page but Stats, the newest
  session, or a journal being created. "No instrument" isn't offered here, so after a session
  without one it starts on the last instrument used in that journal, or the journal's first.
- **The timer says what's being recorded**, above the clock, with the same button and list, so
  that a wrong one can be corrected while playing or paused. It takes two presses, so one slip
  changes nothing. It looks the same while paused, and never comes up by itself.
  - A choice there shows at once and saves by itself. If that fails, a message says so and the line
    goes back to what's stored. The time, the pauses and notes being typed stay as they are.
  - It carries over like any other choice, but a past session half filled in keeps its journal,
    because this corrects one session.
- **A choice carries over** to Practice, the forms and the import, until the app is
  reloaded, also when the session that was started is canceled. A form left half filled in
  keeps its journal, unless another is then chosen on Practice.
- **In a form** it's a field called "Journal" ("Instrument" with only one journal),
  first after the one-line description. Its list also has "No instrument", and has
  no "Manage journals", which would lose the form.
- A session whose instrument has left its journal keeps it. Its own list still
  offers it, marked "No longer in this journal". In the same way, a session with no
  instrument says "No instrument", also in a journal that has one, until it's given one.
- If the chosen journal was deleted on another device, the form goes back to the
  newest session's journal, and keeps everything else.
- **On phones** the list comes up from the bottom edge, within reach of a thumb, with
  the page dimmed behind it. On wider screens it opens at its button. Pressing
  outside it, Escape or Back closes it without changing anything, or pressing what's under it. It opens scrolled
  to the current choice, with the focus on it, and closing it returns the focus to
  the button.
- **The lists on Practice, History and Stats have no heading**, because the button already
  says what's chosen, and the list marks it. "Journals" and "Instruments" stay inside the
  list in Stats, to tell the two apart. A list opened from a field in a form is headed with
  the field's label.
- **Screen readers still hear what's being chosen**: the lists are "Choose a journal",
  "Choose an instrument" (on Practice with only one journal) and "Choose what to count". The
  buttons are "Journal: Viola", "Instrument: Flute" and "Stats for: Viola".
- **A name isn't said twice.** Beside a journal's name, its list has its only instrument, but
  not when that's also the journal's name, in any capitals.
- When there isn't room, the journal's name is cut short with an ellipsis and the
  instrument stays. The list has the whole name.

### Reading

- This is the History page. With one journal, that's its title. With more, the title is the
  choice: "All journals" or one of them. The times in the list are for the month on show, or for the year in the
  year view, or for what was found while searching.
- It opens on all of them, and the choice lasts until the app is reloaded. Choosing
  one here also makes Practice record into it. Choosing one there changes what's on show
  here only if that's a single journal, so "All journals" stays.
- The calendar, the total, the year view, the arrows and search all follow it.
- **The pencils keep one scale across all journals**, so the same length is the same
  time whichever is on show. The bars in the calendar do too, on theirs.
- With all shown, an entry says its journal, and its instrument if that journal has
  several. With one shown, it says only the instrument, and nothing if there's only
  one. An entry whose instrument isn't its journal's only one always says it. One with no
  instrument says nothing about that, because everything logged before journals has none.
- **Saving a session always lands on it.** If its journal isn't the one on show, the
  page changes to that journal.
- **Moving an entry** out of the journal on show takes it off the page, and a line in
  its place, in its day, says where it went, with a link. Anywhere else it would be off
  the screen. The page doesn't scroll, unless the line would be out of sight,
  also behind a phone's bottom bar.
  The calendar and the total change at once, but the day's heading and the month stay
  for as long as the line does, also with nothing left in them. It goes at the next
  press elsewhere on the page, and what was pressed stays where it is on the screen.
  If something else was opened while it was saving, so that its place isn't on show, the
  line is above the month instead.
- In an empty journal, "Go to Practice", "Add a past session" and "Add existing
  sessions" all start on that journal.

### Importing

- One choice, under the file and above the list, applies to everything ticked. The
  button names the journal, and so does the page when it's done, with a link that opens it.
- It's the field from the forms, called "Add them to", and starts on the last ones used.
  With one journal and several instruments it's called "Instrument", and nothing names the
  journal, because there's only one, and the link at the end is "Open History".
- It's the same for calendar and CSV files. Events already in any journal show as
  "Already added".

### Stats

- The choice is beside the title, because it's for the whole page. On wider screens its list
  lines up with the button's right edge, so it stays within the page's content. The years stay in
  their own section, and narrow what's already chosen.
- Its list has all journals, each journal, then each instrument, with all-time
  totals. An instrument is counted across journals. With one journal, the list
  has only the instruments, and the first choice is "Everything".
- "No instrument" is in the list when there are such sessions, so the instruments
  add up to the total.
- The choice lasts until the app is reloaded, and is separate from the one in History. The
  year being looked back at stays when the new choice has it.
- Where a journal and an instrument have the same name, the button adds which it is:
  "Viola · instrument".
- **Everything follows the choice except the streak**, which counts every journal and
  says "All journals together" when one is chosen. Today and this week on Practice
  always count every journal too.
- With only one journal, the streak says "All instruments together" instead.
- An instrument that's in a journal but has no sessions yet isn't listed. One that has
  left every journal is, after the others, because its sessions still have it.
- A journal with no sessions is "Empty" in the list. It has zeros and empty charts, as for someone new.

## Devices

What can control the timer besides the app, such as a shortcut for Siri. Each has a key.

- It's reached from the menu under the person's handle, between "Journals" and "Log out",
  and isn't in the main navigation, because it's for setting up.
- **The page says first what a device can do, and what it can't**: control the timer, but
  never read notes or past sessions. It uses the app's words, "pause" and "resume".
- The devices are rows divided by lines, oldest first, with what each can use and when it was
  last used, so a forgotten one can be spotted. With none, it says "Nothing is connected yet."
- **Adding one asks what it can use**, in words that say what it will see: "Only the timer", or "The
  timer, your totals and your journals". The first is chosen already, because it shows less. These
  are plain radio buttons, each with a line under it, because the words are too long for the
  buttons that choose a session type. It can't be changed later: remove the device and add it again.
- **Renaming and removing happen in the row.** Removing asks first, names the device and says
  that it stops working straight away. The focus goes to "Keep it".
- **A key is shown once**, in place of the form that made it, with "Copy" and a note that it
  can't be shown again. It stays until "Done" or until the page is left. "Copy" is a press of its
  own, because Safari doesn't copy after waiting for the server. If the browser refuses, the key is
  selected instead, to copy by hand.
- The key is the only text in a fixed-width font, on `--paper-shade`. It wraps, so that all of it
  can be seen.
- A line above the list says what was renamed or removed. After removing, the focus goes there,
  because the row is gone.

## Light and dark

Every colour that changes has a value for each. In dark mode the grounds become
deep yellow-brown and deep pink-brown, with the bright colour used for the text
on them. The pencil stays bright in both.

Text needs a contrast of at least 4.5 to 1 with what's behind it, and the edges
of fields 3 to 1. A button is known by its words, so its ground and its edge can be
softer than that. Check both themes when changing a colour.

## Words

Short and plain, in sentence case, with American spelling ("practicing"). A
button says what it does: "Start practicing", "Finish", "Save to journal".

## Changing the design

The owner decides changes to this guide. A change to the design updates this
file in the same PR: by the designer, or by the Developer when they pick the PR
up.
