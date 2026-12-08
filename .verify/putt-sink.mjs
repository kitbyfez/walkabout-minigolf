// Emulator test helper: call the minigolf debug hook to putt at power 2.5,
// then report game state before/after the ball settles.
export default async function run({ page, frame }) {
  const frames = [frame, page, ...page.frames()].filter(Boolean);
  let target = null;
  for (const f of frames) {
    try {
      const has = await f.evaluate(() => Boolean(window.__iwsdkBlocks?.minigolf));
      if (has) {
        target = f;
        break;
      }
    } catch {
      /* not the app frame */
    }
  }
  if (!target) return { error: 'minigolf debug hook not found in any frame' };
  const before = await target.evaluate(() => window.__iwsdkBlocks.minigolf.state());
  await target.evaluate(() => window.__iwsdkBlocks.minigolf.putt(2.5));
  await new Promise((r) => setTimeout(r, 8000));
  const after = await target.evaluate(() => window.__iwsdkBlocks.minigolf.state());
  return { before, after };
}
