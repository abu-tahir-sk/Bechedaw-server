/**
 * Downloads the curated photography used by Bechedaw.com into
 * client/public/images so the deployed site never depends on a third-party CDN.
 *   npm run images
 */
import fs from "node:fs/promises";
import path from "node:path";

const OUT_ROOT = path.resolve(process.cwd(), "..", "client", "public", "images");

const MANIFEST: Record<string, string> = {
  // hero + editorial
  "hero.jpg": "1571068316344-75bc76f77890",
  "about.jpg": "1567016432779-094069958ea5",

  // category covers
  "categories/electronics.jpg": "1595428774223-ef52624120d2",
  "categories/furniture.jpg": "1615529182904-14819c35db37",
  "categories/vehicles.jpg": "1449824913935-59a10b8d2000",
  "categories/books.jpg": "1578500494198-246f612d3b3d",
  "categories/fashion.jpg": "1523381210434-271e8be1f52b",
  "categories/home-appliances.jpg": "1484154218962-a197022b5858",
  "categories/sports-outdoors.jpg": "1549298916-b41d501d3772",
  "categories/kids-toys.jpg": "1546868871-7041f2a55e12",

  // listings
  "products/iphone-13-pro.jpg": "1511707171634-5f897ff02aa9",
  "products/iphone-13-pro-2.jpg": "1585790050230-5dd28404ccb9",
  "products/macbook-air-m2.jpg": "1517336714731-489689fd1ca8",
  "products/macbook-air-m2-2.jpg": "1496181133206-80ce9b88a853",
  "products/sofa-grey.jpg": "1555041469-a586c61ea9bc",
  "products/sofa-grey-2.jpg": "1493663284031-b7e3aefcae8e",
  "products/mountain-bike.jpg": "1503602642458-232111445657",
  "products/smart-tv.jpg": "1531297484001-80022131f5a1",
  "products/smart-tv-2.jpg": "1593642632823-8f785ba67e45",
  "products/math-books.jpg": "1544716278-ca5e3f4abd8c",
  "products/math-books-2.jpg": "1512820790803-83ca734da794",
  "products/nike-shoes.jpg": "1542291026-7eec264c27ff",
  "products/nike-shoes-2.jpg": "1560769629-975ec94e6a86",
  "products/sony-headphones.jpg": "1505740420928-5e560c06d30e",
  "products/sony-headphones-2.jpg": "1484704849700-f032a568e944",
  "products/washing-machine.jpg": "1616486338812-3dadae4b4ace",
  "products/canon-camera.jpg": "1526170375885-4d8ecf77b99f",
  "products/leather-sofa.jpg": "1550581190-9c1c48d21d6c",
  "products/kids-blocks.jpg": "1558618666-fcd25c85cd64",
  "products/calculator.jpg": "1533050487297-09b450131914",
  "products/instax-camera.jpg": "1526406915894-7bcd65f60845",
  "products/leather-bag.jpg": "1600185365483-26d7a4cc7519",
  "products/hp-laptop.jpg": "1571068316344-75bc76f77890",
};

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function download(rel: string, id: string): Promise<boolean> {
  const dest = path.join(OUT_ROOT, rel);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const url = `https://images.unsplash.com/photo-${id}?w=1200&q=80&auto=format&fit=crop`;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 3000) throw new Error("suspiciously small payload");
      await fs.writeFile(dest, buf);
      console.log(`✅ ${rel} (${(buf.length / 1024).toFixed(0)} KB)`);
      return true;
    } catch (err) {
      if (attempt === 4) {
        console.log(`❌ ${rel} — ${(err as Error).message}`);
        return false;
      }
      await new Promise((r) => setTimeout(r, attempt * 4000));
    }
  }
  return false;
}

let ok = 0;
let failed = 0;
for (const [rel, id] of Object.entries(MANIFEST)) {
  const done = await download(rel, id);
  done ? ok++ : failed++;
}
console.log(`\nDone: ${ok} downloaded, ${failed} failed → ${OUT_ROOT}`);
