import { describe, expect, it } from 'vitest';
import { containRect, fitWithin } from './geometry';

describe('containRect', () => {
  it.each([
    {
      name: 'pillarboxes a square image in a 4:3 frame',
      content: { width: 200, height: 200 },
      frame: { width: 640, height: 480 },
      expected: { x: 80, y: 0, width: 480, height: 480 },
    },
    {
      name: 'letterboxes a wide image in a 16:9 frame',
      content: { width: 2000, height: 500 },
      frame: { width: 1280, height: 720 },
      expected: { x: 0, y: 200, width: 1280, height: 320 },
    },
    {
      name: 'fills the frame when the aspect ratios match',
      content: { width: 1920, height: 1080 },
      frame: { width: 1280, height: 720 },
      expected: { x: 0, y: 0, width: 1280, height: 720 },
    },
    {
      name: 'enlarges a small image to fit the frame',
      content: { width: 64, height: 48 },
      frame: { width: 640, height: 480 },
      expected: { x: 0, y: 0, width: 640, height: 480 },
    },
    {
      name: 'keeps a sliver at least one pixel wide',
      content: { width: 1, height: 5000 },
      frame: { width: 640, height: 480 },
      expected: { x: 319, y: 0, width: 1, height: 480 },
    },
  ])('$name', ({ content, frame, expected }) => {
    expect(containRect(content, frame)).toEqual(expected);
  });
});

describe('fitWithin', () => {
  it.each([
    {
      name: 'shrinks a large landscape image',
      size: { width: 4000, height: 3000 },
      expected: { width: 960, height: 720 },
    },
    {
      name: 'shrinks a tall image by its height',
      size: { width: 1000, height: 4000 },
      expected: { width: 180, height: 720 },
    },
    {
      name: 'leaves a small image untouched',
      size: { width: 300, height: 200 },
      expected: { width: 300, height: 200 },
    },
  ])('$name', ({ size, expected }) => {
    expect(fitWithin(size, { width: 1280, height: 720 })).toEqual(expected);
  });
});
