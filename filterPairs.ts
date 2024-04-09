import axios from "axios";
import * as fs from "fs";

async function main() {
  const pairs = JSON.parse(
    fs.readFileSync(process.cwd() + "/pairs.json", "utf8")
  );
  let tokens = [];
  let totalItems = 0;

  const {
    data: {
      data: { total, pageList },
    },
  } = await axios.get(
    "https://api.coinmarketcap.com/dexer/v3/platformpage/pair-pages?platform-id=25&dexer-id=&sort-field=txs24h&desc=true&page=1&pageSize=278"
  );

  tokens = pageList;
  totalItems = total;

  for (var i = 2; i <= Math.floor(totalItems / 278); i++) {
    const {
      data: {
        data: { pageList },
      },
    } = await axios.get(
      "https://api.coinmarketcap.com/dexer/v3/platformpage/pair-pages?platform-id=25&dexer-id=&sort-field=txs24h&desc=true&page=1&pageSize=278"
    );

    tokens = [...tokens, ...pageList];
  }
  let pairArray: any[] = [];
  pairs.forEach((pair: any) => {
    const matchingDexes = tokens.filter(
      (dex: any) =>
        dex.baseTokenSymbol === pair.baseTokenSymbol &&
        dex.quotoTokenSymbol === pair.quotoTokenSymbol
    );
    const reverseMatchingDexes = tokens.filter(
      (dex: any) =>
        dex.baseTokenSymbol === pair.quotoTokenSymbol &&
        dex.quotoTokenSymbol === pair.baseTokenSymbol
    );
    if (matchingDexes.length > 1 && reverseMatchingDexes.length) {
      let pairData = {
        pair: `${pair.baseTokenSymbol}/${pair.quotoTokenSymbol}`,
        maxPrice: 0,
        minPrice: Infinity,
        maxSellPrice: 0,
        minSellPrice: Infinity,
        profit: 0,
        profitSell: 0,
        profitPercent: 0,
        profitPercentSell: 0,
        dexes: [] as any[],
        reverseDexes: [] as any[],
        reversePair: `${pair.quotoTokenSymbol}/${pair.baseTokenSymbol}`,
      };

      matchingDexes.forEach((dex: any) => {
        pairData.dexes.push({
          [dex.dexerName]: {
            pairContractAddress: dex.pairContractAddress,
            priceUsd: dex.priceUsd,
            priceQuote: dex.priceQuote,
          },
        });

        const price = parseFloat(dex.priceUsd);
        if (price > pairData.maxPrice) {
          pairData.maxPrice = price;
        }
        if (price < pairData.minPrice) {
          pairData.minPrice = price;
        }
      });

      reverseMatchingDexes.forEach((dex: any) => {
        pairData.reverseDexes.push({
          [dex.dexerName]: {
            pairContractAddress: dex.pairContractAddress,
            priceUsd: dex.priceUsd,
            priceQuote: dex.priceQuote,
          },
        });

        const price = parseFloat(dex.priceUsd);
        if (price > pairData.maxSellPrice) {
          pairData.maxSellPrice = price;
        }
        if (price < pairData.minSellPrice) {
          pairData.minSellPrice = price;
        }
      });

      pairData.profit = pairData.maxPrice - pairData.minPrice;
      pairData.profitPercent = (pairData.profit / pairData.minPrice) * 100;

      pairData.profitSell = pairData.maxSellPrice - pairData.minSellPrice;
      pairData.profitPercentSell =
        (pairData.profit / pairData.minSellPrice) * 100;

      console.log(
        `Profit for ${pairData.pair}: ${
          pairData.profit
        } (${pairData.profitPercent.toFixed(4)}%)`
      );

      pairArray.push(pairData);
    }
  });

  fs.writeFileSync(
    process.cwd() + "/pairExists.json",
    JSON.stringify(pairArray, null, 2)
  );
}

main().catch((err) => {
  console.log(err);
});
