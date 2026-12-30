// The audio clock runs even while the browser suspends painting in a hidden tab.
// Keep at most one frame pending and retain the strongest sample in each channel.
export function createPlaybackDisplay(
  draw: (left: number, right: number) => void,
  request: (paint: () => void) => number,
  cancel: (frame: number) => void,
) {
  let frame: number | null = null;
  let left = 0, right = 0;

  function paint() {
    frame = null;
    const l = left, r = right;
    left = right = 0;
    draw(l, r);
  }

  return {
    update(l: number, r: number) {
      left = Math.max(left, l);
      right = Math.max(right, r);
      if (frame === null) frame = request(paint);
    },
    stop() {
      if (frame !== null) cancel(frame);
      frame = null;
      left = right = 0;
      // A paused or reset transport must be visible even before another frame.
      draw(0, 0);
    },
  };
}
