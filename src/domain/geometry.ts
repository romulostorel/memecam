export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/**
 * The largest rectangle with the content's aspect ratio that fits inside the
 * frame, centred. Whole pixels, so the bars on both sides stay crisp.
 */
export function containRect(content: Size, frame: Size): Rect {
  const scale = Math.min(frame.width / content.width, frame.height / content.height);
  const width = Math.max(1, Math.min(frame.width, Math.round(content.width * scale)));
  const height = Math.max(1, Math.min(frame.height, Math.round(content.height * scale)));
  return {
    x: Math.floor((frame.width - width) / 2),
    y: Math.floor((frame.height - height) / 2),
    width,
    height,
  };
}

/** Shrinks a size to fit inside `max`, keeping its aspect ratio. Never enlarges. */
export function fitWithin(size: Size, max: Size): Size {
  const scale = Math.min(1, max.width / size.width, max.height / size.height);
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}
