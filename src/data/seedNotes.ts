import { Note, WorkbenchDraft } from '../types/note';

const now = Date.now();
const day = 24 * 60 * 60 * 1000;

export function createSeedNotes(): Note[] {
  return [
    {
      id: '1',
      type: 'permanent',
      title: 'Architecture of a Thinking System (Structure Note)',
      content: `A Zettelkasten is not an archive for passive storage—it is an active **dialogue partner** built from atomic ideas connected by explicit reasoning.

### Core Threads in This Slip Box
- **Writing as Cognition:** Why prose clarifies half-formed intuitions — see [[1a]] and [[1a1]].
- **Productive Friction:** Why deliberate rewriting outperforms effortless highlighting — see [[1b]].
- **Spatial & Tactile Memory:** How physical metaphors anchor recall — see [[2a]].

Keep this index lean. Add branches when a theme accumulates more than four permanent slips.`,
      tags: ['index', 'zettelkasten', 'structure'],
      links: [
        { targetId: '1a', relationship: 'structure' },
        { targetId: '1b', relationship: 'structure' },
        { targetId: '2a', relationship: 'structure' },
      ],
      createdAt: now - 9 * day,
      updatedAt: now - 2 * day,
      status: 'active',
    },
    {
      id: '1a',
      type: 'permanent',
      title: 'Writing Is the Medium of Thought, Not Its Afterthought',
      content: `We rarely know what we truly think until we attempt to commit an argument to a single index card.

Translating a fleeting hunch into **clear, self-contained prose** exposes hidden leaps in logic. If an idea cannot survive without the surrounding chapter that inspired it, it has not yet been understood.

This aligns directly with Sönke Ahrens's observation in [[202612180915]] that writing is the core engine of inquiry rather than its final packaging step.`,
      tags: ['writing', 'cognition', 'synthesis'],
      links: [
        { targetId: '1b', relationship: 'supports' },
        { targetId: '202612180915', relationship: 'related' },
      ],
      createdAt: now - 8 * day,
      updatedAt: now - 3 * day,
      status: 'active',
    },
    {
      id: '1a1',
      type: 'permanent',
      title: 'Atomic Notes Multiply Combinatorial Serendipity',
      content: `Long documents lock ideas inside a single hierarchy. When an insight is separated onto its own slip, it becomes free to join unexpected neighborhoods.

- One card = **one distinct claim or mechanism**
- Links carry *argumentative direction* (support, tension, or structural grouping)
- Clusters emerge organically from the bottom up rather than from rigid folders

Over time, the value of the slip box grows non-linearly with the density of cross-disciplinary links rather than raw note count.`,
      tags: ['atomicity', 'linking', 'emergence'],
      links: [
        { targetId: '1a', relationship: 'supports' },
        { targetId: '1', relationship: 'related' },
      ],
      createdAt: now - 7 * day,
      updatedAt: now - 2 * day,
      status: 'active',
    },
    {
      id: '1b',
      type: 'permanent',
      title: 'Frictionless Capture Can Degrade Long-Term Synthesis',
      content: `Automated web clippers and one-click highlight syncs create an **illusion of competence**—the collector's fallacy.

When saving a passage costs zero mental effort, the inbox turns into a graveyard of unexamined quotes. A small amount of manual friction—rephrasing a source on a fresh card and deciding where it belongs—acts as a cognitive filter.

> Desirable difficulty during note-making pays dividends during essay drafting.

This directly challenges the premise explored in [[202612201430]].`,
      tags: ['friction', 'capture', 'cognition'],
      links: [
        { targetId: '202612201430', relationship: 'disagrees' },
        { targetId: '1a1', relationship: 'related' },
      ],
      createdAt: now - 6 * day,
      updatedAt: now - 1 * day,
      status: 'active',
    },
    {
      id: '2a',
      type: 'permanent',
      title: 'Spatial Memory Anchors Abstract Ideas',
      content: `Human recall evolved to remember **where** something sits in space—a yellow slip near the front of a drawer, or a dog-eared card flipped halfway through a Rolodex.

Flat infinite lists flatten spatial cues. By giving notes physical stock color, sequential Folgezettel neighbors, and tactile browsing metaphors, our visuospatial memory assists semantic search.

Grounded in Kirsh & Maglio's research on epistemic actions ([[202612191645]]).`,
      tags: ['spatial-memory', 'interfaces', 'analog'],
      links: [
        { targetId: '202612191645', relationship: 'supports' },
        { targetId: '1a', relationship: 'related' },
      ],
      createdAt: now - 5 * day,
      updatedAt: now - 1 * day,
      status: 'active',
    },
    {
      id: '202612180915',
      type: 'literature',
      title: 'Ahrens — The Slip-Box as a Communication Partner',
      content: `Ahrens distills Niklas Luhmann's 90,000-card workflow into three distinct note tiers:

1. **Fleeting notes:** Temporary reminders of thoughts during reading or conversation.
2. **Literature notes:** Brief paraphrases of a source with exact bibliographic metadata.
3. **Permanent notes:** Standalone arguments written for a future reader who has forgotten the original context.

Key takeaway: Never copy quotes verbatim without explaining *why* they matter to your current line of inquiry.`,
      source: 'Sönke Ahrens, How to Take Smart Notes (2017), Ch. 3, pp. 42–48',
      tags: ['ahrens', 'luhmann', 'methodology'],
      links: [
        { targetId: '1a', relationship: 'supports' },
        { targetId: '1a1', relationship: 'related' },
      ],
      createdAt: now - 8 * day,
      updatedAt: now - 4 * day,
      status: 'active',
    },
    {
      id: '202612191645',
      type: 'literature',
      title: 'Kirsh & Maglio — Epistemic Actions in Physical Space',
      content: `Distinguishes between *pragmatic actions* (moving closer to a physical goal) and **epistemic actions** (rearranging external artifacts to make computation and recognition easier for the brain).

Examples studied: Tetris players rotating pieces early to inspect fit, and writers laying index cards across a physical desk to spot narrative gaps.

Externalizing structure onto a workbench reduces working memory load dramatically.`,
      source: 'David Kirsh & Paul Maglio, Cognitive Science 18(4), 1994, pp. 513–549',
      tags: ['hci', 'epistemic-action', 'cognitive-science'],
      links: [{ targetId: '2a', relationship: 'supports' }],
      createdAt: now - 6 * day,
      updatedAt: now - 3 * day,
      status: 'active',
    },
    {
      id: '202612201430',
      type: 'fleeting',
      title: 'Why not auto-clip every highlight straight into the box?',
      content: `Thought while reading on the train: what if every Kindle highlight just synced straight into my permanent archive automatically?

Counter-question to test before distilling: would I ever revisit 400 raw quotes, or does forcing a manual rewrite separate signal from noise? Check tension with [[1b]].`,
      tags: ['inbox', 'capture', 'workflow'],
      links: [{ targetId: '1b', relationship: 'disagrees' }],
      createdAt: now - 2 * day,
      updatedAt: now - 2 * day,
      status: 'active',
    },
    {
      id: '202612211905',
      type: 'fleeting',
      title: 'Physical Rolodex resistance slows scanning in a good way',
      content: `Notice how flipping one card at a time on a Rolodex spindle feels completely different from skimming a 50-row spreadsheet.

You actually *read* the card in front of you instead of speed-scrolling past twenty titles. Might distill into a permanent note branching under [[2a]] (e.g. \`2a1\`).`,
      tags: ['inbox', 'rolodex', 'attention'],
      links: [{ targetId: '2a', relationship: 'related' }],
      createdAt: now - 1 * day,
      updatedAt: now - 12 * 60 * 60 * 1000,
      status: 'active',
    },
  ];
}

export function createSeedDraft(): WorkbenchDraft {
  return {
    title: 'Why Tactile Friction Improves Thinking',
    content: `## Working Thesis

Modern note-taking tools optimize for effortless capture, yet effortless capture rarely produces clear thinking. Pull a linked cluster from the left pane to weave supporting and dissenting cards into this draft.

### Opening Argument
- Start from [[1a]]: writing is the medium where raw intuitions are stress-tested.
- Contrast with [[1b]]: frictionless clipping creates an illusion of mastery.
`,
    focalNoteId: '1a',
    updatedAt: now - 6 * 60 * 60 * 1000,
  };
}
