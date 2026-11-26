export type ImageModelFamily =
  | 'nano-banana-2.1'
  | 'gemini-flash-lite'
  | 'gemini-flash'
  | 'gpt-image-2.6'
  | 'gpt-image-2.6-ext'
  | 'custom';

export type ImageResolution = '0.5K' | '1K' | '2K' | '4K';
export type ImageQuality = 'auto' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ImageOutputFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'svg';
export type ImageBackground = 'auto' | 'opaque' | 'transparent';
export type ImageModeration = 'low' | 'auto';
export type ImageComplexity = '' | 'low' | 'medium' | 'high';
export type ImageGptVersion = 'flare' | 'sunburst';
export type ImageSvgReasoningEffort = '' | 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ImageModelSpec {
  id: string;
  label: string;
  group: string;
  family: ImageModelFamily;
  description: string;
  aliases?: readonly string[];
  sizes: readonly string[];
  allowExactPixelSize: boolean;
  resolutions: readonly ImageResolution[];
  lowercaseResolution: boolean;
  maxN: number;
  supportsOfficialFallback: boolean;
  supportsGoogleSearch: boolean;
  supportsVersion: boolean;
  supportsQuality: boolean;
  supportsOutputFormat: boolean;
  supportsOutputCompression: boolean;
  supportsBackground: boolean;
  supportsModeration: boolean;
  supportsComplexity: boolean;
  supportsGifParams: boolean;
  supportsSvgParams: boolean;
  svgModelRequired: boolean;
  gifAndSvgDisallowRefs: boolean;
}

const GEMINI_ALL_RATIOS = [
  'auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '1:4', '4:1', '1:8', '8:1',
] as const;

const GEMINI_LITE_RATIOS = [
  'auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '5:4', '4:5', '21:9',
] as const;

const GPT_26_RATIOS = [
  'auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5', '16:9', '9:16', '2:1', '1:2', '21:9', '9:21', '3:1', '1:3',
] as const;

const GPT_26_EXT_RATIOS = [
  'auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5', '16:9', '9:16', '21:9',
] as const;

export const IMAGE_MODEL_SPECS: readonly ImageModelSpec[] = [
  {
    id: 'gemini-nano-banana-2.1',
    label: 'Nano Banana 2.1（官方版·按 token）',
    group: 'Gemini Nano Banana 2.1',
    family: 'nano-banana-2.1',
    description: '支持 1K/2K/4K、14 种比例、1-4 张输出与参考图编辑',
    sizes: GEMINI_ALL_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['1K', '2K', '4K'],
    lowercaseResolution: false,
    maxN: 4,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gemini-nano-banana-2.1-ext',
    label: 'Nano Banana 2.1 Ext（按张计费）',
    group: 'Gemini Nano Banana 2.1',
    family: 'nano-banana-2.1',
    description: '按分辨率档位按张计费（n=1），可选 official_fallback 兜底',
    sizes: GEMINI_ALL_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['1K', '2K', '4K'],
    lowercaseResolution: false,
    maxN: 1,
    supportsOfficialFallback: true,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana Lite（官方·极速低价）',
    group: 'Gemini 3.1 Flash Lite',
    family: 'gemini-flash-lite',
    description: '仅支持 1K 分辨率，不支持 Google Search，性价比最高（别名 nano-banana-2-lite）',
    aliases: ['nano-banana-2-lite'],
    sizes: GEMINI_LITE_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['1K'],
    lowercaseResolution: false,
    maxN: 4,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gemini-3.1-flash-lite-image-ext',
    label: 'Nano Banana Lite Ext（极速低价）',
    group: 'Gemini 3.1 Flash Lite',
    family: 'gemini-flash-lite',
    description: '仅支持 1K 分辨率，最多 14 张参考图（别名 nano-banana-2-lite-ext）',
    aliases: ['nano-banana-2-lite-ext'],
    sizes: GEMINI_LITE_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['1K'],
    lowercaseResolution: false,
    maxN: 4,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gemini-3.1-flash-image-preview',
    label: 'Nano Banana 2 标准版（Flash 3.1）',
    group: 'Gemini 3.1 Flash Image',
    family: 'gemini-flash',
    description: '支持 0.5K-4K、Google 搜索增强与 official_fallback（别名 nano-banana-2-ext）',
    aliases: ['nano-banana-2-ext'],
    sizes: GEMINI_ALL_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['0.5K', '1K', '2K', '4K'],
    lowercaseResolution: false,
    maxN: 1,
    supportsOfficialFallback: true,
    supportsGoogleSearch: true,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gemini-3.1-flash-image-preview-official',
    label: 'Nano Banana 2 官方版（Flash 3.1 Official）',
    group: 'Gemini 3.1 Flash Image',
    family: 'gemini-flash',
    description: '支持 0.5K-4K 与 Google 搜索增强（别名 nano-banana-2）',
    aliases: ['nano-banana-2'],
    sizes: GEMINI_ALL_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['0.5K', '1K', '2K', '4K'],
    lowercaseResolution: false,
    maxN: 1,
    supportsOfficialFallback: false,
    supportsGoogleSearch: true,
    supportsVersion: false,
    supportsQuality: false,
    supportsOutputFormat: false,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: false,
    supportsGifParams: false,
    supportsSvgParams: false,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gpt-image-2.6-flare',
    label: 'GPT-Image-2.6 Flare（速度优先）',
    group: 'GPT-Image 2.6',
    family: 'gpt-image-2.6',
    description: '支持精确像素/15种比例、画质与规划强度、透明背景、GIF 与 SVG',
    sizes: GPT_26_RATIOS,
    allowExactPixelSize: true,
    resolutions: ['1K', '2K', '4K'],
    lowercaseResolution: true,
    maxN: 4,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: true,
    supportsOutputFormat: true,
    supportsOutputCompression: true,
    supportsBackground: true,
    supportsModeration: true,
    supportsComplexity: true,
    supportsGifParams: true,
    supportsSvgParams: true,
    svgModelRequired: true,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gpt-image-2.6-sunburst',
    label: 'GPT-Image-2.6 Sunburst（精细编辑）',
    group: 'GPT-Image 2.6',
    family: 'gpt-image-2.6',
    description: '细节与多轮编辑一致性优先；支持像素尺寸、画质、透明背景、GIF 与 SVG',
    sizes: GPT_26_RATIOS,
    allowExactPixelSize: true,
    resolutions: ['1K', '2K', '4K'],
    lowercaseResolution: true,
    maxN: 4,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: false,
    supportsQuality: true,
    supportsOutputFormat: true,
    supportsOutputCompression: true,
    supportsBackground: true,
    supportsModeration: true,
    supportsComplexity: true,
    supportsGifParams: true,
    supportsSvgParams: true,
    svgModelRequired: true,
    gifAndSvgDisallowRefs: false,
  },
  {
    id: 'gpt-image-2.6-ext',
    label: 'GPT-Image-2.6 Ext（按张固定价）',
    group: 'GPT-Image 2.6',
    family: 'gpt-image-2.6-ext',
    description: '通过 version 选 flare/sunburst，n=1，按 version×resolution 固定计费',
    sizes: GPT_26_EXT_RATIOS,
    allowExactPixelSize: false,
    resolutions: ['1K', '2K', '4K'],
    lowercaseResolution: true,
    maxN: 1,
    supportsOfficialFallback: false,
    supportsGoogleSearch: false,
    supportsVersion: true,
    supportsQuality: true,
    supportsOutputFormat: true,
    supportsOutputCompression: false,
    supportsBackground: false,
    supportsModeration: false,
    supportsComplexity: true,
    supportsGifParams: false,
    supportsSvgParams: true,
    svgModelRequired: false,
    gifAndSvgDisallowRefs: true,
  },
];

