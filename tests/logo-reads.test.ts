import { expect, it } from "vitest";
import { checkSigns } from "../src/core/pdf";
import { MemoryRepo, repo, setRepo } from "../src/core/repo";
import { getBrand, listBrands, saveLogo } from "../src/core/store";
import { buildSign } from "../src/core/batch";
import { seedSamples, tmpWorkspace, useNodeWorkspace } from "./helpers";

class Counting extends MemoryRepo {
  reads = 0;
  override getBlob(key: string) { this.reads++; return super.getBlob(key); }
}

it("looking brands up reads no logo, and a check reads each logo a couple of times, not once per brand per lookup", async () => {
  await useNodeWorkspace(tmpWorkspace("signsnip-reads-"));
  const before = repo(), r = new Counting();
  try {
    setRepo(r);
    const { brands, logos } = await seedSamples();
    r.setJson("brands", brands);
    for (const [id, png] of Object.entries(logos)) await saveLogo(id, png);
    r.reads = 0;
    expect(listBrands().every((b) => b.hasLogo)).toBe(true);
    expect(getBrand(brands[0]!.id)?.hasLogo).toBe(true);
    expect(r.reads).toBe(0);
    await checkSigns(listBrands().map((b) => buildSign({ brand: b.id, collection: "Harbor", percent: 50 })));
    expect(r.reads).toBeLessThanOrEqual(brands.length * 2);
  } finally { setRepo(before); }
});
