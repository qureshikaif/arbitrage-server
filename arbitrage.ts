import axios from "axios";
import { ethers } from "ethers";
import * as fs from "fs";
import { schedule } from "node-cron";
import ABI from "./abi/swap.json";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import "dotenv/config";

const PORT = process.env.PORT || 8080;
const app = express();
app.use(cors());
const server = createServer(app);

let result = [];

app.get("/getData", (req: express.Request, res: express.Response) => {
  res.json(result);
});

interface Dex {
  [key: string]: {
    pairContractAddress: string;
    priceUsd: string;
    priceQuote: string;
  };
}
interface PairData {
  pair: string;
  maxPrice: number;
  minPrice: number;
  maxSellPrice: number;
  minSellPrice: number;
  profit: number;
  profitSell: number;
  profitPercent: number;
  profitPercentSell: number;
  dexes: Dex[];
}
async function main() {
  const provider = new ethers.providers.JsonRpcProvider(
    "https://mainnet.infura.io/v3/acab19f561c047b1af6694f661a9c598"
  );
  const gasPrice = await provider.getGasPrice();
  const gasFees = ethers.utils.formatEther(gasPrice.mul(2));
  schedule("*/10 * * * * *", async () => {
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
    let pairArray: PairData[] = [];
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
        let pairData: PairData = {
          pair: `${pair.baseTokenSymbol}/${pair.quotoTokenSymbol}`,
          maxPrice: 0,
          minPrice: Infinity,
          maxSellPrice: 0,
          minSellPrice: Infinity,
          profit: 0,
          profitSell: 0,
          profitPercent: 0,
          profitPercentSell: 0,
          dexes: [] as Dex[],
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
          pairData.dexes.push({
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
        pairArray.push(pairData);
      }
    });
    checkArbitrageOpportunities(pairArray, gasFees, provider);
  });
}
async function checkArbitrageOpportunities(
  data: PairData[],
  gasFees: string,
  provider: ethers.providers.JsonRpcProvider
) {
  const wallet = new ethers.Wallet(
    "047bba3cf533aa00b3d6647f2157392848b42bbf0a5d4586c12277067f25de5f",
    provider
  );
  const contract = new ethers.Contract(
    "0x7DEb80ee4E517a6D29A7E9E9f3E3fC14D3f8b56d",
    ABI,
    wallet
  );
  result = [];
  const addedPairs = new Map();
  for (const pairData of data) {
    if (addedPairs.has(pairData.pair)) {
      continue;
    }
    const minDex = pairData.dexes.reduce((min, dex) =>
      parseFloat(dex[Object.keys(dex)[0]].priceUsd) <
      parseFloat(min[Object.keys(min)[0]].priceUsd)
        ? dex
        : min
    );
    const reversePairData = data.find(
      (d) => d.pair === pairData.pair.split("/").reverse().join("/")
    );
    if (!reversePairData) {
      console.log(`No data found for reverse pair of ${pairData.pair}`);
      continue;
    }
    const maxDex = reversePairData.dexes.reduce((max, dex) =>
      parseFloat(dex[Object.keys(dex)[0]].priceUsd) >
      parseFloat(max[Object.keys(max)[0]].priceUsd)
        ? dex
        : max
    );
    const profitDifference =
      parseFloat(maxDex[Object.keys(maxDex)[0]].priceUsd) -
      parseFloat(minDex[Object.keys(minDex)[0]].priceUsd) -
      parseFloat(gasFees);
    if (profitDifference > 0) {
      let pairResult = {
        pair: pairData.pair,
        profitDifference: profitDifference,
        buyFrom: {
          dex: Object.keys(minDex)[0],
          price: parseFloat(minDex[Object.keys(minDex)[0]].priceUsd),
        },
        sellOn: {
          dex: Object.keys(maxDex)[0],
          price: parseFloat(maxDex[Object.keys(maxDex)[0]].priceUsd),
        },
        dexPrices: [],
        lastUpdated: new Date().toISOString(),
      };
      const addedDexNames = new Set();
      for (const dex of pairData.dexes) {
        const dexName = Object.keys(dex)[0];
        if (!addedDexNames.has(dexName)) {
          pairResult.dexPrices.push({
            dex: dexName,
            price: parseFloat(dex[dexName].priceUsd),
          });
          addedDexNames.add(dexName);
        }
      }
      result.push(pairResult);
      addedPairs.set(pairData.pair, true);
    }
  }
  console.log(JSON.stringify(result, null, 2));
}
main().catch((err) => {
  console.log(err);
});
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
