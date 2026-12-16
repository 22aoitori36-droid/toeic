import { renderSegmented } from './segview.js';
import { renderPart1 } from './part1.js';
import { renderPart3, renderPart4 } from './part34.js';
import { renderListening } from './listening.js';

export function renderListeningTab(el, data, initial) {
  renderSegmented(el, data, {
    key: 'ui.listening',
    initial,
    parts: [
      { id: 'p1', hash: 'part1', label: 'Part 1', render: renderPart1 },
      { id: 'p2', hash: 'part2', label: 'Part 2', render: renderListening },
      { id: 'p3', hash: 'part3', label: 'Part 3', render: renderPart3 },
      { id: 'p4', hash: 'part4', label: 'Part 4', render: renderPart4 },
    ],
  });
}
