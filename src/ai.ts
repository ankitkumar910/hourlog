import * as SecureStore from 'expo-secure-store';
import type { AiSettings } from './database';

export async function getApiKey(provider: AiSettings['provider']): Promise<string | null> {
  return SecureStore.getItemAsync(`hourlog_ai_key_${provider}`);
}

export async function setApiKey(provider: AiSettings['provider'], key: string): Promise<void> {
  if (!key.trim()) await SecureStore.deleteItemAsync(`hourlog_ai_key_${provider}`);
  else await SecureStore.setItemAsync(`hourlog_ai_key_${provider}`, key.trim());
}

function timeoutSignal(timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, cancel: () => clearTimeout(timeout) };
}

function geminiUrl(model: string, apiKey: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

export async function fetchAvailableModels(settings: AiSettings): Promise<string[]> {
  if (settings.provider === 'none') throw new Error('AI is disabled.');
  if (settings.provider === 'gemini') {
    const apiKey = await getApiKey('gemini');
    if (!apiKey) throw new Error('Enter your Gemini API key first.');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!response.ok) throw new Error(`Gemini model request failed (${response.status}).`);
    const data = await response.json() as { models?: Array<{ name?: string }> };
    return (data.models ?? [])
      .map((item) => item.name?.replace(/^models\//, '') ?? '')
      .filter((name) => name.toLowerCase().includes('gemini'));
  }

  const baseUrl = openAiBaseUrl(settings).replace(/\/$/, '');
  const apiKey = await getApiKey(settings.provider);
  const response = await fetch(`${baseUrl}/models`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
  });
  if (!response.ok) throw new Error(`Model request failed (${response.status}).`);
  const data = await response.json() as { data?: Array<{ id?: string }> };
  return (data.data ?? []).map((item) => item.id ?? '').filter(Boolean);
}

export function openAiBaseUrl(settings: AiSettings): string {
  if (settings.provider === 'pocketpal') return `http://127.0.0.1:${settings.pocketPort}/v1`;
  return settings.baseUrl.trim().replace(/\/$/, '');
}

export async function testConnection(settings: AiSettings): Promise<string> {
  if (settings.provider === 'none') return 'AI is disabled.';
  try {
    const models = await fetchAvailableModels(settings);
    if (settings.provider === 'pocketpal' && models.length === 0) {
      throw new Error('PocketPal server not reachable. Open PocketPal, make sure the server is running and the model is loaded, then try again.');
    }
    return models.length ? `Connected. ${models.length} model(s) available.` : 'Connected successfully.';
  } catch (error) {
    if (settings.provider === 'pocketpal') {
      const message = error instanceof Error ? error.message : '';
      if (message.startsWith('PocketPal') || message.includes('Network') || message.includes('fetch')) {
        throw new Error('PocketPal server not reachable. Open PocketPal, make sure the server is running and the model is loaded, then try again.');
      }
    }
    throw error;
  }
}

export async function generateAiText(
  settings: AiSettings,
  systemPrompt: string,
  userPrompt: string,
  onChunk?: (chunk: string) => void,
  externalSignal?: AbortSignal
): Promise<string> {
  if (settings.provider === 'none') throw new Error('AI is disabled.');
  const timeout = timeoutSignal(settings.provider === 'pocketpal' ? 120000 : 60000);
  const signal = externalSignal ?? timeout.signal;
  try {
    if (settings.provider === 'gemini') {
      const apiKey = await getApiKey('gemini');
      if (!apiKey) throw new Error('Enter your Gemini API key first.');
      if (!settings.model) throw new Error('Choose a Gemini model.');
      const response = await fetch(geminiUrl(settings.model, apiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: settings.temperature, maxOutputTokens: settings.maxTokens },
        }),
      });
      if (!response.ok) throw new Error(`Gemini request failed (${response.status}).`);
      const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
      onChunk?.(text);
      return text;
    }

    const baseUrl = openAiBaseUrl(settings);
    if (!baseUrl) throw new Error('Enter a server URL.');
    if (!settings.model) throw new Error('Choose a model.');
    const apiKey = await getApiKey(settings.provider);
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      signal,
      body: JSON.stringify({
        model: settings.model,
        temperature: settings.temperature,
        max_tokens: settings.maxTokens,
        stream: Boolean(onChunk),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!response.ok) throw new Error(`AI request failed (${response.status}).`);

    if (onChunk && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
          try {
            const json = JSON.parse(line.slice(6)) as { choices?: Array<{ delta?: { content?: string } }> };
            const piece = json.choices?.[0]?.delta?.content ?? '';
            if (piece) {
              fullText += piece;
              onChunk(piece);
            }
          } catch {}
        }
      }
      if (fullText) return fullText;
    }

    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content ?? '';
    onChunk?.(text);
    return text;
  } catch (error) {
    if (settings.provider === 'pocketpal' && (error instanceof Error) && (
      error.name === 'AbortError' || error.message.toLowerCase().includes('network') || error.message.toLowerCase().includes('fetch')
    )) {
      throw new Error('PocketPal server not reachable. Open PocketPal, make sure the server is running and the model is loaded, then try again.');
    }
    if (error instanceof Error && error.name === 'AbortError') throw new Error('The AI request timed out.');
    throw error;
  } finally {
    timeout.cancel();
  }
}
