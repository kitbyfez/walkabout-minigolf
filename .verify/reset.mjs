// Emulator test helper: reset the hole via the minigolf debug hook.
export default async function run({ page, frame }) {
  const frames = [frame, page, ...page.frames()].filter(Boolean);
  for (const f of frames) {
    try {
      const has = await f.evaluate(() => Boolean(window.__iwsdkBlocks?.minigolf));
      if (!has) continue;
      await f.evaluate(() => window.__iwsdkBlocks.minigolf.reset());
      const state = await f.evaluate(() => window.__iwsdkBlocks.minigolf.state());
      return { reset: true, state };
    } catch {
      /* not the app frame */
    }
  }
  return { error: 'minigolf debug hook not found' };
}
