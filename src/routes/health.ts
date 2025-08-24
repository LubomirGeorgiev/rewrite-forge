import { Hono } from 'hono'
import { describeRoute } from 'hono-openapi'
import { resolver } from 'hono-openapi/zod'
import { z } from 'zod'
import 'zod-openapi/extend'
import { redis } from '../lib/redis.js'

const healthServiceSchema = z.object({
  status: z.enum(['connected', 'disconnected']).openapi({
    description: 'Connection status of the service',
    example: 'connected'
  }),
  ping: z.string().optional().openapi({
    description: 'Ping response from Redis (only when connected)',
    example: 'PONG'
  }),
  error: z.string().optional().openapi({
    description: 'Error message (only when disconnected)',
    example: 'Connection refused'
  })
})

const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']).openapi({
    description: 'Overall health status of the application',
    example: 'ok'
  }),
  timestamp: z.string().datetime().openapi({
    description: 'ISO 8601 timestamp of when the health check was performed',
    example: '2024-01-15T10:30:00.000Z'
  }),
  services: z.object({
    redis: healthServiceSchema
  }).openapi({
    description: 'Status of individual services'
  })
})
const healthRouter = new Hono()

healthRouter.get(
  '/',
  describeRoute({
    description: 'Health check endpoint to verify service status',
    responses: {
      200: {
        description: 'All services are healthy',
        content: {
          'application/json': {
            schema: resolver(healthResponseSchema)
          }
        }
      },
      503: {
        description: 'One or more services are unhealthy',
        content: {
          'application/json': {
            schema: resolver(healthResponseSchema)
          }
        }
      }
    }
  }),
  async (c) => {
    try {
      const redisPing = await redis.ping()

      return c.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        services: {
          redis: {
            status: 'connected',
            ping: redisPing
          }
        }
      })
    } catch (error: unknown) {
      return c.json({
        status: 'degraded',
        timestamp: new Date().toISOString(),
        services: {
          redis: {
            status: 'disconnected',
            error: error instanceof Error ? error.message : String(error) || 'Unknown error'
          }
        }
      }, 503)
    }
  }
)

export { healthRouter }
