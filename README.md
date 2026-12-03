# 🔥 Auction

Town auctions for Foundry VTT 13–14 and dnd5e: a poster with today's lots, a hall where NPC rivals bid on their own, and a desk where players consign their loot.

- **GM:** the gavel in the token controls (or `game.burnAuction.open()`) opens the ledger. Drop items, an item folder or a roll table on *Lots*, actors on *Rivals*. On the *Auction* tab, *place notice board* puts a board tile in the middle of the view; untick *On the board* for lots it should not show. Open the hall from the ledger or the poster.
- **Players:** click the notice board on the scene (or the gavel, or the chat button) to see the poster. *To the auction* takes a seat on the bench: while the hall is closed or the GM has not started a lot, the hall reads "Bidding starts soon". *Consign items* opens the desk. In the hall, bid with the planks; click a rival for Insight, Persuasion or Intimidation; click a companion to chip in. The round button with a down arrow leaves the hall; the seat stays until the auction ends.
- Everything secret (sealed lots, rivals' limits) lives in a GM-only file in `Data/burn-auction-secret`, not in the world.

Self-check: `node tools/selftest.mjs`.

Font: Alegreya, SIL Open Font License 1.1. Art: own renders. Gavel sound: "Wooden Gavel Hits" by Stefan021 (Freesound, CC0), see `assets/sounds/CREDITS.txt`.
