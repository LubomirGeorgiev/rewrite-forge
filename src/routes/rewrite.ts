import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'
import { resolver, validator as zValidator } from 'hono-openapi/zod'
import { z } from 'zod'
import 'zod-openapi/extend'
import { getLLMAdapter  } from '../lib/ai-models.js'
import type {RewriteStyle} from '../lib/ai-models.js';
import { cache } from '../lib/redis.js'

const rewriteStyleSchema = z.enum(['pirate', 'haiku', 'formal']).openapi({
  description: 'The style for text rewriting',
  example: 'formal'
})

const rewriteRequestSchema = z.object({
  text: z.string().min(1).max(5000).openapi({
    description: 'The text to be rewritten',
    example: 'Hello, how are you doing today?'
  }),
  style: rewriteStyleSchema.optional(),
  model: z.enum(['openai', 'anthropic']).optional().openapi({
    description: 'The AI model provider to use. Defaults to openai if not specified.',
    example: 'openai'
  })
})

const rewriteResponseSchema = z.object({
  original: z.string().openapi({
    description: 'The original text that was rewritten',
    example: 'Hello, how are you doing today?'
  }),
  rewritten: z.string().openapi({
    description: 'The rewritten text in the specified style',
    example: 'Good day to you! I trust you are faring well on this fine occasion?'
  }),
  style: rewriteStyleSchema,
  timestamp: z.string().datetime().openapi({
    description: 'ISO 8601 timestamp of when the rewrite was performed',
    example: '2024-01-15T10:30:00.000Z'
  }),
  cached: z.boolean().optional().openapi({
    description: 'Whether this result was served from cache',
    example: false
  })
})

const errorResponseSchema = z.object({
  error: z.string().openapi({
    description: 'Error message describing what went wrong',
    example: 'Failed to rewrite text'
  })
})

const rewriteRouter = new Hono()

rewriteRouter.post(
  '/v1/rewrite',
  describeRoute({
    description: 'Rewrite text in a specified style using AI',
    responses: {
      200: {
        description: 'Successfully rewrote the text',
        content: {
          'application/json': {
            schema: resolver(rewriteResponseSchema)
          }
        }
      },
      500: {
        description: 'Internal server error',
        content: {
          'application/json': {
            schema: resolver(errorResponseSchema)
          }
        }
      },
      503: {
        description: 'Service unavailable - LLM service not configured or temporarily unavailable',
        content: {
          'application/json': {
            schema: resolver(errorResponseSchema)
          }
        }
      }
    }
  }),
  zValidator('json', rewriteRequestSchema),
  async (c) => {
    const body = c.req.valid('json')
    const style = body.style || 'formal'
    const model = body.model || 'openai'

    try {
      const cachedResult = await cache.get(body.text, style, model)

      if (cachedResult) {
        const response = {
          original: cachedResult.original,
          rewritten: cachedResult.rewritten,
          style: cachedResult.style as RewriteStyle,
          timestamp: cachedResult.timestamp,
          cached: true // Optional: indicate this was from cache
        }

        return c.json(response)
      }

      const llmAdapter = getLLMAdapter(body.model)
      const rewritten = await llmAdapter.rewrite(body.text, style)

      cache.set(body.text, style, model, rewritten).catch(err => {
        console.error('Failed to cache result:', err)
      })

      const response = {
        original: body.text,
        rewritten,
        style: style as RewriteStyle,
        timestamp: new Date().toISOString(),
        cached: false // Optional: indicate this was fresh
      }

      return c.json(response)
    } catch (error) {
      console.error('Rewrite endpoint error:', error)

      if (error instanceof Error && error.message.includes('not configured')) {
        return c.json({ error: error.message }, 503)
      }

      return c.json({ error: 'Failed to rewrite text' }, 500)
    }
  }
)

rewriteRouter.get(
  '/v1/cache/stats',
  describeRoute({
    description: 'Get cache statistics',
    responses: {
      200: {
        description: 'Cache statistics',
        content: {
          'application/json': {
            schema: resolver(z.object({
              totalKeys: z.number().openapi({
                description: 'Total number of cached entries',
                example: 42
              }),
              memoryUsage: z.string().openapi({
                description: 'Memory usage by cache',
                example: '1.25 MB'
              })
            }))
          }
        }
      }
    }
  }),
  async (c) => {
    try {
      const stats = await cache.getStats()
      return c.json(stats)
    } catch (error) {
      console.error('Cache stats error:', error)
      return c.json({ error: 'Failed to get cache statistics' }, 500)
    }
  }
)

rewriteRouter.delete(
  '/v1/cache/clear',
  describeRoute({
    description: 'Clear all cached rewrite results',
    responses: {
      200: {
        description: 'Cache cleared successfully',
        content: {
          'application/json': {
            schema: resolver(z.object({
              cleared: z.number().openapi({
                description: 'Number of cache entries cleared',
                example: 42
              }),
              message: z.string().openapi({
                description: 'Success message',
                example: 'Cache cleared successfully'
              })
            }))
          }
        }
      }
    }
  }),
  async (c) => {
    try {
      const cleared = await cache.clear()
      return c.json({
        cleared,
        message: `Cache cleared successfully. Removed ${cleared} entries.`
      })
    } catch (error) {
      console.error('Cache clear error:', error)
      return c.json({ error: 'Failed to clear cache' }, 500)
    }
  }
)

export { rewriteRouter }
