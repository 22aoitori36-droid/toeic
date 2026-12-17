import { getSettings } from './storage.js';

const theme = getSettings().theme;
if (theme && theme !== 'auto') document.documentElement.dataset.theme = theme;
