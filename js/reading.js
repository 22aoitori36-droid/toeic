import { renderSegmented } from './segview.js';
import { renderPart5 } from './part5.js';
import { renderPart6 } from './part6.js';
import { renderPart7 } from './part7.js';

export function renderReading(el, data) {
  renderSegmented(el, data, {
    key: 'ui.reading', initial: 'p5',
    parts: [
      { id: 'p5', label: 'Part 5', render: renderPart5 },
      { id: 'p6', label: 'Part 6', render: renderPart6 },
      { id: 'p7', label: 'Part 7', render: renderPart7 },
    ],
  });
}