const CUSTOM_FALLBACK_SPEC: ImageModelSpec = {
  id: 'custom',
  label: '自定义生图模型',
  group: '自定义',
  family: 'custom',
  description: '通用兼容模式，发送基础 prompt / size / resolution / n 参数',
  sizes: GEMINI_ALL_RATIOS,
  allowExactPixelSize: true,
  resolutions: ['0.5K', '1K', '2K', '4K'],
  lowercaseResolution: false,
  maxN: 4,
  supportsOfficialFallback: false,
  supportsGoogleSearch: false,
  supportsVersion: false,
  supportsQuality: false,
  supportsOutputFormat: false,
  supportsOutputCompression: false,
  supportsBackground: false,
  supportsModeration: false,
  supportsComplexity: false,
  supportsGifParams: false,
  supportsSvgParams: false,
  svgModelRequired: false,
  gifAndSvgDisallowRefs: false,
};

export function resolveImageModelSpec(modelId: string): ImageModelSpec {
  const clean = modelId.trim().toLowerCase();
  const exact = IMAGE_MODEL_SPECS.find(
    (s) => s.id.toLowerCase() === clean || s.aliases?.some((a) => a.toLowerCase() === clean),
  );
  return exact ?? CUSTOM_FALLBACK_SPEC;
}

export interface ImageGenerationRequestInput {
  model: string;
  prompt: string;
  size?: string;
  resolution?: ImageResolution;
  n?: number;
  nsfwCheck?: boolean;
  officialFallback?: boolean;
  googleSearch?: boolean;
  googleImageSearch?: boolean;
  version?: ImageGptVersion;
  quality?: ImageQuality;
  outputFormat?: ImageOutputFormat;
  outputCompression?: number;
  background?: ImageBackground;
  moderation?: ImageModeration;
  complexity?: ImageComplexity;
  frameCount?: number;
  frameDurationMs?: number;
  svgModel?: string;
  svgReasoningEffort?: ImageSvgReasoningEffort;
  imageUrls?: readonly string[];
}

function isExactPixelSize(val: string): boolean {
  return /^\d{2,5}x\d{2,5}$/i.test(val.trim());
}

