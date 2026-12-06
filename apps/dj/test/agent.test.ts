import { describe, expect, it, vi } from "vitest";
import { DjAgent } from "../src/aiDj.ts";
import { cachedRun, normalizeInstruction, saveRun, sounds } from "../src/sounds.ts";

function fakeSong() {
  return {
    queue: vi.fn(),
    applyNow: vi.fn(),
    state: () => ({ genre: "house", bpm: 124, keyName: "C", section: { kind: "drop" }, macro: {}, cycle: null, recentChords: [] }),
  };
}

describe("instruction cache", () => {
  it("normalizes spacing, punctuation and width", () => {
    expect(normalizeInstruction("ガムランっぽい 音を、作って！")).toBe(normalizeInstruction("ガムランっぽい音を作って"));
    expect(normalizeInstruction("ＡＢＣ")).toBe("abc");
  });

  it("replays a cached run without calling the AI", async () => {
    const recipe = { name: "テスト金属", slot: "perc", duration: 0.3, baseHz: 300, layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0.1 }, { ratio: 2.76, amp: 0.5, decay: 0.05 }] }] };
    saveRun("金属の音を作って", {
      calls: [
        { name: "create_sound", input: { recipe } },
        { name: "plan_sections", input: { sections: [{ section: "build", bars: 8 }, { section: "drop", bars: 16 }] } },
      ],
      reply: "作りました",
    });
    expect(cachedRun("金属の 音を 作って")).not.toBeNull();
    const song = fakeSong();
    const assign = vi.fn();
    const agent = new DjAgent(song as never, { assign });
    const r = await agent.run("金属の音を作って");
    expect(r.fromCache).toBe(true);
    expect(r.usage).toBeNull();
    expect(assign).toHaveBeenCalledWith("perc", expect.objectContaining({ recipe: expect.objectContaining({ name: "テスト金属" }) }));
    expect(song.queue).toHaveBeenCalledTimes(1);
    expect(song.queue.mock.calls[0]).toHaveLength(2);
    expect(sounds().some((s) => s.recipe.name === "テスト金属")).toBe(true);
    expect(agent.total.cacheHits).toBe(1);
    expect(agent.total.calls).toBe(0);
  });

  it("without AI and without cache, reports unavailable", async () => {
    const agent = new DjAgent(fakeSong() as never, { assign: vi.fn() });
    await expect(agent.run("まだ言ったことのない指示")).rejects.toMatchObject({ code: "unavailable" });
  });
});
