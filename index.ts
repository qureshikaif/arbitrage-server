import axios from "axios";
import * as fs from "fs";

async function getData() {
  const pageSize = 278;
  let pageList: any[] = [];
  let currentPage = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    try {
      const response = await axios.get(
        `https://api.coinmarketcap.com/dexer/v3/platformpage/pair-pages?platform-id=25&dexer-id=&sort-field=txs24h&desc=true&page=${currentPage}&pageSize=${pageSize}`
      );

      pageList.push(...response.data.data.pageList);
      hasNextPage = response.data.data.hasNextPage;
      currentPage++;
    } catch (error) {
      console.error("Error fetching data:", error);
      break;
    }
  }

  return pageList;
}

getData()
  .then((data) => {
    console.log(data);
    console.log("Length", data.length);

    const pairs = data.map((pair: any) => ({
      baseTokenSymbol: pair.baseTokenSymbol,
      quotoTokenSymbol: pair.quotoTokenSymbol,
      pairContractAddress: pair.pairContractAddress,
    }));

    const uniquePairs = Array.from(
      pairs
        .reduce(
          (map, obj) =>
            map.set(obj.baseTokenSymbol + obj.quotoTokenSymbol, obj),
          new Map()
        )
        .values()
    );

    const jsonData = JSON.stringify(uniquePairs, null, 2);
    fs.writeFileSync(process.cwd() + "/uniquePairs.json", jsonData);
    console.log("Data saved to uniquePairs.json");
  })
  .catch((error) => {
    console.error("Error:", error);
  });
