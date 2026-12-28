import { Router } from 'express';
import { generateId } from '../id.js';
import { upsertConversation, appendMessage, getMessages } from '../store.js';
import { streamChatReply } from '../claude.js';

const router = Router();

function friendlyErrorMessage(err) {
  const status = err?.status;
  if (status === 401) {
    return 'The backend is missing a valid Anthropic API key. Set ANTHROPIC_API_KEY in server/.env and restart the server.';
  }
  if (status === 429) {
    return 'Rate limited by the Anthropic API — please wait a moment and try again.';
  }
  return `Sorry, something went wrong talking to Claude: ${err?.message ?? 'unknown error'}`;
}

// Matches the NDJSON contract AgentService.streamMessage expects:
// one `{"blocks": ResponseBlock[]}` line per update, where `blocks` is the
// *full* current set (not a diff) — see ChatStore.beginAssistantReply.
router.post('/stream', async (req, res) => {
  const { conversationId, prompt, modelId } = req.body ?? {};
  if (!conversationId || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'conversationId and prompt are required' });
    return;
  }

  try {
    await upsertConversation({ id: conversationId });
    const history = await getMessages(conversationId);

    await appendMessage(conversationId, {
      id: generateId('msg'),
      conversationId,
      role: 'user',
      content: prompt,
      attachments: [],
      createdAt: Date.now(),
      status: 'complete',
    });

    res.setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders?.();

    let accumulated = '';
    let settled = false;
    const controller = new AbortController();

    req.on('close', () => {
      if (!settled) controller.abort();
    });

    const sendSnapshot = (text) => {
      accumulated = text;
      res.write(JSON.stringify({ blocks: [{ type: 'text', markdown: accumulated }] }) + '\n');
    };

    const finish = async (status) => {
      if (settled) return;
      settled = true;
      await appendMessage(conversationId, {
        id: generateId('msg'),
        conversationId,
        role: 'assistant',
        content: accumulated,
        attachments: [],
        blocks: [{ type: 'text', markdown: accumulated }],
        createdAt: Date.now(),
        status,
        modelId,
      });
      res.end();
    };

    try {
      await streamChatReply({
        modelId,
        history,
        prompt,
        signal: controller.signal,
        onDelta: sendSnapshot,
      });
      await finish('complete');
    } catch (err) {
      if (controller.signal.aborted) {
        await finish('stopped');
        return;
      }
      console.error('[chat/stream] Claude request failed:', err);
      sendSnapshot(accumulated || friendlyErrorMessage(err));
      await finish('error');
    }
  } catch (err) {
    console.error('[chat/stream] unexpected failure:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    } else {
      res.end();
    }
  }
});

export default router;
