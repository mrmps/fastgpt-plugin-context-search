import { createToolHandler, defineTool } from '@fastgpt-plugin/sdk-factory';

import { inputSchema, outputSchema, secretSchema } from './src/schemas';
import { search } from './src/search';

export default defineTool({
  manifest: {
    pluginId: 'contextSearch',
    version: '0.1.0',
    description: {
      en: 'Search web sources with query-relevant Highlights.',
      'zh-CN': '搜索网页并返回与查询相关的 Highlights 片段。'
    },
    name: { en: 'Context.dev Search', 'zh-CN': 'Context.dev 搜索' },
    versionDescription: { en: 'Add Context.dev web search.', 'zh-CN': '添加 Context.dev 网页搜索。' }
  },
  handler: createToolHandler({
    inputSchema,
    outputSchema,
    secretSchema,
    handler: async (input, ctx) => search(input, ctx.secrets)
  })
});
