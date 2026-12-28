import { Router } from 'express';

const router = Router();

// Mirrors src/app/core/models/agent.model.ts's PLACEHOLDER_MODELS shape so
// the Explore/model-select UI keeps working unchanged against a real backend.
// The actual Claude model + effort for each of these lives in src/claude.js.
const MODELS = [
  {
    id: 'rishu-general',
    name: 'Rishu General',
    category: 'general',
    description: 'Balanced model for everyday conversation and tasks.',
    contextWindow: 1000000,
  },
  {
    id: 'rishu-reasoning',
    name: 'Rishu Reasoning',
    category: 'reasoning',
    description: 'Slower, deliberate model tuned for complex multi-step problems.',
    contextWindow: 1000000,
  },
  {
    id: 'rishu-fast',
    name: 'Rishu Fast',
    category: 'fast',
    description: 'Low-latency model for quick answers and drafts.',
    contextWindow: 1000000,
  },
  {
    id: 'rishu-code',
    name: 'Rishu Code',
    category: 'coding',
    description: 'Specialized for code generation, review, and debugging.',
    contextWindow: 1000000,
  },
  {
    id: 'rishu-vision',
    name: 'Rishu Vision',
    category: 'vision',
    description: 'Understands images and diagrams alongside text.',
    contextWindow: 1000000,
  },
];

router.get('/', (_req, res) => res.json(MODELS));

export default router;
