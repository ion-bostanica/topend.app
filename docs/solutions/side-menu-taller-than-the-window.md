# Postmortem: a fifth menu item broke Settings and Working and cost in a low window

## Symptom

In wave 4 of the weigh-ins, goals and habits plan two tests of screens that wave had not
changed failed in windows 500 px high:

- Settings at 1400 px: a target row was 96 px high in place of 76.
- Working and cost at 1200 px: the panel covered the food names.

## Root cause

The wave added **Goals** to the menu. With five items the side menu is taller than 500 px,
and it had no overflow of its own, so the page grew with it and got a scrollbar. The
scrollbar took 15 px from the app's frame. The frame's width chooses the columns, so at
exactly 1200 and 1400 px each screen fell back to its narrower layout. The panel stands
outside the frame and kept the wide one.

## Fix

`.s1-side` in `web/css/kit.css` scrolls by itself. It is positioned too, so the hidden text
in its account button is cut off with it and cannot make the page longer.

## Lesson

Every part of the frame that can outgrow the window scrolls by itself. When a screen falls
back to a narrower layout at a column width, look for a scrollbar on the page first.

Enforced by: web/tests/layout.spec.js
