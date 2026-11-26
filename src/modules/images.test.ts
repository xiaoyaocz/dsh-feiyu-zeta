import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildImageGenerationRequestBody, resolveImageModelSpec } from '../shared/image-models.ts';
import { ImageManager } from './images.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const SAMPLE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('shared/image-models & modules/images', () => {
  it('builds valid ApiMart payloads for all 5 model families and aliases', () => {
    // 1. Nano Banana 2.1 official & ext
    const nb21 = buildImageGenerationRequestBody({
      model: 'gemini-nano-banana-2.1',
      prompt: 'cat',
      size: '16:9',
      resolution: '0.5K', // not supported by 2.1 -> clamped to 1K
      n: 3,
      officialFallback: true, // not supported on non-ext
    });
    expect(nb21).toEqual({
      model: 'gemini-nano-banana-2.1',
      prompt: 'cat',
      n: 3,
      size: '16:9',
      resolution: '1K',
    });

    const nb21Ext = buildImageGenerationRequestBody({
      model: 'gemini-nano-banana-2.1-ext',
      prompt: 'dog',
      size: '1:4',
      resolution: '4K',
      n: 4, // ext only supports 1
      officialFallback: true,
    });
    expect(nb21Ext).toEqual({
      model: 'gemini-nano-banana-2.1-ext',
      prompt: 'dog',
      n: 1,
      size: '1:4',
      resolution: '4K',
      official_fallback: true,
    });

    // 2. Gemini 3.1 Flash Lite (and alias nano-banana-2-lite)
    expect(resolveImageModelSpec('nano-banana-2-lite').id).toBe('gemini-3.1-flash-lite-image');
    const liteBody = buildImageGenerationRequestBody({
      model: 'nano-banana-2-lite',
      prompt: 'city',
      size: '16:9',
      resolution: '4K', // Lite only allows 1K
      googleSearch: true,
      officialFallback: true,
      n: 2,
    });
    expect(liteBody).toEqual({
      model: 'nano-banana-2-lite',
      prompt: 'city',
      n: 2,
      size: '16:9',
      resolution: '1K',
    });

    // 3. Gemini 3.1 Flash Image (preview & official)
    const flashPreview = buildImageGenerationRequestBody({
      model: 'gemini-3.1-flash-image-preview',
      prompt: 'landmark',
      resolution: '0.5K',
      googleSearch: true,
      googleImageSearch: true,
      officialFallback: true,
    });
    expect(flashPreview).toEqual({
      model: 'gemini-3.1-flash-image-preview',
      prompt: 'landmark',
      n: 1,
      size: 'auto',
      resolution: '0.5K',
      official_fallback: true,
      google_search: true,
      google_image_search: true,
    });

    const flashOfficial = buildImageGenerationRequestBody({
      model: 'gemini-3.1-flash-image-preview-official',
      prompt: 'landmark',
      officialFallback: true, // forbidden on -official
    });
    expect(flashOfficial.official_fallback).toBeUndefined();

    // 4. GPT-Image-2.6 Flare & Sunburst (PNG/JPEG compression, GIF, SVG)
    const gptJpeg = buildImageGenerationRequestBody({
      model: 'gpt-image-2.6-flare',
      prompt: 'nook',
      size: '1600x1200',
      resolution: '2K', // ignored when exact pixel size is set
      quality: 'high',
      outputFormat: 'jpeg',
      outputCompression: 90,
      background: 'transparent', // normalized to opaque on jpeg
      moderation: 'low',
      complexity: 'medium',
      n: 2,
    });
    expect(gptJpeg).toEqual({
      model: 'gpt-image-2.6-flare',
      prompt: 'nook',
      n: 2,
      output_format: 'jpeg',
      size: '1600x1200',
      quality: 'high',
      complexity: 'medium',
      background: 'opaque',
      moderation: 'low',
      output_compression: 90,
    });

    const gptGif = buildImageGenerationRequestBody({
      model: 'gpt-image-2.6-sunburst',
      prompt: 'wave',
      size: '16:9', // ratio converted to auto for GIF
      outputFormat: 'gif',
      frameCount: 12,
      frameDurationMs: 154,
    });
    expect(gptGif).toEqual({
      model: 'gpt-image-2.6-sunburst',
      prompt: 'wave',
      n: 1,
      output_format: 'gif',
      size: 'auto',
      frame_count: 12,
      frame_duration_ms: 150,
    });

    const gptSvg = buildImageGenerationRequestBody({
      model: 'gpt-image-2.6-flare',
      prompt: 'icon',
      size: '1:1',
      resolution: '1K',
      outputFormat: 'svg',
      n: 3, // forced to 1
      svgModel: 'gpt-5.4-mini',
      svgReasoningEffort: 'low',
    });
    expect(gptSvg).toEqual({
      model: 'gpt-image-2.6-flare',
      prompt: 'icon',
      n: 1,
      output_format: 'svg',
      size: '1:1',
      resolution: '1k',
      svg: {
        model: 'gpt-5.4-mini',
        reasoning: { effort: 'low' },
      },
    });

    // 5. GPT-Image-2.6 Ext
    const gptExt = buildImageGenerationRequestBody({
      model: 'gpt-image-2.6-ext',
      prompt: 'logo',
      version: 'sunburst',
      size: '1600x1200', // pixel size unsupported -> auto
      resolution: '2K',
      quality: 'high',
      outputFormat: 'svg',
      outputCompression: 80, // omitted
      background: 'transparent', // omitted
      moderation: 'low', // omitted
      imageUrls: ['https://example.com/ref.png'], // disallowed for SVG/GIF on ext
      n: 2, // clamped to 1
    });
    expect(gptExt).toEqual({
      model: 'gpt-image-2.6-ext',
      prompt: 'logo',
      n: 1,
      version: 'sunburst',
      output_format: 'svg',
      size: 'auto',
      resolution: '2k',
      quality: 'high',
    });
  });

  it('submits async ApiMart task, polls until completed, sends persona reference via image_urls, and handles failures & b64 fallback', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-img-test-'));
    tempDirs.push(dir);
    const refPath = join(dir, 'persona.png');
    writeFileSync(refPath, SAMPLE_PNG);

    const mgr = new ImageManager(dir);
    await mgr.init();

    // Case A: Async ApiMart polling with 2 output images + selfPortrait reference
    let pollCount = 0;
    let capturedBody: Record<string, unknown> | undefined;
    const asyncResult = await mgr.generate({
      apiKey: 'test-key',
      baseUrl: 'https://api.apimart.ai',
      model: 'gpt-image-2.6-ext',
      version: 'sunburst',
      prompt: '在海边喝果汁',
      size: '16:9',
      resolution: '2K',
      quality: 'high',
      selfPortrait: true,
      personaPhoto: { filePath: refPath, mediaType: 'image/png', description: '蓝发少女' },
      pollIntervalMs: 500,
      maxWaitMs: 30_000,
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (u.endsWith('/v1/images/generations')) {
          capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ code: 200, data: [{ status: 'submitted', task_id: 'task_abc' }] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (u.endsWith('/v1/tasks/task_abc')) {
          pollCount += 1;
          if (pollCount === 1) {
            return new Response(JSON.stringify({ code: 200, data: { id: 'task_abc', status: 'processing', progress: 40 } }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          return new Response(
            JSON.stringify({
              code: 200,
              data: {
                id: 'task_abc',
                status: 'completed',
                result: {
                  images: [{ url: ['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png'] }],
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (u === 'https://cdn.example.com/1.png' || u === 'https://cdn.example.com/2.png') {
          return new Response(SAMPLE_PNG, { status: 200, headers: { 'content-type': 'image/png' } });
        }
        return new Response('not found', { status: 404 });
      },
    });

    expect(pollCount).toBe(2);
    expect(capturedBody?.model).toBe('gpt-image-2.6-ext');
    expect(capturedBody?.version).toBe('sunburst');
    expect(capturedBody?.resolution).toBe('2k');
    expect(Array.isArray(capturedBody?.image_urls)).toBe(true);
    expect(String((capturedBody?.image_urls as string[])[0])).toMatch(/^data:image\/png;base64,/);
    expect(asyncResult.taskId).toBe('task_abc');
    expect(asyncResult.items).toHaveLength(2);

    // Case B: SVG output saves .svg file
    const svgResult = await mgr.generate({
      apiKey: 'test-key',
      baseUrl: 'https://api.apimart.ai',
      model: 'gpt-image-2.6-flare',
      prompt: 'simple icon',
      outputFormat: 'svg',
      svgModel: 'gpt-5.4-mini',
      pollIntervalMs: 500,
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.endsWith('/v1/images/generations')) {
          return new Response(JSON.stringify({ data: [{ task_id: 'task_svg' }] }), { status: 200 });
        }
        if (u.endsWith('/v1/tasks/task_svg')) {
          return new Response(
            JSON.stringify({ status: 'completed', result: { images: [{ url: ['https://cdn.example.com/icon.svg'] }] } }),
            { status: 200 },
          );
        }
        return new Response('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>', {
          status: 200,
          headers: { 'content-type': 'image/svg+xml' },
        });
      },
    });
    expect(svgResult.fileName.endsWith('.svg')).toBe(true);
    expect(readFileSync(svgResult.filePath, 'utf8')).toContain('<svg');

    // Case C: Failed async task propagates error message
    await expect(
      mgr.generate({
        apiKey: 'test-key',
        baseUrl: 'https://api.apimart.ai',
        model: 'gemini-nano-banana-2.1-ext',
        prompt: 'bad',
        fetchImpl: async (url) => {
          if (String(url).endsWith('/v1/images/generations')) {
            return new Response(JSON.stringify({ data: [{ task_id: 'task_fail' }] }), { status: 200 });
          }
          return new Response(
            JSON.stringify({ data: { status: 'failed', error: { message: '内容安全拦截' } } }),
            { status: 200 },
          );
        },
      }),
    ).rejects.toThrow(/内容安全拦截/);

    // Case D: Synchronous OpenAI-style b64_json fallback
    const syncRes = await mgr.generate({
      apiKey: 'test-key',
      baseUrl: 'https://api.apimart.ai',
      model: 'gemini-nano-banana-2.1',
      prompt: 'sync',
      fetchImpl: async () =>
        new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(SAMPLE_PNG).toString('base64') }] }), { status: 200 }),
    });
    expect(syncRes.fileName.endsWith('.png')).toBe(true);
  });
});
