/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, defineComponents, Types } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';

/** Walkabout minigolf hole state: strokes, best score and whether the ball is sunk. */
export const MiniGolf = createComponent(
  'MiniGolf',
  {
    strokes: { type: Types.Int32, default: 0 },
    best: { type: Types.Int32, default: 0 },
    sunk: { type: Types.Boolean, default: false },
  },
  'Walkabout minigolf hole state.',
);

export default defineComponents([...blockComponents, MiniGolf]);
