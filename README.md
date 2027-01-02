# The Sundering Star

A six-book adventure path for [Star Wars Saga Edition on Foundry VTT](https://github.com/Wes-l-eye/Foundry-VTT-StarWars-SagaEdition),
for levels 1 to 20, set in the Old Sith Wars.

It has journals for the GM and a player's guide, battle maps with walls and lighting, ready-made characters and
creatures with portraits and tokens, items, tables, and original music and sound effects.

## Install

In Foundry v14, choose **Add-on Modules**, then **Install Module**, and paste this into the Manifest URL box. The
download is about 120 MB.

```
https://raw.githubusercontent.com/Wes-l-eye/sundering-star/main/module.json
```

## Start

1. Turn the module on in a world that uses the Star Wars Saga Edition system.
2. Follow the setup guide that opens. It imports the Player's Guide, the GM's Campaign Guide and Book 1, and finalizes
   their NPCs.
3. When you import a later book from the **Sundering Star: Adventures** compendium, say yes when it offers to finalize
   the NPCs (or run the **Sundering Star: Finalize NPCs** macro).

Each book is one journal with all of its pages in order, in the folder **The Sundering Star** of the Journal tab. If a
world still has the many small journals that versions before 1.7.0 made, import the books again; it offers to delete them.

Version 1.8.0 repainted all the battle maps, 1.8.1 repaired walls and doors on 19 of them, and 1.9.0 made the stairs,
ladders and lifts work. Version 1.10.0 painted the furnishings, filled sparse rooms and added a map of Gorra's throne room;
import Book 2 again to get that map and the stair to it. In 1.10.1 every NPC token has hit points of its own
and NPCs open on the SWSE system's short NPC sheet (SWSE 14.9.17 or later); for NPCs already in your world, run the
**Sundering Star: Finalize NPCs (force rebuild)** macro. Version 1.11.1 needs SWSE 14.10.1 or later. Maps you already imported show the new pictures by themselves, but keep their old walls and stairs
until you import the book again. That overwrites changes you made to the imported content.

## Tools for the GM

- **Setup guide.** When you first turn the module on in a world, a short guide opens for the GM. It imports the
  guides and Book 1, adds the music, finalizes the NPCs and sets up the table. Open it again from the module settings,
  the button at the top of the Journal tab, or the **Sundering Star: Setup Guide** macro.
- **Check buttons.** Every DC in the journals is a button. Press it to post the check to chat; players press Roll on
  the card and the SWSE check card shows the result against the DC. Alt-click rolls it at once for the selected tokens.
  The **Players see the DC** setting hides the DC and tells only the GM whether each roll beat it.
- **Read to chat** on boxed text posts it as narration, and **Show to players** on every illustration shows it to the
  table.
- **Stairs, ladders and lifts.** A token that steps on one is asked whether to go, then arrives at the other end, even on
  another map. A GM has to be logged in for a player to change maps. Routes the book bars are behind locked doors; right-click
  a door to unlock it. The journal lists them below each map.
- **A background between scenes.** When no scene is shown, the table shows a painting from the book you're running.
  Choose another, cycle through them, use your own picture or turn it off in the module settings.
- **Request a Check** macro: pick any skill and DC and post it to chat.

## Books (PDF)

The same books as the module's journals, as PDFs to read or print. The Player's Guide is for players. The rest are
for the GM and spoil the story.

- [Player's Guide](books/Players-Guide.pdf)
- [GM's Campaign Guide](books/0-GMs-Campaign-Guide.pdf)
- [Book 1: Gutter Stars](books/1-Gutter-Stars.pdf)
- [Book 2: The Relic Market](books/2-The-Relic-Market.pdf)
- [Book 3: The Enclave Heresy](books/3-The-Enclave-Heresy.pdf)
- [Book 4: The Witches of Dathomir](books/4-The-Witches-of-Dathomir.pdf)
- [Book 5: The Mandalore Gambit](books/5-The-Mandalore-Gambit.pdf)
- [Book 6: The Sundering Star](books/6-The-Sundering-Star.pdf)

## Credits

Unofficial, free fan work, not made or endorsed by Lucasfilm Ltd. or Disney. Star Wars is their trademark. The pictures
were made with AI image tools and the music with ACE-Step.
