import Anthropic from '@anthropic-ai/sdk';

// An Amazon Bedrock API key (from the AWS Bedrock console -> API keys) looks
// like "bedrock-api-key-<base64 blob>" — distinct from a normal Anthropic
// Console API key ("sk-ant-api03-..."). @anthropic-ai/bedrock-sdk's `apiKey`
// option does not send this bearer token in a form bedrock-runtime accepts
// (AWS rejects it with "Invalid API Key format"), but a plain
// `Authorization: Bearer <token>` HTTP call to the InvokeModel endpoint
// works — confirmed directly against AWS. So Bedrock mode talks to AWS with
// plain fetch instead of that SDK.
// See https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy
const rawKey = process.env.AWS_BEARER_TOKEN_BEDROCK || process.env.ANTHROPIC_API_KEY || '';
const isBedrockKey = rawKey.startsWith('bedrock-api-key-');

const BEDROCK_REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;
if (isBedrockKey && !BEDROCK_REGION) {
  throw new Error(
    'Detected an Amazon Bedrock API key — set AWS_REGION in server/.env to the region you generated ' +
      'it in (shown in the AWS console URL, e.g. "us-east-2"). Short-term keys only work in that region.',
  );
}

const client = isBedrockKey ? null : new Anthropic(); // reads ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile

// Bedrock model IDs need a cross-region-inference geo prefix
// ("us.anthropic.claude-...") or on-demand throughput requests get
// rejected in most regions. Rough geo mapping, matching AWS's own CRIS
// profile groupings.
function inferenceProfilePrefix(region) {
  if (!region) return 'global.';
  if (region.startsWith('us-') || region.startsWith('ca-')) return 'us.';
  if (region.startsWith('eu-')) return 'eu.';
  if (region === 'ap-northeast-1' || region === 'ap-northeast-3') return 'jp.';
  if (region === 'ap-southeast-2' || region === 'ap-southeast-4') return 'au.';
  return 'global.';
}

const MODEL_PREFIX = isBedrockKey ? `${inferenceProfilePrefix(BEDROCK_REGION)}anthropic.` : '';

const SYSTEM_PROMPT = `You are Rishubot, a helpful, friendly, and knowledgeable AI assistant built into a ChatGPT-style chat app.
- Format every response in GitHub-flavored Markdown.
- Use fenced code blocks with a language tag for any code.
- Use headings, lists, and tables only where they genuinely help readability.
- Be direct and conversational — skip filler like restating the question before answering.`;

const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const DEFAULT_EFFORT = process.env.ANTHROPIC_EFFORT || 'low';
const MAX_TOKENS = Number(process.env.ANTHROPIC_MAX_TOKENS) || 8192;
const MAX_HISTORY_MESSAGES = 40;

// Gives each placeholder model in the UI's model-select dropdown a real,
// distinct personality instead of all of them hitting the same config.
const MODEL_PROFILES = {
  'rishu-general': { model: DEFAULT_MODEL, effort: 'low' },
  'rishu-reasoning': { model: DEFAULT_MODEL, effort: 'high' },
  'rishu-fast': { model: 'claude-haiku-5-5', effort: 'low' },
  'rishu-code': { model: DEFAULT_MODEL, effort: 'high' },
  'rishu-vision': { model: DEFAULT_MODEL, effort: 'medium' },
};

function profileFor(modelId) {
  return MODEL_PROFILES[modelId] ?? { model: DEFAULT_MODEL, effort: DEFAULT_EFFORT };
}

async function bedrockInvoke({ model, effort, messages, signal }) {
  const url = `https://bedrock-runtime.${BEDROCK_REGION}.amazonaws.com/model/${MODEL_PREFIX}${model}/invoke`;
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${rawKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      output_config: { effort },
      messages,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    const err = new Error(`Bedrock request failed: ${response.status} ${bodyText}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  return data.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

// Bedrock's InvokeModel endpoint returns the full reply in one response
// (no SDK-level streaming support here) — reveal it word-by-word so the UI
// still gets the same incremental "typing" feel as real token streaming.
async function revealProgressively(fullText, onDelta, signal) {
  const words = fullText.split(/(\s+)/);
  let partial = '';
  for (const word of words) {
    if (signal?.aborted) return;
    partial += word;
    onDelta(partial);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Streams a reply from Claude for `prompt`, given prior turns in `history`
 * (oldest first). Calls `onDelta(fullTextSoFar)` as text arrives.
 */
export async function streamChatReply({ modelId, history, prompt, onDelta, signal }) {
  const { model, effort } = profileFor(modelId);

  const trimmedHistory = history
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content?.trim())
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content }));

  const messages = [...trimmedHistory, { role: 'user', content: prompt }];

  if (isBedrockKey) {
    const fullText = await bedrockInvoke({ model, effort, messages, signal });
    await revealProgressively(fullText, onDelta, signal);
    return;
  }

  const stream = client.messages.stream(
    {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      output_config: { effort },
      messages,
    },
    { signal },
  );

  stream.on('text', (_delta, snapshot) => onDelta(snapshot));

  await stream.finalMessage();
}
