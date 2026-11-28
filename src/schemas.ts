import type {
  InputSchemaMetaType,
  OutputSchemaMetaType,
  SecretSchemaMetaType
} from '@fastgpt-plugin/sdk-factory';
import z from 'zod';

export const inputSchema = z.object({
  query: z.string().trim().min(1).refine((value) => Array.from(value).length <= 500).meta({
    maxLength: 500,
    title: 'Query',
    description: 'Search query, up to 500 characters. Search operators are passed through.',
    'x-i18n': {
      title: {
        en: 'Query',
        'zh-CN': '搜索词'
      },
      description: {
        en: 'Search query, up to 500 characters. Search operators are passed through.',
        'zh-CN': '最多 500 个字符的搜索词，搜索运算符将原样传递。'
      }
    },
    isToolParam: true
  } satisfies InputSchemaMetaType),
  resultCount: z.number().int().min(1).max(100).default(10).optional().meta({
    title: 'Result count',
    description: 'Request 1–100 results; defaults to 10.',
    'x-i18n': {
      title: {
        en: 'Result count',
        'zh-CN': '结果数量'
      },
      description: {
        en: 'Request 1–100 results; defaults to 10.',
        'zh-CN': '请求 1–100 条结果，默认 10 条。'
      }
    },
    isToolParam: true
  } satisfies InputSchemaMetaType)
});

export const secretSchema = z.object({
  apiKey: z.string().trim().min(1).meta({
    title: 'Context.dev API Key',
    description: 'Your Context.dev API key. Requests consume account credits.',
    'x-i18n': {
      title: {
        en: 'Context.dev API Key',
        'zh-CN': 'Context.dev API 密钥'
      },
      description: {
        en: 'Your Context.dev API key. Requests consume account credits.',
        'zh-CN': '你的 Context.dev API 密钥，请求将消耗账户额度。'
      }
    },
    isSecret: true
  } satisfies SecretSchemaMetaType)
});

export const highlightsStatusSchema = z.enum([
  'SUCCESS',
  'NOT_REQUESTED',
  'TIMEOUT',
  'CONTENT_TOO_LARGE',
  'WEBSITE_ACCESS_ERROR',
  'WEBSITE_BLOCKED',
  'WEBSITE_NOT_FOUND',
  'ERROR',
  'UNKNOWN'
]);

export const sourceURLSchema = z.string().url().refine((value) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
});

export const outputSchema = z.object({
  results: z.array(z.object({
    title: z.string().meta({
      title: 'Page title',
      'x-i18n': { title: { en: 'Page title', 'zh-CN': '网页标题' } }
    }),
    url: sourceURLSchema.meta({
      title: 'Source URL',
      'x-i18n': { title: { en: 'Source URL', 'zh-CN': '来源链接' } }
    }),
    description: z.string().meta({
      title: 'Search description',
      'x-i18n': { title: { en: 'Search description', 'zh-CN': '搜索摘要' } }
    }),
    highlights: z.array(z.string()).meta({
      title: 'Highlights',
      description: 'Query-relevant passages, empty when unavailable. Descriptions are returned separately.',
      'x-i18n': {
        title: { en: 'Highlights', 'zh-CN': 'Highlights 片段' },
        description: {
          en: 'Query-relevant passages, empty when unavailable. Descriptions are returned separately.',
          'zh-CN': '与查询相关的片段，不可用时为空；搜索摘要单独返回。'
        }
      }
    }),
    highlightsStatus: highlightsStatusSchema.meta({
      title: 'Highlights status',
      'x-i18n': { title: { en: 'Highlights status', 'zh-CN': 'Highlights 状态' } }
    })
  })).meta({
    title: 'Search results',
    'x-i18n': { title: { en: 'Search results', 'zh-CN': '搜索结果' } }
  } satisfies OutputSchemaMetaType),
  partial: z.boolean().meta({
    title: 'Partial results',
    description: 'True when the upstream search returned an incomplete collection.',
    'x-i18n': {
      title: { en: 'Partial results', 'zh-CN': '部分结果' },
      description: {
        en: 'True when the upstream search returned an incomplete collection.',
        'zh-CN': '上游搜索仅返回不完整结果集合时为 true。'
      }
    }
  } satisfies OutputSchemaMetaType)
});
