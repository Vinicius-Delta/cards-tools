import { resolveTimelineSpec } from '../src/cards';
import { DEMO_DECK } from '../src/demo/demo-deck';
import { buildTimeline } from '../src/engine/timeline';
import { computeLayout } from '../src/engine/layout';
const tl = buildTimeline(resolveTimelineSpec(DEMO_DECK), computeLayout(9 / 16));
console.log('duration', tl.duration.toFixed(2));
tl.revealAt.forEach((r, i) => console.log(i, DEMO_DECK.cards[i].type, 'reveal', r.toFixed(2)));
