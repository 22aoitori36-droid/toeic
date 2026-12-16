import { renderSegmented } from './segview.js';
import { renderPart5 } from './part5.js';
import { renderPart6 } from './part6.js';
import { renderPart7 } from './part7.js';

export function renderReading(el, data, initial) {
  renderSegmented(el, data, {
    key: 'ui.reading', initial,
    parts: [
      { id: 'p5', hash: 'part5', label: 'Part 5', render: renderPart5 },
      { id: 'p6', hash: 'part6', label: 'Part 6', render: renderPart6 },
      { id: 'p7', hash: 'part7', label: 'Part 7', render: renderPart7 },
    ],
  });
}
