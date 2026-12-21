// Keep the opening pace independent of the result while the server processes the draw.
export function reelIndex(count, target, elapsed, duration) {
  if (count <= 1) return 0;
  const brakeAt = duration - 4000;
  const holdAt = duration - 1000;
  const stepMs = 100;
  if (elapsed < brakeAt || !Number.isInteger(target) || target < 0 || target >= count) {
    return Math.floor(elapsed / stepMs) % count;
  }
  if (elapsed >= holdAt) return target;

  const start = Math.floor(brakeAt / stepMs);
  const distance = (target - start % count + count) % count;
  // Choose whole turns plus the exact distance to the winning team.
  const ideal = (holdAt - brakeAt) / (2 * stepMs);
  const turns = Math.max(distance === 0 ? 1 : 0, Math.round((ideal - distance) / count));
  const steps = turns * count + distance;
  const progress = (elapsed - brakeAt) / (holdAt - brakeAt);
  return (start + Math.floor(steps * progress * (2 - progress))) % count;
}
