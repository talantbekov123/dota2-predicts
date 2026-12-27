# telegram-picks

Set Radiant/Dire hero picks from a Telegram chat. Saved to `picks.json` for other scripts.

```bash
# token already in .env (or copy from .env.example)
node telegram-picks/bot.js
```

In Telegram (open your bot → Start):

```
/radiant Brewmaster, Grimstroke, Tiny, Ancient Apparition, Clinkz
/dire Slark, Witch Doctor, Dragon Knight, Beastmaster, Weaver
/note 1win vs PARIVISION game 2
/picks
```

Or:

```
/set
```

then:

```
Radiant: Brewmaster, Grimstroke, Tiny, AA, Clinkz
Dire: Slark, WD, DK, Beast, Weaver
```

Read picks from disk:

```bash
node telegram-picks/show_picks.js
```

Optional lock to one chat: send `/chatid`, put that value in `.env` as `TELEGRAM_CHAT_ID=...`.

**Security:** if the bot token was pasted in chat, revoke/regenerate it in @BotFather.
