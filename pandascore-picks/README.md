# pandascore-picks

Latest league/serie matches from PandaScore.

```bash
cp pandascore-picks/.env.example pandascore-picks/.env
# set PANDASCORE_TOKEN=

node pandascore-picks/show_latest.js 5319
node pandascore-picks/show_latest.js 20208   # auto-maps OpenDota BLAST → 5319
node pandascore-picks/show_latest.js --serie 11187
```

PandaScore league ids are **not** Steam/OpenDota ids.
