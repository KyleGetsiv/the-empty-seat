# Lane 48: the operator first in the map popup, and "Waymo" for "Waymo One"

Asked by Kyle on 2026-12-28.

## The popup

"When people click on dots, let's make the provider (Waymo, Zoox, etc) the big bold text, not the city."

On the landscape map the popup's first line is now the operator, bold and a size up. The city or cities are the line under it, then the status. The Waymo, Tesla and Zoox deep dive maps are not changed: each shows one operator, so the city is what tells one marker from another there.

## The name

"Let's also just say Waymo, not waymo one, throughout the website."

"Waymo One" was written in one place in the site's code, the landscape map's Waymo rows, which now read the program row like everything else. Every page reads the name from one place, the program row's display name. So this is a data change, made through the fix route:

- A new operation, `set_program_name`: the program by slug, the exact name it expects to find, the new name. It writes the display name and nothing else, and only while the row still holds the expected name. The slug is never touched, so `/operators/waymo-one` and every link stay as they are.
- The file `data/fixes/2026-12-28-waymo-name.json` holds the one fix.
- The seed script says "Waymo" too, so a re-seed does not undo it.

Not changed, on purpose: a source's own headline ("Waymo One is now open to everyone in San Francisco"), a company's quoted words, and any text Kyle wrote in Admin. Sentences stored in the database that use "Waymo One" as the product's name (a summary, a milestone) are not rewritten by this; none could be read from here.

The guard test that lists every write the fix script may make is widened by one entry, `operator_programs.update.display_name`, on the owner's instruction above.

After merge: run "Apply data fixes" on the file, first as a dry run, then with write. Pages pick the new name up within the hour.
