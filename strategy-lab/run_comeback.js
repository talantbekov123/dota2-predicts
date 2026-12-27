const { runComebackScan } = require("./comeback");

runComebackScan({
  limit: 50,
  onProgress(progress) {
    const extra =
      progress.current && progress.total ? ` (${progress.current}/${progress.total})` : "";
    console.log(`${progress.phase}${extra}: ${progress.message}`);
  },
})
  .then((result) => {
    const s = result.summary;
    console.log("\nPinnacle comeback scan");
    console.log(`fixtures checked: ${s.scanned}`);
    console.log(`valid favorites <= ${s.favoriteMax}: ${s.favorites135}`);
    console.log(
      `favorite win rate: ${s.favoriteWins}/${s.favoriteWins + s.favoriteLosses}` +
        (s.favoriteWinRate != null ? ` (${(s.favoriteWinRate * 100).toFixed(1)}%)` : "")
    );
    console.log(`drifted to ${s.driftMin}+: ${s.driftedTo2}`);
    console.log(
      `favorite still won after drift: ${s.driftWins}/${s.driftWins + s.driftLosses}` +
        (s.comebackWinRate != null ? ` (${(s.comebackWinRate * 100).toFixed(1)}%)` : "")
    );
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
