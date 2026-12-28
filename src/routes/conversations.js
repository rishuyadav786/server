import { Router } from 'express';
import { generateId } from '../id.js';
import {
  listConversations,
  getConversationWithMessages,
  upsertConversation,
  updateConversation,
  deleteConversation,
} from '../store.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    res.json(await listConversations());
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    let { conversation, messages } = await getConversationWithMessages(req.params.id);
    if (!conversation) {
      // The frontend may ask for a conversation it created locally before
      // the create request landed here — materialize it instead of 404ing.
      conversation = await upsertConversation({ id: req.params.id, title: 'New chat' });
      messages = [];
    }
    res.json({ conversation, messages });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, id } = req.body ?? {};
    const conversation = await upsertConversation({ id: id || generateId('conv'), title: title || 'New chat' });
    res.json(conversation);
  } catch (err) {
    next(err);
  }
});

router.post('/:id', async (req, res, next) => {
  try {
    const patch = req.body ?? {};
    let updated = await updateConversation(req.params.id, patch);
    if (!updated) {
      await upsertConversation({ id: req.params.id, title: patch.title });
      updated = await updateConversation(req.params.id, patch);
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await deleteConversation(req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