export function buildImageGenerationRequestBody(input: ImageGenerationRequestInput): Record<string, unknown> {
  const modelId = input.model.trim() || 'gemini-3.1-flash-image-preview';
  const spec = resolveImageModelSpec(modelId);
  const outputFormat = spec.supportsOutputFormat ? (input.outputFormat ?? 'png') : 'png';

  const body: Record<string, unknown> = {
    model: modelId,
    prompt: input.prompt.trim(),
  };

  if (input.nsfwCheck === true) {
    body.nsfw_check = true;
  }

  let n = Math.max(1, Math.min(spec.maxN, Math.round(input.n ?? 1)));
  if (spec.supportsOutputFormat && outputFormat === 'svg') {
    n = 1;
  }
  body.n = n;

  if (spec.supportsVersion) {
    body.version = input.version === 'sunburst' ? 'sunburst' : 'flare';
  }

  if (spec.supportsOutputFormat) {
    body.output_format = outputFormat;
  }

  // Size normalization per model family and format
  const rawSize = (input.size || 'auto').trim() || 'auto';
  let resolvedSize = 'auto';
  if (spec.family === 'gpt-image-2.6-ext' && outputFormat === 'gif') {
    resolvedSize = 'auto';
  } else if (spec.family === 'gpt-image-2.6' && outputFormat === 'gif') {
    resolvedSize = isExactPixelSize(rawSize) ? rawSize.toLowerCase() : 'auto';
  } else if (rawSize === 'auto') {
    resolvedSize = 'auto';
  } else if (spec.sizes.includes(rawSize)) {
    resolvedSize = rawSize;
  } else if (spec.allowExactPixelSize && isExactPixelSize(rawSize)) {
    resolvedSize = rawSize.toLowerCase();
  } else {
    resolvedSize = 'auto';
  }
  body.size = resolvedSize;

  // Resolution normalization (omitted for GIF or exact pixel dimensions)
  const skipResolution =
    (spec.supportsOutputFormat && outputFormat === 'gif') ||
    (spec.family === 'gpt-image-2.6' && isExactPixelSize(resolvedSize));
  if (!skipResolution) {
    const requestedRes = input.resolution ?? '1K';
    const pickedRes = spec.resolutions.includes(requestedRes)
      ? requestedRes
      : spec.resolutions.includes('1K')
        ? '1K'
        : spec.resolutions[0]!;
    body.resolution = spec.lowercaseResolution ? pickedRes.toLowerCase() : pickedRes;
  }

  if (spec.supportsOfficialFallback && input.officialFallback === true) {
    body.official_fallback = true;
  }

  if (spec.supportsGoogleSearch && input.googleSearch === true) {
    body.google_search = true;
    if (input.googleImageSearch === true) {
      body.google_image_search = true;
    }
  }

  if (spec.supportsQuality && input.quality) {
    body.quality = input.quality;
  }

  if (spec.supportsComplexity && input.complexity) {
    body.complexity = input.complexity;
  }

  if (spec.supportsBackground && input.background) {
    const safeBackground =
      input.background === 'transparent' && (outputFormat === 'jpeg' || outputFormat === 'gif')
        ? 'opaque'
        : input.background;
    body.background = safeBackground;
  }

  if (spec.supportsModeration && input.moderation) {
    body.moderation = input.moderation;
  }

  if (spec.supportsOutputCompression && (outputFormat === 'jpeg' || outputFormat === 'webp')) {
    const comp = typeof input.outputCompression === 'number' && Number.isFinite(input.outputCompression)
      ? Math.max(0, Math.min(100, Math.round(input.outputCompression)))
      : 85;
    body.output_compression = comp;
  }

  if (spec.supportsGifParams && outputFormat === 'gif') {
    const fc = typeof input.frameCount === 'number' && Number.isFinite(input.frameCount)
      ? Math.max(2, Math.min(16, Math.round(input.frameCount)))
      : 9;
    const rawDuration = typeof input.frameDurationMs === 'number' && Number.isFinite(input.frameDurationMs)
      ? Math.max(20, Math.round(input.frameDurationMs / 10) * 10)
      : 200;
    body.frame_count = fc;
    body.frame_duration_ms = rawDuration;
  }

  if (spec.supportsSvgParams && outputFormat === 'svg') {
    const svgModel = (input.svgModel || '').trim() || (spec.svgModelRequired ? 'gpt-5.4-mini' : '');
    if (svgModel) {
      const svgObj: Record<string, unknown> = { model: svgModel };
      if (input.svgReasoningEffort) {
        svgObj.reasoning = { effort: input.svgReasoningEffort };
      }
      body.svg = svgObj;
    }
  }

  const refs = (input.imageUrls ?? []).map((u) => u.trim()).filter(Boolean);
  const refsAllowed = !(spec.gifAndSvgDisallowRefs && (outputFormat === 'gif' || outputFormat === 'svg'));
  if (refs.length > 0 && refsAllowed) {
    body.image_urls = refs;
  }

  return body;
}
